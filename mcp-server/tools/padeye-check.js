'use strict';

// Pin bearing, pull-out shear area and net tension area of a built-up lifting padeye (screening).
// Port of the first family of digitalmodel.lifting_lug.padeye_checks (aceengineer-website #837), with the same order
// of arithmetic (N, mm, MPa):
//   total bearing thickness   T   = sum(n_i t_i)                              (_thickness)
//   pin bearing stress        f_p = P / (D_pin T)                             (padeye_bearing_stress)
//   pull-out shear area       A_s = 2 sum(n_i (R_i - D_h / 2) t_i)            (padeye_pullout_shear_area)
//   net tension area          A_n = sum(n_i (2 R_i - D_h) t_i)                (padeye_net_tension_area)
//   load on one plate         P_i = P t_i / T                                 (cheek_plate_load)
// The two areas are geometric, not permitted design areas; the engine applies no allowable, and neither does the
// tool. It gives no verdict: the user divides the load by the design area of the code they work to and compares the
// stress with that code's allowable. Shear and net-tension stresses are not engine outputs, so they are left out.
// The base section (built_up_section, padeye_base_moments) is omitted to preserve the legacy tools list reserve.

const { validate } = require('../validate');
const { RefusedInput } = require('./common');

const MAX_PLATES = 5;

const SCOPE = 'nominal stresses and geometric areas only: contact peaks, pin bending, hole ovalisation, the design '
  + 'area a code permits beyond the hole and every allowable stress are not covered';

// Shared field objects: tools/list shows each once.
const len = { type: 'number', exclusiveMinimum: 0, maximum: 10000, description: '[mm]' };

const plateSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['radius_mm', 'thickness_mm'],
  properties: {
    radius_mm: len,
    thickness_mm: len,
    count: { type: 'integer', minimum: 1, maximum: 4, default: 1, description: '[-]' },
  },
};

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['load_n', 'pin_mm', 'hole_mm', 'plates'],
  properties: {
    load_n: { type: 'number', minimum: 0, maximum: 1e9, description: '[N]' },
    pin_mm: len,
    hole_mm: len,
    plates: { type: 'array', minItems: 1, maxItems: MAX_PLATES, items: plateSchema },
  },
};

// Geometric checks the engine leaves to the caller: the pin fits the hole and every plate reaches beyond it.
function crossCheck(a) {
  if (a.hole_mm < a.pin_mm) return 'hole_mm: the hole must not be smaller than the pin';
  for (const [index, p] of a.plates.entries()) {
    if (!(p.radius_mm > a.hole_mm / 2)) return `radius_mm: plate ${index + 1}: the radius must exceed half the hole diameter`;
  }
  return null;
}

// Direct calls take bounded, finite JSON numbers only; text is refused. tools/call first reads a text that is
// exactly a plain number ("90") as that number (coerce.js), so the server accepts it where compute does not.
// Load is nonnegative, dimensions are positive, the pin fits the hole and each plate extends beyond it.
// Counts are optional whole numbers.
function compute(a) {
  const invalid = validate(inputSchema, a) || crossCheck(a);
  if (invalid) throw new RefusedInput(invalid);

  const load = a.load_n;
  const pin = a.pin_mm;
  const hole = a.hole_mm;
  const plates = a.plates.map(p => ({ radius: p.radius_mm, thickness: p.thickness_mm, count: p.count === undefined ? 1 : p.count }));

  // sum() in Python starts at 0 and adds left to right; so does this loop.
  let total = 0;
  for (const p of plates) total += p.count * p.thickness;
  const bearing = load / (pin * total);
  let shear = 0.0;
  for (const p of plates) shear += p.count * (p.radius - hole / 2.0) * p.thickness;
  shear = 2.0 * shear;
  let net = 0;
  for (const p of plates) net += p.count * (2.0 * p.radius - hole) * p.thickness;

  const warnings = [SCOPE];
  // The engine's close-fit rule of thumb, pin_hole_diameter(pin) = max(D + 3 mm, 1.05 D).
  const closeFit = Math.max(pin + 3.0, 1.05 * pin);
  if (hole > closeFit) {
    warnings.push(`the hole is wider than the close-fit rule of thumb max(D + 3 mm, 1.05 D) = ${closeFit.toFixed(1)} mm `
      + 'of digitalmodel pin_hole_diameter: a loose pin raises the contact peak above the nominal bearing stress');
  }

  const result = {
    total_thickness_mm: total,
    bearing_stress_mpa: bearing,
    pullout_shear_area_mm2: shear,
    net_tension_area_mm2: net,
    plates: plates.map(p => ({
      radius_mm: p.radius,
      thickness_mm: p.thickness,
      count: p.count,
      load_n: load * p.thickness / total,
    })),
  };

  return {
    result,
    method: 'Nominal working-stress quantities of a main plate with cheek plates (digitalmodel lifting_lug.padeye_checks). '
      + 'Pin bearing f_p = P / (D_pin sum(n t)); pull-out shear area A_s = 2 sum(n (R - D_h/2) t) through two planes per '
      + 'plate; net area across the hole A_n = sum(n (2R - D_h) t), the full width counted; load on each plate in '
      + 'proportion to its thickness, P t / sum(n t).',
    references: [
      'digitalmodel lifting_lug.padeye_checks (aceengineer-website #837): padeye_bearing_stress, '
        + 'padeye_pullout_shear_area, padeye_net_tension_area, cheek_plate_load',
    ],
    assumptions: [
      'The load is the pin load on the padeye in N; dimensions in mm; stresses in MPa (N/mm2).',
      'Each plate\'s thickness is its effective thickness: limit a cheek plate to a fraction of the plate it is welded '
        + 'to (for example 0.75 t) before entering it.',
    ],
    validity_range: [
      'Nominal P/A stresses and geometric areas. Contact peaks, pin bending and hole ovalisation are not included.',
      'Both geometric areas use the full plate width outside the hole. AISC ASD (1989) D3.2 (p. 5-41) is assumed to limit '
        + 'the transverse width that can count for pin-connected plates (clause text not confirmed). This tool does not apply these limits or any allowable stress. '
        + 'Use the design area and allowable stress from the governing code.',
    ],
    warnings,
  };
}

