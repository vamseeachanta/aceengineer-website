'use strict';

// Mooring line tension utilisation of a spread at a prescribed vessel offset, intact or with one line lost.
// Port of digitalmodel.subsea.mooring_analysis.designer.MooringDesigner.analyze_intact_condition and
// analyze_damaged_condition, with _grounded_line (grounded touchdown catenary of each line solved for the
// anchor-to-fairlead reach) and resolve_analysis_method, in the same order of arithmetic and with the same refusals:
//   fairlead = vessel-local point + (offset along x, 0); z = fairlead z + water_depth (no sway or yaw)
//   reach(H) = L - s + a acosh(1 + z/a), s = sqrt(z (z + 2a)), a = H / w;  solve reach(H) = |anchor - fairlead|
//   T = sqrt(H² + (w s)²) x dynamic_factor (x n / (n - 1) for the lines left when one is lost)
//   safety factor = MBS / T against the ABS Table 3 factor of the condition and analysis method.
const { RefusedInput, digitalmodelExample, EDITION_NOT_ESTABLISHED } = require('./common');
const { atLeast, atMost, exceeds } = require('../limits');

const GRAVITY = 9.81; // CatenaryAnalyzer.g
const ISCLOSE = 1e-9; // math.isclose default, relative

// MooringDesigner.SAFETY_FACTORS (ABS Guide for Position Mooring Systems, April 2022, Section 3/7.7, Table 3, DEC;
// the digitalmodel docstring notes that API RP 2SK 3rd edition (2005), Sec. 7.2, Table 5 gives the same rows as
// 50 % / 60 % MBS intact and 70 % / 80 % MBS damaged).
const FACTORS = {
  intact: { quasi_static: 2.0, dynamic: 1.67 },
  damaged: { quasi_static: 1.43, dynamic: 1.25 },
};
const TABLE_ROW = {
  intact: { quasi_static: 'all intact, quasi-static', dynamic: 'all intact, dynamic' },
  damaged: { quasi_static: 'one broken line at new equilibrium, quasi-static', dynamic: 'one broken line at new equilibrium, dynamic' },
};

const range = (lo, hi, unit) => ({ type: 'number', minimum: lo, maximum: hi, description: `[${unit}]` });
const positive = (hi, unit) => ({ type: 'number', exclusiveMinimum: 0, maximum: hi, description: `[${unit}]` });
// Coordinates are bounded to 20 km in crossCheck, which keeps the listed schema short.
// The number of coordinates is checked in crossCheck too.
const point = n => ({ type: 'array', minItems: n, items: { type: 'number' } });
const COORDINATE_LIMIT_M = 2e4;

const line = {
  type: 'object',
  additionalProperties: false,
  required: ['fairlead_m', 'anchor_m', 'length_m', 'submerged_kg_per_m', 'mbs_kn'],
  properties: {
    fairlead_m: { ...point(3), description: 'x, y, z up [m]' },
    anchor_m: { ...point(2), description: 'x, y [m]' },
    length_m: positive(2e4, 'm'),
    submerged_kg_per_m: positive(2000, 'kg/m'),
    mbs_kn: positive(1e5, 'kN'),
  },
};

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['water_depth_m', 'lines', 'condition'],
  properties: {
    water_depth_m: positive(4000, 'm'),
    lines: { type: 'array', minItems: 2, maxItems: 24, items: line },
    offset_m: { ...range(-500, 500, 'm'), description: 'Along x [m]' },
    condition: { enum: ['intact', 'damaged'] },
    damaged_line: { type: 'integer', description: '[-]' }, // numbered from 1 in the order of lines
    dynamic_factor: { ...range(1, 5, '-'), description: 'Omit: 1.5 [-]' },
  },
};

const EXAMPLE = {
  water_depth_m: 100,
  lines: [[1, 0], [0, 1], [-1, 0], [0, -1]].map(([cx, cy]) => ({
    fairlead_m: [40 * cx, 40 * cy, -10], anchor_m: [822.6 * cx, 822.6 * cy],
    length_m: 800, submerged_kg_per_m: 100, mbs_kn: 6000,
  })),
  offset_m: 5,
  condition: 'intact',
  dynamic_factor: 1.5,
};

// CatenaryAnalyzer.solve_catenary for a uniform grounded line: arc, reach from touchdown and fairlead tension.
function catenary(H, w, z, length) {
  const a = H / w;
  const s = Math.sqrt(z * (z + 2 * a));
  const x = a * Math.acosh(1 + z / a);
  if (s > length * (1 + 1e-12)) {
    throw new RefusedInput(`Suspended arc length ${s.toFixed(3)} m exceeds the available line length ${length.toFixed(3)} m; `
      + 'the line lifts off and the grounded catenary model does not apply. Give a longer length_m');
  }
  return { s, x, grounded: Math.max(0, length - s), fairlead: Math.sqrt(H ** 2 + (w * s) ** 2) };
}

