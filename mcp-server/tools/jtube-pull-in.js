'use strict';

// Port of digitalmodel.marine_ops.installation.jtube_pull_in: jtube_pull_in and check_bending, with the
// same order of arithmetic, the same closed form round a bend and the same refusals. The tool takes
// inclinations in degrees and flat fields; each value that digitalmodel takes as Declared(value, basis)
// is a pair of fields here. The equilibrium and its solution are derived in the Python module docstring.
const { RefusedInput } = require('./common');
const { atMost } = require('../limits');
const { fsum } = require('../numeric');

const KPA_PER_MPA = 1000;
const SAMPLES_PER_ARC = 256;
const KINK_TOLERANCE_RAD = 1e-6;
const MAX_SWITCHES = 16;
const RAD_PER_DEG = Math.PI / 180;
const DEG_PER_RAD = 180 / Math.PI;
const SUBMERGED_STEEL_KN_M3 = (7850 - 1025) * 9.80665 / 1000;
const NO_DEFAULT = 'Required: there is no default';
const PRODUCT_FIELDS = ['outer_diameter_m', 'inner_diameter_m', 'bending_stiffness_kn_m2'];
const SEGMENT_FIELDS = { straight: ['length_m', 'inclination_deg'], bend: ['radius_m', 'start_inclination_deg', 'end_inclination_deg'] };

const basisOf = what => ({ type: 'string', maxLength: 200, pattern: '\\S', description: `Where ${what} comes from, in a few words, such as a report or a test. ${NO_DEFAULT}` });
const inclination = text => ({ type: 'number', minimum: -180, maximum: 180, description: `${text} [degrees above horizontal, in the direction of pull]` });

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['path', 'line', 'friction_coefficient', 'friction_basis', 'back_tension_kn', 'back_tension_basis', 'radial_clearance_m', 'radial_clearance_basis'],
  properties: {
    path: {
      type: 'array', minItems: 1, maxItems: 20,
      description: 'The J-tube centreline from the bellmouth to the top, in the direction of pull. Adjoining pieces must meet at the same inclination',
      items: {
        type: 'object', additionalProperties: false, required: ['kind'],
        properties: {
          kind: { enum: ['straight', 'bend'], description: 'straight needs length_m and inclination_deg; bend needs radius_m, start_inclination_deg and end_inclination_deg' },
          length_m: { type: 'number', exclusiveMinimum: 0, maximum: 5000, description: 'Length of a straight [m]' },
          inclination_deg: inclination('Inclination of a straight'),
          radius_m: { type: 'number', exclusiveMinimum: 0, maximum: 5000, description: 'Centreline radius of a bend [m]' },
          start_inclination_deg: inclination('Inclination at the lower end of a bend, nearest the bellmouth'),
          end_inclination_deg: inclination('Inclination at the far end of a bend'),
        },
      },
    },
    line: {
      type: 'array', minItems: 1, maxItems: 10,
      description: 'What lies in the tube at this moment of the pull, from the bellmouth upwards: for example product, pull head and pull wire. '
        + 'It must fill the path. Line beyond the top is ignored',
      items: {
        type: 'object', additionalProperties: false, required: ['name', 'length_m', 'submerged_weight_kn_m'],
        properties: {
          name: { type: 'string', maxLength: 40, pattern: '^[A-Za-z0-9][A-Za-z0-9 _-]*$', description: 'Name of the line section, such as product or wire' },
          length_m: { type: 'number', exclusiveMinimum: 0, maximum: 10000, description: 'Length of the section [m]' },
          submerged_weight_kn_m: { type: 'number', minimum: -100, maximum: 100, description: 'Submerged weight per length [kN/m]; negative for a section that floats' },
          outer_diameter_m: { type: 'number', exclusiveMinimum: 0, maximum: 3, description: 'Outer diameter for the bending stress [m]. Give the three section properties together, or none for a wire or pull head' },
          inner_diameter_m: { type: 'number', minimum: 0, maximum: 3, description: 'Inner diameter for the bending stress [m]' },
          bending_stiffness_kn_m2: { type: 'number', exclusiveMinimum: 0, maximum: 10000000, description: 'Bending stiffness EI [kN m2]' },
        },
      },
    },
    friction_coefficient: { type: 'number', minimum: 0, maximum: 2, description: `Sliding friction coefficient between line and tube [-]. ${NO_DEFAULT}` },
    friction_basis: basisOf('the friction coefficient'),
    back_tension_kn: { type: 'number', minimum: 0, maximum: 100000, description: `Effective tension in the line at the bellmouth [kN]. ${NO_DEFAULT}` },
    back_tension_basis: basisOf('the back tension'),
    radial_clearance_m: { type: 'number', minimum: 0, maximum: 5, description: `Tube inner radius minus product outer radius [m]. ${NO_DEFAULT}` },
    radial_clearance_basis: basisOf('the clearance'),
    allowable_bending_stress_mpa: {
      type: 'number', exclusiveMinimum: 0, maximum: 5000,
      description: 'Allowable bending stress of the product [MPa]. Give it with allowable_basis. Without it there is no verdict',
    },
    allowable_basis: { type: 'string', maxLength: 200, pattern: '\\S', description: 'Where the allowable bending stress comes from, in a few words' },
  },
};

