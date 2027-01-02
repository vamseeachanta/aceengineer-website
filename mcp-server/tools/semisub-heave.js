'use strict';

// Port of digitalmodel.naval_architecture.semisub_heave.heave_screen (PRO-136, digitalmodel #5475), with
// HeaveInput, Member, heave_force_per_amplitude and the dispersion relation of
// digitalmodel.hydrodynamics.diffraction.long_wave_limits.wavenumber, in the same order of arithmetic and with
// the same refusal: no RAO value within 15 % of the natural period without damping.
//
// The tool list allows this entry 1,300 characters, so the tool takes a subset of the Python inputs: the total
// heave added mass (not the pontoon coefficient path), no reference diffraction RAO and a fixed period grid.
// Members are named by their position in the list.
const { RefusedInput } = require('./common');

const G = 9.80665;
const RHO_T_M3 = 1.025;
const RESONANCE_BAND = 0.15;
// digitalmodel Member.overlaps (digitalmodel #6438): members touching within 1 micrometre share a face; a deeper overlap is a shared volume.
const OVERLAP_TOL_M = 1e-6;
// digitalmodel's default grid is 5 to 30 s by 0.5 s (51 rows). The tool returns at most 40 rows, so it uses
// 5 to 30 s by 1 s (26 rows), and the parity adapter passes the same periods to Python.
const PERIODS_S = Array.from({ length: 26 }, (_, i) => 5 + i);

const coordinate = { type: 'number', minimum: -500, maximum: 500, description: '[m]' };
const size = { type: 'number', exclusiveMinimum: 0, maximum: 200, description: '[m]' };

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['members', 'mass_t', 'added_mass_t'],
  properties: {
    members: {
      type: 'array', minItems: 1, maxItems: 20,
      items: {
        type: 'object', additionalProperties: false, required: ['x_m', 'y_m', 'z_bottom_m', 'z_top_m'],
        properties: {
          x_m: coordinate,
          y_m: coordinate,
          z_bottom_m: coordinate,
          z_top_m: coordinate,
          diameter_m: size,
          length_m: size,
          width_m: size,
        },
      },
    },
    mass_t: { type: 'number', exclusiveMinimum: 0, maximum: 500000, description: '[t]' },
    added_mass_t: { type: 'number', minimum: 0, maximum: 500000, description: '[t]' },
    // Zero damping is refused: it would bypass the resonance guard that an omitted damping applies (review of #454).
    damping_kn_s_m: { type: 'number', exclusiveMinimum: 0, maximum: 100000, description: '[kN s/m]' },
    water_depth_m: { type: 'number', exclusiveMinimum: 0, maximum: 12000, description: 'Omit: deep [m]' },
    heading_deg: { type: 'number', minimum: -360, maximum: 360, description: '[degrees]' },
  },
};

const plain = value => String(Number(value.toPrecision(4)));

// Member.overlaps: true when two prisms share a volume, not just a face or an edge. Same tests and order as Python:
// vertical overlap first, then circle-circle, circle-rectangle (nearest point of the rectangle) or rectangle-rectangle.
function overlaps(a, b) {
  if (Math.min(a.z_top_m, b.z_top_m) - Math.max(a.z_bottom_m, b.z_bottom_m) <= OVERLAP_TOL_M) return false;
  const [dx, dy] = [Math.abs(a.x_m - b.x_m), Math.abs(a.y_m - b.y_m)];
  const circles = [a, b].filter(m => m.diameter_m !== undefined);
  if (circles.length === 2) return Math.hypot(dx, dy) < 0.5 * (a.diameter_m + b.diameter_m) - OVERLAP_TOL_M;
  if (circles.length === 1) {
    const rect = circles[0] === a ? b : a;
    const gap = Math.hypot(Math.max(dx - 0.5 * rect.length_m, 0), Math.max(dy - 0.5 * rect.width_m, 0));
    return gap < 0.5 * circles[0].diameter_m - OVERLAP_TOL_M;
  }
  return dx < 0.5 * (a.length_m + b.length_m) - OVERLAP_TOL_M && dy < 0.5 * (a.width_m + b.width_m) - OVERLAP_TOL_M;
}