// MooringDesigner._grounded_line: the fairlead tension of one line at the offset.
// The offset is a surge along x with no sway or yaw, so the rotation of the engine is the identity.
function lineTension(spec, depth, surge) {
  const [x, y, zFairlead] = spec.fairlead_m;
  const [ax, ay] = spec.anchor_m;
  const reachToAnchor = Math.hypot(x + surge - ax, y - ay);
  const z = zFairlead - -depth;
  const length = spec.length_m;
  if (!(z > 0 && z < length)) throw new RefusedInput(`Line ${spec.line} requires a positive rise below its length: the fairlead_m z plus water_depth_m must lie between 0 and length_m`);
  const w = spec.submerged_kg_per_m * GRAVITY / 1000;
  const hLiftoff = w * (length - z) * (length + z) / (2 * z);
  const reach = H => {
    if (H === 0) return length - z;
    const r = catenary(H, w, z, length);
    return r.grounded + r.x;
  };
  const maxReach = reach(hLiftoff);
  const close = (p, q) => Math.abs(p - q) <= ISCLOSE * Math.max(Math.abs(p), Math.abs(q));
  const atLiftoff = close(reachToAnchor, maxReach);
  if (reachToAnchor <= length - z || (reachToAnchor > maxReach && !atLiftoff)) {
    throw new RefusedInput(`Line ${spec.line} reach ${Number(reachToAnchor.toPrecision(6))} m is outside the grounded catenary range of ${Number((length - z).toPrecision(6))} to ${Number(maxReach.toPrecision(6))} m. `
      + 'Check anchor_m and length_m, or reduce offset_m');
  }
  let H = hLiftoff;
  if (!atLiftoff) {
    // Bisection on [0, H at lift-off]: reach rises with H. digitalmodel uses brentq on the same bracket (xtol 2e-12).
    let lo = 0;
    let hi = hLiftoff;
    for (let i = 0; i < 300 && hi - lo > 1e-13 * Math.max(1, hi); i += 1) {
      const mid = (lo + hi) / 2;
      if (reach(mid) < reachToAnchor) lo = mid; else hi = mid;
    }
    H = (lo + hi) / 2;
  }
  const r = catenary(H, w, z, length);
  if (!close(r.grounded + r.x, reachToAnchor)) throw new RefusedInput(`Line ${spec.line} grounded catenary reach did not close; check anchor_m and length_m`);
  return r.fairlead;
}

function crossCheck(args) {
  const extra = args.lines.findIndex(l => l.fairlead_m.length !== 3 || l.anchor_m.length !== 2);
  if (extra >= 0) return `lines.${extra}: fairlead_m takes 3 coordinates (x, y, z) and anchor_m 2 (x, y)`;
  const far = args.lines.findIndex(l => [...l.fairlead_m, ...l.anchor_m].some(v => !(Math.abs(v) <= COORDINATE_LIMIT_M)));
  if (far >= 0) return `lines.${far}: fairlead_m and anchor_m coordinates must lie within ±${COORDINATE_LIMIT_M} m`;
  const high = args.lines.findIndex(l => l.fairlead_m[2] > 50);
  if (high >= 0) return `lines.${high}: the fairlead_m z, up from the sea surface, must be at most 50 m`;
  if (args.condition === 'damaged' && args.damaged_line === undefined) {
    return 'damaged_line must be specified for damaged condition';
  }
  if (args.condition === 'intact' && args.damaged_line !== undefined) {
    return 'damaged_line applies to the damaged condition only';
  }
  if (args.damaged_line !== undefined && !(args.damaged_line >= 1 && args.damaged_line <= args.lines.length)) {
    return `damaged_line ${args.damaged_line} must match exactly one line: give 1 to ${args.lines.length}`;
  }
  return null;
}