const hasProduct = section => PRODUCT_FIELDS.every(field => field in section);
const values = (items, field) => {
  const found = items.map(item => item[field]).filter(v => v !== undefined);
  return found.length ? found : undefined;
};
const onPath = (field, check) => ({ field: `path.${field}`, value: args => values(args.path, field), ...check });
const onLine = (field, check) => ({ field: `line.${field}`, value: args => values(args.line, field), ...check });
const inertia = section => Math.PI * (section.outer_diameter_m ** 4 - section.inner_diameter_m ** 4) / 64;
const angles = args => args.path.flatMap(s => (s.kind === 'bend' ? [s.start_inclination_deg, s.end_inclination_deg] : [s.inclination_deg]));
const plain = value => String(Number(value.toPrecision(4)));

const unitChecks = [
  onPath('length_m', { unit: 'm', low: 0.5, high: 1000, basis: 'the straights of a J-tube run from about a metre to the height of a deepwater platform',
    hint: 'A length in mm must be divided by 1000 and in feet multiplied by 0.3048.' }),
  onPath('radius_m', { unit: 'm', low: 1, high: 300, basis: 'J-tube bends have radii of a few metres for umbilicals to some hundred metres for rigid pipe',
    hint: 'A radius in mm must be divided by 1000 and in feet multiplied by 0.3048.' }),
  onLine('length_m', { unit: 'm', low: 0.5, high: 5000, basis: 'a pull head is about a metre long and a pull wire or product up to some kilometres',
    hint: 'A length in mm must be divided by 1000 and in km multiplied by 1000.' }),
  onLine('submerged_weight_kn_m', { unit: 'kN/m', low: 0.002, high: 20, basis: 'a 10 mm wire weighs about 0.003 kN/m in water and a heavy pull head about 10 kN/m',
    hint: 'A weight in N/m must be divided by 1000 and in kg/m by 102.' }),
  onLine('outer_diameter_m', { unit: 'm', low: 0.03, high: 1.5, basis: 'small umbilicals are about 0.05 m and the largest pipelines about 1.4 m',
    hint: 'A diameter in inches must be multiplied by 0.0254 and in mm divided by 1000.' }),
  {
    field: 'friction_coefficient', unit: '(no unit)', low: 0.03, high: 0.8, basis: 'lubricated or plastic liners give about 0.05 and dry or corroded steel about 0.6',
    hint: 'A coefficient in percent must be divided by 100.',
  },
  {
    field: 'back_tension_kn', unit: 'kN', low: 0.5, high: 10000, basis: 'a light cable hanging from the bellmouth pulls with about 1 kN and the largest pipe pulls reach some thousand kN',
    hint: 'A tension in N must be divided by 1000, in MN multiplied by 1000 and in tonnes multiplied by 9.81.',
  },
  {
    field: 'radial_clearance_m', unit: 'm', low: 0.005, high: 0.8, basis: 'the gap between product and tube runs from some millimetres to some hundred millimetres',
    hint: 'A clearance in mm must be divided by 1000 and in inches multiplied by 0.0254.',
  },
  {
    field: 'allowable_bending_stress_mpa', unit: 'MPa', low: 1, high: 1000, basis: 'polymers allow a few MPa and the strongest steels less than 1000 MPa',
    hint: 'A stress in ksi must be multiplied by 6.895 and in psi divided by 145.',
  },
  {
    // Inclinations are read from the horizontal. A J-tube rises from a bellmouth near the seabed to a vertical top, so a path that
    // ends far flatter than it starts suggests angles measured from the vertical.
    ordinary: 'the last inclination of the path at least the first, or at least 45 degrees',
    relation: args => {
      const all = angles(args);
      const [first, last] = [all[0], all[all.length - 1]];
      return last < 45 && first - last > 45
        ? `Check the reference line of path inclinations. They are read in degrees above horizontal, and the path ends at ${plain(last)} degrees, `
          + `${plain(first - last)} degrees flatter than it starts (${plain(first)} degrees); a J-tube ordinarily rises from the bellmouth to about 90 degrees at the top. `
          + 'An angle from vertical must be subtracted from 90.'
        : null;
    },
  },
  {
    ordinary: 'at least one inclination above 3.2 degrees',
    relation: args => {
      const largest = Math.max(...angles(args).map(Math.abs));
      return largest > 0 && largest <= 3.2 ? 'Check the unit of path inclinations. They are read in degrees, and none is above 3.2 degrees, which is below the ordinary range of a '
        + 'J-tube: it rises to about 90 degrees. An angle in radians must be multiplied by 57.3.' : null;
    },
  },
  {
    ordinary: 'line.submerged_weight_kn_m of a product not above that of a solid steel bar of its outer diameter',
    relation: args => (args.line.some(s => hasProduct(s) && s.submerged_weight_kn_m > SUBMERGED_STEEL_KN_M3 * Math.PI * s.outer_diameter_m ** 2 / 4)
      ? 'Check the unit of line.submerged_weight_kn_m. It is read in kN/m, and a product is heavier than a solid steel bar of its outer diameter, which is '
        + 'the top of the ordinary range. A weight in kg/m must be divided by 102.' : null),
  },
  {
    ordinary: 'line.bending_stiffness_kn_m2 not above that of a steel section of the stated diameters',
    relation: args => (args.line.some(s => hasProduct(s) && s.bending_stiffness_kn_m2 / inertia(s) > 250e6)
      ? 'Check the unit of line.bending_stiffness_kn_m2. It is read in kN m2, and a product is stiffer than steel of the stated diameters, which is the top of '
        + 'the ordinary range. A stiffness in N m2 must be divided by 1000.' : null),
  },
  {
    note: args => {
      const read = args.line.filter(hasProduct).map(s => `${plain(s.bending_stiffness_kn_m2 / inertia(s) / 1e6)} GPa for ${s.name}`);
      return read.length ? `The stated EI and diameters correspond to an average modulus of ${read.join(' and ')}. Steel is about 207 GPa; flexible pipe and umbilicals are far lower. `
        + 'A value that does not fit the product means a wrong unit.' : null;
    },
  },
];