function crossCheck(args) {
  for (const [i, m] of args.members.entries()) {
    const circle = m.diameter_m !== undefined;
    const rect = m.length_m !== undefined || m.width_m !== undefined;
    if (circle === rect || (rect && (m.length_m === undefined || m.width_m === undefined))) {
      return `members.${i}: give diameter_m for a circular plan, or length_m and width_m for a rectangle, not both`;
    }
    if (!(m.z_bottom_m < 0) || !(m.z_top_m > m.z_bottom_m)) {
      return `members.${i}: z_bottom_m must be below still water (negative) and z_top_m above z_bottom_m. Heights are read upward from still water`;
    }
    if (args.water_depth_m !== undefined && m.z_bottom_m < -args.water_depth_m) {
      return `members.${i}: z_bottom_m lies below the seabed at ${plain(-args.water_depth_m)} m. Check the member heights or water_depth_m`;
    }
  }
  // HeaveInput refuses two members that share a volume, which would count twice (digitalmodel #6438).
  for (const [i, a] of args.members.entries()) {
    for (let j = i + 1; j < args.members.length; j += 1) {
      if (overlaps(a, args.members[j])) {
        return `members.${i} and members.${j} overlap: members may share a face but not a volume (the overlap would count twice). Stop a column at the pontoon top, or split the members`;
      }
    }
  }
  if (!args.members.some(m => m.z_top_m >= 0)) return 'members: no member pierces the water surface, so there is no waterplane. Give at least one member with z_top_m at or above 0';
  // digitalmodel shares added mass among the fully submerged members only and drops it without a message when there
  // are none (review of #454); the tool refuses that input instead.
  if (args.added_mass_t > 0 && args.members.every(m => m.z_top_m >= 0)) {
    return 'added_mass_t: no member is fully submerged, so there is no pontoon or plate to carry the added mass, and dropping it would make '
      + 'the natural period read short. For a barge or another hull whose members all pierce the surface, give the hull bottom as a '
      + 'separate fully submerged member (for example its lowest 0.5 m, sharing a face with the member above), which then carries the '
      + 'added mass; or give 0 and read the natural period as a lower bound';
  }
  return null;
}

// long_wave_limits.wavenumber: w^2 = g k tanh(k h) by Newton iteration on x = k h.
function wavenumber(omega, depth, gravity) {
  const kDeep = omega * omega / gravity;
  if (depth === Infinity) return kDeep;
  const target = kDeep * depth;
  let x = target < 1 ? Math.sqrt(target) : target;
  for (let i = 0; i < 100; i += 1) {
    const t = Math.tanh(x);
    const f = x * t - target;
    const df = t + x * (1 - t * t);
    const step = f / df;
    x -= step;
    if (Math.abs(step) <= 1e-15 * Math.max(1, x)) break;
  }
  return x / depth;
}

// Bessel J1 by Miller's downward recurrence, normalised with J0 + 2 (J2 + J4 + ...) = 1. It is accurate to a few
// units in the last place for every k R the schema allows; scipy.special.j1 is the reference in Python.
function besselJ1(x) {
  if (x === 0) return 0;
  const top = 2 * Math.ceil((x + 40 + 10 * Math.sqrt(x)) / 2);
  let [next, current, sum, j1] = [0, 1e-30, 0, 0];
  for (let n = top; n > 0; n -= 1) {
    const previous = (2 * n / x) * current - next;
    [next, current] = [current, previous];
    if (Math.abs(current) > 1e250) {
      [next, current, sum, j1] = [next * 1e-250, current * 1e-250, sum * 1e-250, j1 * 1e-250];
    }
    if (n - 1 === 1) j1 = current;
    if ((n - 1) % 2 === 0 && n - 1 > 0) sum += current;
  }
  // current holds J0 (scaled); sum holds J2 + J4 + ... (scaled).
  return j1 / (current + 2 * sum);
}

// numpy.sinc: sin(pi x) / (pi x), 1 at 0.
function sinc(x) {
  const y = Math.PI * (x === 0 ? 1e-20 : x);
  return Math.sin(y) / y;
}

const area = m => (m.diameter_m !== undefined ? Math.PI * m.diameter_m ** 2 / 4 : m.length_m * m.width_m);
const pierces = m => m.z_top_m >= 0;