const unitChecks = [
  {
    field: 'load_n', unit: 'N', low: 1000, high: 50000000,
    basis: 'padeye pin loads run from about 1 kN for small lifting points to tens of MN for heavy-lift padeyes',
    hint: 'A load in kN must be multiplied by 1000; in tonnes, by 9806.65.',
  },
];

// The hand check of aceengineer-website #837: 500 kN on a 90 mm pin in a 94 mm hole; main plate R 180 x 40 mm,
// two cheek plates R 150 x 20 mm.
const EXAMPLE = {
  load_n: 500000,
  pin_mm: 90,
  hole_mm: 94,
  plates: [
    { radius_mm: 180, thickness_mm: 40, count: 1 },
    { radius_mm: 150, thickness_mm: 20, count: 2 },
  ],
};

module.exports = {
  name: 'padeye_check',
  title: 'Padeye bearing, pull-out and net area',
  description: 'Pin bearing stress, pull-out and net areas of a built-up padeye; no allowables.',
  inputSchema,
  crossCheck,
  compute,
  unitChecks,
  portedFrom: [
    'digitalmodel.lifting_lug.padeye_checks.padeye_bearing_stress',
    'digitalmodel.lifting_lug.padeye_checks.padeye_pullout_shear_area',
    'digitalmodel.lifting_lug.padeye_checks.padeye_net_tension_area',
    'digitalmodel.lifting_lug.padeye_checks.cheek_plate_load',
  ],
  source: 'mcp-server/tools/padeye-check.js',
  links: {},
  example: EXAMPLE,
  evidence: {
    checked_against: {
      check_kind: 'hand calculation only',
      comparator: 'Hand check of aceengineer-website #837: total thickness 40 + 2 x 20 = 80 mm; bearing 500,000 / '
        + '(90 x 80) = 69.444 MPa; pull-out area 2 x ((180 - 47) x 40 + 2 x (150 - 47) x 20) = 18,880 mm2; net area '
        + '(360 - 94) x 40 + 2 x (300 - 94) x 20 = 18,880 mm2; cheek plate load 500,000 x 20 / 80 = 125,000 N. '
        + 'The golden cases were generated from digitalmodel lifting_lug.padeye_checks, so they are not an independent '
        + 'check. No published worked example is pinned.',
    },
    known_limits: [
      'Nominal stresses: contact peaks, pin bending and hole ovalisation are not included.',
      'Geometric areas: the full plate width beyond the hole is counted, which can exceed the design area a code permits.',
      'No allowable stress or verdict: the user compares load / area with the code they work to.',
      'Shear and net-tension stresses and the weld checks are not engine outputs of this family, so they are left out; the base section is not in this tool.',
    ],
  },
  catalog: {
    label: { text: 'padeye check', intro: 'size the pin bearing, pull-out and net areas of a lifting padeye' },
    page: {
      summary: 'Pin bearing stress, the geometric two-plane pull-out shear area and the net area across the hole of a '
        + 'main plate with cheek plates, and the load each plate takes. '
        + 'Nominal quantities with no allowable applied.',
      basis: 'closed-form statics and section properties, as implemented by digitalmodel lifting_lug.padeye_checks',
      example: 'A padeye carries 500 kN on a 90 mm pin in a 94 mm hole. The main plate has a 180 mm radius and is 40 mm '
        + 'thick, with two 20 mm cheek plates of 150 mm radius. Find the pin bearing stress and the pull-out area.',
    },
  },
};