function crossCheck(args) {
  for (const [i, segment] of args.path.entries()) {
    const wanted = SEGMENT_FIELDS[segment.kind];
    const missing = wanted.find(field => !(field in segment));
    if (missing) return `path.${i}.${missing}: field required for a ${segment.kind}`;
    const extra = Object.keys(segment).find(field => field !== 'kind' && !wanted.includes(field));
    if (extra) return `path.${i}.${extra}: not a field of a ${segment.kind}`;
    if (segment.kind === 'bend' && segment.start_inclination_deg === segment.end_inclination_deg) return `path.${i}: a bend must turn through an angle`;
    if (segment.kind === 'bend' && args.radial_clearance_m >= segment.radius_m) return `radial_clearance_m must be less than path.${i}.radius_m, ${segment.radius_m} m. Check that radius_m is a radius, not a diameter, and that both are in m`;
  }
  for (const [i, section] of args.line.entries()) {
    const given = PRODUCT_FIELDS.filter(field => field in section);
    if (given.length && given.length < PRODUCT_FIELDS.length) return `line.${i}: give ${PRODUCT_FIELDS.join(', ')} together, or none of them`;
    if (given.length && section.inner_diameter_m >= section.outer_diameter_m) return `line.${i}.inner_diameter_m must be less than outer_diameter_m`;
  }
  if (('allowable_bending_stress_mpa' in args) !== ('allowable_basis' in args)) return 'allowable_bending_stress_mpa and allowable_basis must be given together';
  return null;
}