// Member.phase_average: mean of exp(-i k (x cos b + y sin b)) over the plan, as [re, im].
function phaseAverage(m, k, beta) {
  const arg = -k * (m.x_m * Math.cos(beta) + m.y_m * Math.sin(beta));
  let factor;
  if (m.diameter_m !== undefined) {
    const kr = k * m.diameter_m / 2;
    factor = kr < 1e-12 ? 1 : 2 * besselJ1(kr) / kr;
  } else {
    factor = sinc(k * m.length_m * Math.cos(beta) / (2 * Math.PI)) * sinc(k * m.width_m * Math.sin(beta) / (2 * Math.PI));
  }
  return [Math.cos(arg) * factor, Math.sin(arg) * factor];
}

// cosh k(z + h) / cosh kh without overflow; e^{kz} in deep water.
function depthFactor(k, z, h) {
  if (h === Infinity) return Math.exp(k * z);
  return Math.exp(k * z) * (1 + Math.exp(-2 * k * (z + h))) / (1 + Math.exp(-2 * k * h));
}

// sinh k(z + h) / sinh kh, zero at the bed: the fluid's vertical acceleration, which drives the added-mass force
// (digitalmodel _vertical_motion_factor, #514). exp(kh) is scaled out before dividing; e^{kz} in deep water.
function verticalMotionFactor(k, z, h) {
  if (h === Infinity) return Math.exp(k * z);
  return Math.exp(k * z) * Math.expm1(-2 * k * (z + h)) / Math.expm1(-2 * k * h);
}

function memberAddedMass(inp) {
  // added_mass_t shared among the submerged members in proportion to plan area, keyed by list position.
  const sub = inp.members.map((m, i) => [m, i]).filter(([m]) => !pierces(m));
  const out = {};
  const total = sub.reduce((s, [m]) => s + area(m), 0);
  if (!sub.length || total <= 0) return out;
  for (const [m, i] of sub) out[i] = inp.added_mass_t * area(m) / total;
  return out;
}

// heave_force_per_amplitude (kN/m) as [re, im]; planPhase false puts every member at one plan point.
function heaveForce(inp, a33, omega, planPhase = true) {
  const h = inp.depth;
  const k = wavenumber(omega, h, G);
  const beta = inp.heading_deg * Math.PI / 180;
  const rhoG = RHO_T_M3 * G;
  let re = 0;
  let im = 0;
  for (const [i, m] of inp.members.entries()) {
    const [pr, pi] = planPhase ? phaseAverage(m, k, beta) : [1, 0];
    let f = rhoG * area(m) * depthFactor(k, m.z_bottom_m, h);
    if (!pierces(m)) {
      f -= rhoG * area(m) * depthFactor(k, m.z_top_m, h);
      f -= a33[i] * omega ** 2 * verticalMotionFactor(k, 0.5 * (m.z_bottom_m + m.z_top_m), h);
    }
    re += f * pr;
    im += f * pi;
  }
  return [re, im];
}

// _cancellation: longest period below 60 s at which the in-phase forces cancel, from 600 geometric steps and bisection.
function cancellation(inp, a33, lo = 3, hi = 60) {
  const force = t => heaveForce(inp, a33, 2 * Math.PI / t, false)[0];
  const n = 600;
  const [a0, b0] = [Math.log10(hi), Math.log10(lo)];
  const step = (b0 - a0) / (n - 1);
  const periods = Array.from({ length: n }, (_, i) => (i === 0 ? hi : i === n - 1 ? lo : 10 ** (i * step + a0)));
  let [prevT, prevF] = [periods[0], force(periods[0])];
  for (const t of periods.slice(1)) {
    const f = force(t);
    // Compare signs, as digitalmodel: the product of two tiny forces can underflow to 0.
    if ((prevF < 0) !== (f < 0)) {
      let [a, b, fa] = [t, prevT, f];
      for (let i = 0; i < 80; i += 1) {
        const mid = 0.5 * (a + b);
        const fm = force(mid);
        if ((fa < 0) !== (fm < 0)) b = mid;
        else [a, fa] = [mid, fm];
      }
      return 0.5 * (a + b);
    }
    [prevT, prevF] = [t, f];
  }
  return null;
}

function rao(inp, a33, t, tn, stiffness, totalMass) {
  if (inp.damping_kn_s_m === undefined && Math.abs(t - tn) <= RESONANCE_BAND * tn) return null;
  const w = 2 * Math.PI / t;
  const [fr, fi] = heaveForce(inp, a33, w);
  return Math.hypot(fr, fi) / Math.hypot(stiffness - totalMass * w * w, w * (inp.damping_kn_s_m || 0));
}