function compute(args) {
  const depth = args.water_depth_m;
  const offset = args.offset_m ?? 0;
  // MooringDesigner.resolve_analysis_method with no method given: factor 1.0 is quasi-static, any larger factor dynamic.
  const factor = args.dynamic_factor ?? 1.5;
  const method = factor === 1 ? 'quasi_static' : 'dynamic';
  const { condition } = args;
  const required = FACTORS[condition][method];
  // Lines are numbered from 1 in the order given.
  const numbered = args.lines.map((spec, i) => ({ ...spec, line: i + 1 }));
  const kept = condition === 'damaged' ? numbered.filter(l => l.line !== args.damaged_line) : numbered;
  const increase = condition === 'damaged' ? args.lines.length / kept.length : 1;

  const lines = kept.map(spec => {
    const pretension = lineTension(spec, depth, 0);
    const tension = lineTension(spec, depth, offset) * factor * increase;
    if (!Number.isFinite(tension)) throw new RefusedInput(`Line ${spec.line} returned a nonfinite tension; check submerged_kg_per_m and length_m`);
    const safety = spec.mbs_kn / tension;
    return {
      line_number: spec.line,
      pretension_kn: pretension,
      max_tension_kn: tension,
      mbs_kn: spec.mbs_kn,
      safety_factor: safety,
      required_safety_factor: required,
      utilisation_of_mbs: tension / spec.mbs_kn,
      utilisation: tension * required / spec.mbs_kn,
      min_mbs_required_kn: tension * required,
      passes: atLeast(safety, required),
    };
  });
  const governing = lines.reduce((worst, l) => (l.utilisation > worst.utilisation ? l : worst));
  const result = {
    condition,
    analysis_method: method,
    dynamic_factor: factor,
    load_increase_factor: increase,
    lines,
    governing_line: governing.line_number,
    governing_tension_kn: governing.max_tension_kn,
    governing_allowable_kn: governing.mbs_kn / governing.required_safety_factor,
    governing_utilisation: governing.utilisation,
    margin: 1 - governing.utilisation,
    all_pass: lines.every(l => l.passes),
  };
  const warnings = [];
  if (condition === 'damaged') {
    warnings.push(`The lines left carry their tension at the given offset times ${Number(increase.toPrecision(6))} (n / (n - 1)), `
      + 'the simplified redistribution of digitalmodel. The new equilibrium offset with the line lost is not solved; '
      + 'give the offset at that equilibrium if it is known.');
  }
  if (lines.some(l => exceeds(l.utilisation, 1) && atMost(l.utilisation_of_mbs, 1))) {
    warnings.push('At least one line fails the strength factor while its tension is below its MBS.');
  }
  return {
    result,
    method: 'Each line is a uniform, inextensible grounded catenary from an anchor on the seabed to its fairlead. The fairlead is '
      + 'moved by the offset along x, and the horizontal tension H is solved so that the grounded length plus '
      + 'the suspended reach a acosh(1 + z/a) (a = H/w) equals the anchor-to-fairlead distance. The fairlead tension '
      + 'sqrt(H² + (w s)²) is multiplied by the dynamic factor and, with one line lost, by n / (n - 1). '
      + `The safety factor MBS / T is compared with ${required.toFixed(2)} (${condition}, ${method.replace('_', '-')}).`,
    references: [
      `ABS Guide for Position Mooring Systems, April 2022, Section 3/7.7, Table 3 (DEC, ${TABLE_ROW[condition][method]})`,
      'API RP 2SK, 3rd edition (2005), Sec. 7.2, Table 5 (the same rows as tension limits in % of MBS), per digitalmodel',
      'Physics LibreTexts §19.3, The Catenary',
    ],
    citations: [{
      code_id: 'ABS-POSITION-MOORING', publisher: 'ABS', revision: '2022-04', section: '3/7.7, Table 3',
      note: 'Minimum breaking strength over maximum line load; values only.',
    }, {
      code_id: 'libretexts-92208', publisher: 'Physics LibreTexts', revision: null, section: '19.3',
      url: 'https://phys.libretexts.org/@go/page/92208',
    }, digitalmodelExample('mooring_line_utilisation')],
    assumptions: [
      'Every line is one uniform segment, inextensible, with a horizontal tangent at touchdown and its anchor on the seabed. '
        + 'Axial stretch and seabed friction are not included.',
      'The offset is given, not solved from the environmental load. Pretension is the fairlead tension at zero offset.',
      'The offset is along x, with no sway or yaw: orient the axes so that x points along the offset. '
        + 'dynamic_factor 1.0 selects the quasi-static factor; a larger factor selects the dynamic factor. '
        + 'Whether the factor covers the line dynamics is not checked.',
    ],
    validity_range: [
      'Screening only, not a mooring analysis: a coupled or dynamic analysis of the system is needed for design.',
      'DNV-OS-E301 partial safety factors on mean and dynamic tension are not offered by this tool.',
      'A line whose suspended arc would exceed its length (lift-off at the anchor) or that is too slack to touch down is refused.',
    ],
    warnings,
  };
}

module.exports = {
  name: 'mooring_line_utilisation',
  title: 'Mooring line tension utilisation (ABS Table 3)',
  description: 'Line tensions at an offset, intact or one line lost; safety factor on MBS vs ABS Table 3.',
  inputSchema,
  crossCheck,
  compute,
  editionBasis: EDITION_NOT_ESTABLISHED,
  portedFrom: [
    'digitalmodel.subsea.mooring_analysis.designer.MooringDesigner.analyze_intact_condition',
    'digitalmodel.subsea.mooring_analysis.designer.MooringDesigner.analyze_damaged_condition',
  ],
  source: 'mcp-server/tools/mooring-line-utilisation.js',
  links: {},
  example: EXAMPLE,
  // Text for the generated tool lists (see mcp-server/catalog.js).
  catalog: {
    label: { text: 'mooring line utilisation', intro: 'check mooring line tensions against MBS' },
    page: {
      summary: 'Tension in each line of a spread mooring at a prescribed vessel offset, intact or with one line lost, its safety '
        + 'factor on minimum breaking strength against the ABS Table 3 factor (the API RP 2SK Table 5 rows), the utilisation and '
        + 'the governing line. Screening only.',
      basis: 'ABS Guide for Position Mooring Systems (2022), Section 3/7.7, Table 3, as implemented by digitalmodel',
      example: 'Four 800 m lines of 100 kg/m in 100 m of water run from fairleads 40 m off the centre, 10 m below the surface, to '
        + 'anchors 822.6 m out. Each line has an MBS of 6,000 kN. With a 5 m surge and a dynamic factor of 1.5, which line governs '
        + 'and what is its utilisation?',
    },
  },
};