// --- The engine, in radians ------------------------------------------------

/** path as the engine takes it; length of an arc is R |dphi|. */
function readPath(path) {
  const segments = path.map(s => {
    if (s.kind === 'straight') return { arc: false, start: s.inclination_deg * RAD_PER_DEG, end: s.inclination_deg * RAD_PER_DEG, length: s.length_m };
    const [start, end] = [s.start_inclination_deg * RAD_PER_DEG, s.end_inclination_deg * RAD_PER_DEG];
    return { arc: true, radius: s.radius_m, start, end, length: s.radius_m * Math.abs(end - start) };
  });
  for (let i = 1; i < segments.length; i += 1) {
    if (Math.abs(segments[i].start - segments[i - 1].end) > KINK_TOLERANCE_RAD) {
      throw new RefusedInput(`path: the inclinations of pieces ${i - 1} and ${i} differ where they meet (${(segments[i - 1].end * DEG_PER_RAD).toPrecision(4)} and ${(segments[i].start * DEG_PER_RAD).toPrecision(4)} degrees above horizontal). The line is modelled as a string, which cannot carry a point bend. Make them equal, or put a bend between them`);
    }
  }
  return segments;
}

/** The path cut at the line-section boundaries, from the bellmouth upwards. */
function occupied(segments, line) {
  const boundaries = [];
  let position = 0;
  for (const section of line) {
    boundaries.push([position, position + section.length_m, section]);
    position += section.length_m;
  }
  const pieces = [];
  let start = 0;
  segments.forEach((segment, index) => {
    const end = start + segment.length;
    for (const [low, high, section] of boundaries) {
      const a = Math.max(start, low);
      const b = Math.min(end, high);
      if (b - a > 1e-12) {
        let piece = { ...segment, length: (b - start) - (a - start) };
        if (segment.arc) {
          const direction = segment.end > segment.start ? 1 : -1;
          const from = segment.start + direction * (a - start) / segment.radius;
          const to = segment.start + direction * (b - start) / segment.radius;
          piece = { ...segment, start: from, end: to, length: segment.radius * Math.abs(to - from) };
        }
        pieces.push([index, piece, section]);
      }
    }
    start = end;
  });
  return pieces;
}

/** Closed-form tension along an arc while the contact side is fixed. */
function arcSolution(tension0, phi0, eps, sigma, mu, weight, radius) {
  const a = mu * sigma;
  const b = eps * weight * radius;
  const c = -eps * mu * sigma * weight * radius;
  const bigA = -(b + a * c) / (1 + a * a);
  const bigB = (c - a * b) / (1 + a * a);
  const particular = phi => bigA * Math.cos(phi) + bigB * Math.sin(phi);
  const constant = tension0 - particular(phi0);
  return phi => particular(phi) + constant * Math.exp(a * (phi - phi0));
}

function contactSign(tension, phi, eps, weight, radius) {
  const g = eps * tension / radius - weight * Math.cos(phi);
  const scale = Math.max(Math.abs(tension) / radius, Math.abs(weight), 1e-300);
  if (Math.abs(g) > 1e-12 * scale) return g > 0 ? 1 : -1;
  // At g = 0, dg/ds = 2 eps w sin(phi) / R decides the side the line moves to.
  return eps * weight * Math.sin(phi) >= 0 ? 1 : -1;
}