function compute(args) {
  const inp = {
    ...args,
    heading_deg: args.heading_deg ?? 0,
    depth: args.water_depth_m ?? Infinity,
  };
  const a33 = memberAddedMass(inp);
  const aw = inp.members.filter(pierces).reduce((s, m) => s + area(m), 0);
  const stiffness = RHO_T_M3 * G * aw;
  const added = Object.values(a33).reduce((s, v) => s + v, 0);
  const totalMass = inp.mass_t + added;
  const tn = 2 * Math.PI * Math.sqrt(totalMass / stiffness);
  const tc = cancellation(inp, a33);
  const table = PERIODS_S.map(t => ({ period_s: t, rao_m_m: rao(inp, a33, t, tn, stiffness, totalMass) }));

  const warnings = [];
  if (args.damping_kn_s_m === undefined) {
    warnings.push(`No damping given: no RAO value within 15 % of the natural period ${tn.toFixed(2)} s.`);
  }
  if (tc === null) warnings.push('The column and pontoon forces do not cancel between 3 and 60 s: no cancellation period.');

  const result = {
    waterplane_area_m2: aw,
    stiffness_kn_m: stiffness,
    added_mass_t: added,
    natural_period_s: tn,
    cancellation_period_s: tc,
    rao_table: table,
  };
  const numbers = [aw, stiffness, added, tn, ...table.map(r => r.rao_m_m).filter(v => v !== null)];
  if (!numbers.every(Number.isFinite)) throw new RefusedInput('The heave response falls outside the numeric range of this screen');
  return {
    result,
    method: 'Froude-Krylov pressure on the wetted horizontal faces (finite-depth Airy wave, plane-wave phase averaged over each face: '
      + '2 J1(kR)/(kR) for a circle, sinc in x and y for a rectangle) minus a33 ω² sinh k(z_c + h) / sinh kh on the submerged members (the vertical acceleration; the pressure takes cosh). '
      + 'z/ζ = F / (C - (M + A) ω² + i ω B), C = ρ g A_w, T_n = 2π √((M + A) / C). The cancellation period is the longest period '
      + 'at which the column and pontoon forces, taken in phase at one plan point, cancel. Seawater 1.025 t/m3, g = 9.80665 m/s2.',
    references: ['Linear wave theory with Froude-Krylov integration and a strip added-mass correction; Faltinsen, Sea Loads on Ships and Offshore Structures (1990), Ch. 3 and 4'],
    citations: [{
      code_id: 'digitalmodel', publisher: 'digitalmodel', revision: '651689458ed698b2596d50a25da32b499c384924',
      section: 'naval_architecture.semisub_heave.heave_screen',
      note: 'Screening estimate from first principles. No class rule or code clause is claimed. It approves no design.',
    }],
    assumptions: [
      'Feasibility estimate, not a diffraction analysis: uncoupled rigid-body heave in long-crested regular waves.',
      'Added mass is constant with frequency: the total given, shared by the submerged members in proportion to plan area. '
        + 'digitalmodel also offers a sourced pontoon coefficient C_a ρ (π/4) b² L; this tool takes the total only.',
      'Damping B is the user\'s. Without it no RAO value is given within 15 % of the natural period. Viscous damping is included only through B.',
    ],
    validity_range: [
      'Compare with a diffraction analysis before use. digitalmodel heave_screen refuses the RAO where a diffraction reference differs by more than 20 % between 13 and 17 s; this tool takes no reference.',
      'Braces and members smaller than the wave length are treated in the same strip sense. Not covered: coupling with pitch and roll, '
        + 'wave drift, slow drift, mooring and riser stiffness, and the frequency dependence of added mass and damping.',
      'Tool limits are 1 to 20 members, coordinates -500 to 500 m, diameters, lengths and widths to 200 m, mass and added mass to 500000 t, '
        + 'damping above 0 and to 100000 kN s/m (omit it rather than give 0) and water depth to 12000 m (omit for deep water). The RAO table is 5 to 30 s by 1 s.',
    ],
    warnings,
  };
}

const unitChecks = [
  {
    field: 'mass_t', unit: 't', low: 100, high: 500000,
    basis: 'floating units for this screen weigh from some hundred tonnes to a few hundred thousand tonnes',
    hint: 'A mass in kg must be divided by 1000.',
  },
];

module.exports = {
  name: 'semisub_heave',
  listTitle: 'Semisub heave',
  title: 'Semisubmersible heave period and RAO estimate',
  description: 'Semisub heave natural, cancellation periods (s), RAO (m/m), none near Tn undamped; z up from still water.',
  inputSchema,
  crossCheck,
  compute,
  unitChecks,
  portedFrom: [
    'digitalmodel.naval_architecture.semisub_heave.heave_screen',
    'digitalmodel.naval_architecture.semisub_heave.heave_force_per_amplitude',
    'digitalmodel.hydrodynamics.diffraction.long_wave_limits.wavenumber',
  ],
  source: 'mcp-server/tools/semisub-heave.js',
  links: {},
  evidence: {
    checked_against: {
      check_kind: 'hand calculation only',
      comparator: 'The hand check of the golden review basis, worked again in this batch for the tool example: A_w = 4 x 144 = 576 m2, '
        + 'C = 1.025 x 9.80665 x 576 = 5789.846 kN/m, T_n = 2 pi sqrt((30700.8 + 12000) / 5789.846) = 17.063 s, the tool values. '
        + 'The RAO table and the cancellation period are checked against digitalmodel naval_architecture.semisub_heave.heave_screen '
        + 'by parity (5 cases), not by hand. No published worked example or diffraction result is pinned.',
    },
    known_limits: [
      'A strip estimate, not a diffraction analysis: heave is uncoupled from pitch and roll, and wave diffraction by the hull is ignored.',
      'Added mass and damping are the user\'s and constant with frequency; the RAO near the natural period follows the damping given.',
      'Not covered: wave drift, slow drift, mooring and riser stiffness, and irregular or short-crested seas.',
    ],
  },
  // Invented proportions (digitalmodel EXAMPLE_INPUT): ring pontoon 72 x 72 m, 12 m wide, 8 m high; four 12 x 12 m
  // columns at 60 m spacing; draft 20 m. Not a real unit.
  example: {
    members: [
      { x_m: 0, y_m: -30, z_bottom_m: -20, z_top_m: -12, length_m: 72, width_m: 12 },
      { x_m: 0, y_m: 30, z_bottom_m: -20, z_top_m: -12, length_m: 72, width_m: 12 },
      { x_m: -30, y_m: 0, z_bottom_m: -20, z_top_m: -12, length_m: 12, width_m: 48 },
      { x_m: 30, y_m: 0, z_bottom_m: -20, z_top_m: -12, length_m: 12, width_m: 48 },
      { x_m: -30, y_m: -30, z_bottom_m: -12, z_top_m: 16, length_m: 12, width_m: 12 },
      { x_m: -30, y_m: 30, z_bottom_m: -12, z_top_m: 16, length_m: 12, width_m: 12 },
      { x_m: 30, y_m: -30, z_bottom_m: -12, z_top_m: 16, length_m: 12, width_m: 12 },
      { x_m: 30, y_m: 30, z_bottom_m: -12, z_top_m: 16, length_m: 12, width_m: 12 },
    ],
    mass_t: 30700.8,
    added_mass_t: 12000,
    damping_kn_s_m: 500,
    water_depth_m: 1000,
  },
  // Text for the generated tool lists (see mcp-server/catalog.js).
  catalog: {
    label: {
      text: 'semisubmersible heave',
      intro: 'estimate the heave period and RAO of a semisubmersible',
    },
    page: {
      summary:
        'Heave natural period, the wave period at which column and pontoon forces cancel, and a heave RAO table of up to 40 periods for a hull '
        + 'of vertical columns, pontoons and heave plates. Froude-Krylov pressure with a strip added-mass correction. Without damping there is '
        + 'no RAO within 15 % of the natural period. Screening only; compare with a diffraction analysis.',
      basis: 'Linear wave theory and Froude-Krylov integration (Faltinsen 1990, Ch. 3 and 4) as implemented by digitalmodel',
      example:
        'An invented semisubmersible has two side pontoons 72 m by 12 m and two cross pontoons 12 m by 48 m, with their tops 12 m '
        + 'below still water and their bottoms at a draft of twenty metres, and four 12 m square columns centred 30 m off both '
        + 'centre lines that rise 16 m above still water. It weighs 30,700.8 t, with 12,000 t heave added mass and 500 kN s/m '
        + 'damping, in 1000 m of water. What are its heave natural and cancellation periods and its heave RAO?',
    },
  },
};