function solveArc(arc, tension0, weight, mu) {
  const { radius, end } = arc;
  const eps = end > arc.start ? 1 : -1;
  let phi = arc.start;
  let tension = tension0;
  let maxContact = 0;
  let minTension = tension0;
  const contact = { intrados: false, extrados: false };
  const switches = [];
  let sigma = contactSign(tension, phi, eps, weight, radius);
  for (let turn = 0; turn <= MAX_SWITCHES; turn += 1) {
    const solution = arcSolution(tension, phi, eps, sigma, mu, weight, radius);
    const side = sigma;
    const demand = p => side * (eps * solution(p) / radius - weight * Math.cos(p));
    const from = phi;
    const at = k => from + (end - from) * k / SAMPLES_PER_ARC;
    let change = null;
    for (let k = 0; k < SAMPLES_PER_ARC; k += 1) {
      const left = at(k);
      const right = at(k + 1);
      if (demand(right) < -1e-12 * Math.max(Math.abs(solution(right)) / radius, Math.abs(weight), 1e-300)) {
        let low = left;
        let high = right;
        for (let i = 0; i < 100; i += 1) {
          const mid = 0.5 * (low + high);
          if (demand(mid) >= 0) low = mid; else high = mid;
        }
        change = 0.5 * (low + high);
        break;
      }
      const q = p => Math.abs(eps * solution(p) / radius - weight * Math.cos(p));
      maxContact = Math.max(maxContact, q(right), q(left));
      minTension = Math.min(minTension, solution(right));
    }
    contact[eps * sigma > 0 ? 'intrados' : 'extrados'] = true;
    if (change === null) return { tension: solution(end), minTension, maxContact, ...contact, switches };
    tension = solution(change);
    minTension = Math.min(minTension, tension);
    phi = change;
    sigma = -sigma;
    switches.push(change);
  }
  throw new RefusedInput('path: the line changes sides too often in one bend. Divide the bend into shorter pieces');
}

function bendProduct(section, radius) {
  const curvature = 1 / radius;
  const moment = section.bending_stiffness_kn_m2 * curvature;
  return {
    product_radius_m: radius,
    curvature_1_m: curvature,
    bending_moment_knm: moment,
    bending_stress_mpa: moment * section.outer_diameter_m / 2 / inertia(section) / KPA_PER_MPA,
  };
}

const largest = (rows, field) => rows.reduce((max, row) => (row[field] === undefined ? max : Math.max(max ?? -Infinity, row[field])), null);
const allFinite = v => (typeof v === 'number' ? Number.isFinite(v) : !v || typeof v !== 'object' || Object.values(v).every(allFinite));

function compute(args) {
  const mu = args.friction_coefficient;
  const clearance = args.radial_clearance_m;
  const segments = readPath(args.path);
  const pathLength = fsum(segments.map(s => s.length));
  if (fsum(args.line.map(s => s.length_m)) < pathLength * (1 - 1e-12)) {
    throw new RefusedInput(`line: the sections must fill the J-tube path from the bellmouth to the top: their lengths add to ${Number(fsum(args.line.map(s => s.length_m)).toPrecision(6))} m and the path is ${Number(pathLength.toPrecision(6))} m long. Lengthen the line sections`);
  }
  let tension = args.back_tension_kn;
  let weightTotal = 0;
  let straightFriction = 0;
  let bendFriction = 0;
  let riseTotal = 0;
  const rows = [];
  for (const [index, piece, section] of occupied(segments, args.line)) {
    const weight = section.submerged_weight_kn_m;
    const start = tension;
    let rise;
    let friction;
    let low;
    let row;
    if (!piece.arc) {
      rise = piece.length * Math.sin(piece.start);
      friction = mu * Math.abs(weight * Math.cos(piece.start)) * piece.length;
      tension = start + weight * rise + friction;
      straightFriction += friction;
      low = Math.min(start, tension);
      row = { kind: 'straight', max_contact_kn_m: Math.abs(weight * Math.cos(piece.start)) };
    } else {
      rise = piece.radius * (Math.cos(piece.start) - Math.cos(piece.end)) * (piece.end > piece.start ? 1 : -1);
      const bend = solveArc(piece, start, weight, mu);
      tension = bend.tension;
      friction = tension - start - weight * rise;
      bendFriction += friction;
      low = bend.minTension;
      row = {
        kind: 'bend',
        radius_m: piece.radius,
        max_contact_kn_m: bend.maxContact,
        intrados_contact: bend.intrados,
        extrados_contact: bend.extrados,
        contact_switch_inclinations_deg: bend.switches.map(phi => phi * DEG_PER_RAD),
        ...(hasProduct(section) ? bendProduct(section, piece.radius + (bend.intrados ? -clearance : clearance)) : {}),
      };
    }
    if (low < -1e-9) {
      throw new RefusedInput(`path.${index}: the line would have to carry compression there. It is modelled as a string, which carries tension only. Increase back_tension_kn, or check the inclinations and submerged weights of the path and line`);
    }
    weightTotal += weight * rise;
    riseTotal += rise;
    rows.push({
      segment: index, line_section: section.name, ...row, length_m: piece.length, rise_m: rise, start_tension_kn: start, end_tension_kn: tension,
      weight_kn: weight * rise, friction_kn: friction,
    });
  }

  const peak = largest(rows, 'bending_stress_mpa');
  const allowable = args.allowable_bending_stress_mpa;
  const checked = peak !== null && allowable !== undefined;
  const verdict = checked ? (atMost(peak, allowable) ? 'PASS' : 'FAIL') : null;
  const result = {
    top_tension_kn: tension,
    components_kn: { back_tension: args.back_tension_kn, submerged_weight: weightTotal, straight_friction: straightFriction, bend_friction: bendFriction },
    path_length_m: pathLength,
    rise_m: riseTotal,
    max_bend_contact_kn_m: largest(rows.filter(row => row.kind === 'bend'), 'max_contact_kn_m'),
    peak_bending_stress_mpa: peak,
    ...(checked ? { bending_utilisation: peak / allowable, bending_pass_fail: verdict } : {}),
    segments: rows,
  };
  if (!allFinite(result)) throw new RefusedInput('The pull force falls outside the numeric range of this screen');

  const warnings = [];
  if (peak === null) warnings.push('NOT EVALUATED: no line section with diameters and EI lies in a bend, so there is no bending stress and no verdict.');
  else if (!checked) warnings.push('NOT EVALUATED: no allowable bending stress was given, so there is no verdict. Supply it with its basis.');
  if (verdict === 'FAIL') warnings.push('The bending stress of the product exceeds the allowable: the bending check fails.');
  const unchecked = [...new Set(rows.filter(row => row.kind === 'bend' && row.bending_stress_mpa === undefined).map(row => row.line_section))];
  if (peak !== null && unchecked.length) warnings.push(`Not in the bending check: ${unchecked.join(', ')}, which lies in a bend without diameters and EI.`);
  if (mu === 0) warnings.push('friction_coefficient is 0, so the pull force holds no friction. It is a lower bound.');
  if (args.back_tension_kn === 0) warnings.push('back_tension_kn is 0. Any tension at the bellmouth is multiplied by the friction in the bends, so the pull force is a lower bound.');
  return {
    result,
    method: 'A string slides at constant speed along the tube, with φ the inclination of travel, ε = +1 where φ increases and -1 where it decreases, and R the bend radius. '
      + 'Contact force per length q = |ε T / R - w cos φ| and dT/ds = w sin φ + μ q. On a straight T grows by w L sin φ + μ w |cos φ| L. In a bend the equation is solved in closed '
      + 'form for each contact side, and the point where the line changes sides is found by bisection. Top tension = back tension + submerged weight x rise + friction on straights + '
      + 'friction in bends. The product lies on the wall it bears on: radius R - c on the inner side, R + c on the outer side only. Bending stress = EI κ (D/2) / I with κ = 1 / radius. '
      + 'bending_pass_fail is PASS when the peak bending stress is at most the allowable that the user gives. It is absent when there is nothing to compare.',
    references: ['Equilibrium of a sliding string on a circular arc, derived in digitalmodel jtube_pull_in. Without weight it is the capstan relation T = T0 exp(μ Δφ). No standard or clause is cited'],
    citations: [{
      code_id: 'digitalmodel', publisher: 'digitalmodel', revision: '0c5c26cb40199ac6a2750e43df27484db35b066a',
      section: 'marine_ops.installation.jtube_pull_in',
      note: 'Closed form from first principles. No code clause or edition is claimed. Its comparison with a finite-element pull-in model has not been made.',
    }],
    assumptions: [
      'Screening only. top_tension_kn is the effective tension at the top of the tube, at one position of the pull. Run each position, because the largest force can come before the end.',
      'Friction coefficient, back tension, clearance and allowable are the user\'s, each with its stated basis. The tool has no default for them and does not judge them.',
      'The line is a string: its bending stiffness adds no force. Coulomb friction acts everywhere at its full sliding value.',
      'Where the product touches the inner side anywhere in a bend, the tighter radius R - c is used for the whole bend.',
    ],
    validity_range: [
      'Not covered: the extra force and contact where a stiff product is bent at the ends of a bend, ovalisation, inertia, drag, vessel motion and stick-slip, contact '
        + 'concentrations at the pull head, bellmouth and clamps, deflection of the tube, out-of-plane bends and torsion, and the line outside the tube.',
      'The verdict covers bending stress alone. It does not add axial, hoop or contact stress, and does not check the winch, wire, pull head, tube or supports. '
        + 'No verdict is given on the pull force.',
      'Refused: a path with a kink, a line shorter than the path, a clearance not below the bend radius, and a line that would need compression.',
      'Tool limits are 1 to 20 path pieces and 1 to 10 line sections, lengths to 5000 m in the path and 10000 m in the line, radii to 5000 m, inclinations of -180 to 180 degrees, '
        + '-100 to 100 kN/m, diameters to 3 m, EI to 10000000 kN m2, friction 0 to 2, back tension 0 to 100000 kN, clearance 0 to 5 m and allowable stress to 5000 MPa.',
    ],
    warnings,
  };
}

module.exports = {
  name: 'jtube_pull_in',
  title: 'J-tube pull-in force and bending screen',
  description:
    'Screen the pull-in of a cable, umbilical or pipe through a J-tube with a quasi-static closed form: the pull force at the top of the tube in kN, split into back '
    + 'tension, submerged weight and friction, the contact force in the bends and the bending stress of the product against an allowable. Supply the tube path from the '
    + 'bellmouth up (lengths and radii in m, inclinations in degrees), the line in it (length in m, submerged weight in kN/m, and for the product diameters in m and EI in '
    + 'kN m2), the friction coefficient, the back tension in kN and the radial clearance in m. Friction, back tension, clearance and the allowable have no defaults and each '
    + 'needs its basis: ask the user. Leaves out bending stiffness at the bend ends, ovalisation, dynamics and the strength of winch and wire. Screening result only. '
    + 'Show the notice in the result word for word.',
  inputSchema,
  crossCheck,
  compute,
  unitChecks,
  verdicts: [{ field: 'bending_pass_fail', pass: 'PASS' }],
  portedFrom: [
    'digitalmodel.marine_ops.installation.jtube_pull_in.jtube_pull_in',
    'digitalmodel.marine_ops.installation.jtube_pull_in.check_bending',
  ],
  source: 'mcp-server/tools/jtube-pull-in.js',
  links: {},
  example: {
    path: [
      { kind: 'straight', length_m: 10, inclination_deg: 30 },
      { kind: 'bend', radius_m: 5, start_inclination_deg: 30, end_inclination_deg: 90 },
      { kind: 'straight', length_m: 20, inclination_deg: 90 },
    ],
    line: [{ name: 'product', length_m: 40, submerged_weight_kn_m: 1, outer_diameter_m: 0.3, inner_diameter_m: 0.25, bending_stiffness_kn_m2: 500 }],
    friction_coefficient: 0.25,
    friction_basis: 'made-up example value',
    back_tension_kn: 20,
    back_tension_basis: 'made-up example value',
    radial_clearance_m: 0.1,
    radial_clearance_basis: 'made-up example value',
    allowable_bending_stress_mpa: 100,
    allowable_basis: 'made-up example value',
  },
  // Text for the generated tool lists (see mcp-server/catalog.js).
  catalog: {
    instructions: {
      text: 'J-tube pull-in force and product bending',
    },
    label: {
      text: 'J-tube pull-in',
      intro: 'screen a J-tube pull-in',
    },
    page: {
      summary:
        'Pull force in kN at the top of a J-tube for one position of the pull, split into back tension, submerged weight and friction on straights and in bends, with '
        + 'the contact force in the bends and the product bending stress against the user\'s allowable. Friction, back tension, clearance and allowable need a stated '
        + 'basis. Leaves out bending stiffness at the bend ends, ovalisation and dynamics.',
      basis: 'Closed-form string equilibrium as implemented by digitalmodel. No standard is cited',
      example:
        'A J-tube runs 10 m at 30 degrees from the bellmouth, then turns on a 5 m radius to 90 degrees and rises 20 m. The product is 40 m long, weighs 1 kN/m in water, '
        + 'is 0.3 m outside and 0.25 m inside with EI 500 kN m2, and has 0.1 m radial clearance. With friction 0.25, 20 kN back tension and 100 MPa allowable, all '
        + 'assumed values, what is the pull force and does the bending pass?',
    },
  },
};
