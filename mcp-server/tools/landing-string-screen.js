'use strict';

// Landing string hanging inside a marine riser: axial force ledger, axial stress and axial-force stretch.
// Port of digitalmodel.drilling_riser.landing_string.analyse_landing_string (issue digitalmodel #3946), in the same
// order of arithmetic and with the same refusals. Sections are listed top to bottom; z is depth below the string top.
//   A_o = pi D^2/4, A_i = pi (D - 2t)^2/4, A_s = A_o - A_i;  p_o = rho_o g z, p_i = p_s + rho_i g z
//   Te = Tw - p_i A_i + p_o A_o;  w_e = g (rho_s A_s + rho_i A_i - rho_o A_o);  Te_top = Te_bottom + w_e L
//   Te at the bottom = payload (effective) + overpull;  sigma_a = Tw / A_s;  hook = Tw(0) - p_s A_i(0)
//   stretch = sum (Tw_top + Tw_bottom)/2 L / (E A_s)
// The tool adds the wall area and effective weight per metre of each section and the compression warning.
const { RefusedInput } = require('./common');

const MAX_SECTIONS = 12;
// analyse_landing_string refuses zero or less for these (positive=True); checked in crossCheck, not in the schema.
const POSITIVE = ['od_m', 'wall_m', 'length_m', 'steel_kg_m3', 'modulus_pa'];

const sectionSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['od_m', 'wall_m', 'length_m', 'steel_kg_m3', 'modulus_pa'],
  properties: {
    od_m: { type: 'number', maximum: 1, description: '[m]' },
    wall_m: { type: 'number', description: '[m]' },
    length_m: { type: 'number', maximum: 5000, description: '[m]' },
    steel_kg_m3: { type: 'number', maximum: 20000, description: '[kg/m3]' },
    modulus_pa: { type: 'number', description: '[Pa]' },
  },
};

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['sections', 'payload_n', 'bore_kg_m3',
    'annulus_kg_m3', 'bore_pressure_pa', 'overpull_n', 'g_m_s2'],
  properties: {
    sections: { type: 'array', minItems: 1, maxItems: MAX_SECTIONS, items: sectionSchema },
    payload_n: { type: 'number', minimum: 0, maximum: 2e7, description: 'Effective [N]' },
    bore_kg_m3: { type: 'number', minimum: 0, maximum: 3000, description: '[kg/m3]' },
    annulus_kg_m3: { type: 'number', minimum: 0, maximum: 3000, description: '[kg/m3]' },
    bore_pressure_pa: { type: 'number', minimum: 0, maximum: 2e8, description: '[Pa]' },
    overpull_n: { type: 'number', minimum: 0, maximum: 2e7, description: '[N]' },
    g_m_s2: { type: 'number', minimum: 9.7, maximum: 9.9, description: '[m/s2]' },
  },
};

const plain = value => Number(value.toPrecision(6)).toLocaleString('en-US', { maximumFractionDigits: 6 });

function crossCheck(args) {
  const zero = args.sections.flatMap((s, i) => POSITIVE.filter(k => !(s[k] > 0)).map(k => `sections.${i}.${k}`));
  if (zero.length) return `${zero[0]}: must be above 0`;
  const thick = args.sections.findIndex(s => !(s.wall_m < s.od_m / 2));
  if (thick >= 0) return `sections.${thick}.wall_m: must be less than half od_m`;
  return null;
}

function numbers(s) {
  const od = s.od_m;
  const wall = s.wall_m;
  const ao = Math.PI * od ** 2 / 4;
  const ai = Math.PI * (od - 2 * wall) ** 2 / 4;
  return { ao, ai, as: ao - ai, length: s.length_m, rhoS: s.steel_kg_m3, e: s.modulus_pa };
}

function compute(args) {
  const g = args.g_m_s2;
  const rhoI = args.bore_kg_m3;
  const rhoO = args.annulus_kg_m3;
  const ps = args.bore_pressure_pa;
  // Sections are named S1, S2, ... from the top.
  const names = args.sections.map((_, i) => `S${i + 1}`);
  const nums = args.sections.map(numbers);
  let te = args.payload_n + args.overpull_n;
  let z = nums.reduce((sum, n) => sum + n.length, 0);
  const out = [];
  for (let i = nums.length - 1; i >= 0; i -= 1) {
    const n = nums[i];
    const zTop = z - n.length;
    const wall = (teZ, depth) => teZ - rhoO * g * depth * n.ao + (ps + rhoI * g * depth) * n.ai;
    const we = g * (n.rhoS * n.as + rhoI * n.ai - rhoO * n.ao);
    const teTop = te + we * n.length;
    const twTop = wall(teTop, zTop);
    const twBot = wall(te, z);
    const stretch = (twTop + twBot) / 2 * n.length / (n.e * n.as);
    out.push({
      name: names[i],
      depth_top_m: zTop,
      depth_bottom_m: z,
      wall_area_m2: n.as,
      effective_weight_n_per_m: we,
      effective_tension_top_n: teTop,
      effective_tension_bottom_n: te,
      wall_tension_top_n: twTop,
      wall_tension_bottom_n: twBot,
      axial_stress_top_pa: twTop / n.as,
      axial_stress_bottom_pa: twBot / n.as,
      stretch_m: stretch,
    });
    te = teTop;
    z = zTop;
  }
  out.reverse();
  const hook = out[0].wall_tension_top_n - ps * nums[0].ai;
  // Python sum() adds left to right from 0, top section first.
  const stretch = out.reduce((sum, r) => sum + r.stretch_m, 0);
  if (![hook, stretch].every(Number.isFinite)) {
    throw new RefusedInput('The force ledger falls outside the numeric range of this screen');
  }

  const warnings = [];
  const compressed = out.filter(r => r.wall_tension_top_n < 0 || r.wall_tension_bottom_n < 0).map(r => r.name);
  if (compressed.length) {
    warnings.push(`The wall is in axial compression in ${compressed.join(', ')}. Buckling of the string is not checked here.`);
  }
  if (hook < 0) warnings.push(`The hook load is ${plain(hook)} N: the string floats in the fluids given.`);
  if (rhoI > 0 && ps === 0 && rhoO > rhoI) {
    warnings.push('The bore fluid is lighter than the annulus fluid with no surface pressure; check both densities.');
  }

  return {
    result: { sections: out, hook_load_n: hook, axial_stretch_m: stretch },
    method: 'Static force ledger from the bottom up. Effective tension Te = Tw - p_i A_i + p_o A_o with hydrostatic p_o = rho_o g z '
      + 'and p_i = p_s + rho_i g z; Te at the bottom is the payload (an effective force) plus the overpull, and Te rises by the '
      + 'effective weight w_e = g (rho_s A_s + rho_i A_i - rho_o A_o) per metre. Wall tension Tw can change by p_i ΔA_i - p_o ΔA_o at a section boundary. '
      + 'Axial stress Tw / A_s; hook load Tw(0) - p_s A_i(0); axial-force stretch sum (Tw_top + Tw_bottom)/2 L / (E A_s).',
    references: [
      'OpenStax University Physics Volume 1 (2016), section 14.1 (hydrostatic pressure) and section 14.4 (Archimedes), '
        + 'as implemented by digitalmodel drilling_riser.landing_string',
      'OpenStax University Physics Volume 1 (2016), section 12.3, equations 12.34 and 12.36 (axial stress and strain)',
    ],
    citations: [
      {
        code_id: 'openstax-university-physics-1', publisher: 'OpenStax', revision: '2016', section: '14.1, 14.4; 12.3, equations 12.34 and 12.36',
        note: 'Sections as cited in the digitalmodel drilling_riser.landing_string module docstring. '
          + 'https://openstax.org/books/university-physics-volume-1/pages/14-1-fluids-density-and-pressure',
      },
    ],
    assumptions: [
      'Both fluid columns are full to the string top; the external gauge pressure there is zero and the internal gauge pressure is the surface pressure given.',
      'The payload is an effective force: the weight in fluid of the hanger and completion with the end-pressure terms of the tool interface.',
      'The overpull reacts at the string bottom (a landed hanger or a stuck point), so it raises the force along the whole string.',
      'Each section is uniform and vertical; tool joints, upsets and couplings are not modelled.',
    ],
    validity_range: [
      'Static, hydrostatic only. The stretch is the axial-force part only: pressure-driven Poisson strain is not included, so it is not the total pressurized-string elongation.',
      'Not established: slip-crush, dynamic heave loads, bending, buckling, and shear or seal operations in the BOP.',
      'A screen of the force ledger from the inputs the user states. It approves no design and checks no yield or code limit.',
      `Tool limits: 1 to ${MAX_SECTIONS} sections, diameters to 1 m, lengths to 5,000 m each, fluids to 3,000 kg/m3, surface pressure to 200 MPa, forces to 20 MN.`,
    ],
    warnings,
  };
}

const unitChecks = [
  {
    field: 'steel_kg_m3', unit: 'kg/m3', low: 7700, high: 8100,
    value: args => args.sections.map(s => s.steel_kg_m3),
    basis: 'carbon and low-alloy steels are about 7,750 to 8,050 kg/m3; titanium and aluminium strings are lighter',
    hint: 'A specific gravity must be multiplied by 1,000.',
  },
  {
    field: 'modulus_pa', unit: 'Pa', low: 1e11, high: 2.2e11,
    value: args => args.sections.map(s => s.modulus_pa),
    basis: 'steel is about 2.0e11 to 2.1e11 Pa and titanium about 1.1e11 Pa',
    hint: 'A modulus in GPa must be multiplied by 1e9; in MPa by 1e6.',
  },
  {
    field: 'annulus_kg_m3', unit: 'kg/m3', low: 1000, high: 2400,
    basis: 'seawater is about 1,025 kg/m3 and drilling fluids up to about 2,400 kg/m3',
    hint: 'A specific gravity must be multiplied by 1,000; a density in ppg by 119.83.',
  },
];

// Invented two-section string, from digitalmodel test test_landing_string.py (pressure-area march).
const EXAMPLE = {
  sections: [
    { od_m: 0.168275, wall_m: 0.0127, length_m: 1200, steel_kg_m3: 7850, modulus_pa: 2.07e11 },
    { od_m: 0.1397, wall_m: 0.0092, length_m: 800, steel_kg_m3: 7850, modulus_pa: 2.07e11 },
  ],
  payload_n: 120000,
  bore_kg_m3: 1100,
  annulus_kg_m3: 1300,
  bore_pressure_pa: 2e7,
  overpull_n: 0,
  g_m_s2: 9.80665,
};

module.exports = {
  name: 'landing_string_screen',
  title: 'Landing string force ledger, stress and stretch inside a riser',
  description: 'Landing string in a riser: section tension, stress, stretch; hook load. Static.',
  inputSchema,
  crossCheck,
  compute,
  unitChecks,
  portedFrom: ['digitalmodel.drilling_riser.landing_string.analyse_landing_string'],
  source: 'mcp-server/tools/landing-string-screen.js',
  links: {},
  example: EXAMPLE,
  evidence: {
    checked_against: {
      check_kind: 'independent code',
      comparator: 'digitalmodel drilling_riser.landing_string.analyse_landing_string at e5f5779e (4 parity cases, tolerance 1e-9 relative), '
        + 'whose tests check the stretch in air against the hanging-bar closed form, the hook load against air weight less Archimedes buoyancy '
        + 'and the wall tension against a two-section pressure-area march. Hand check of the tool example: the hook load equals the effective '
        + 'tension at the top, 120,000 + 367.263 x 1,200 + 219.611 x 800 = 736,404.386 N, and the axial-force stretch is 1.053251 m.',
    },
    known_limits: [
      'No published landing-string case or field measurement is compared; the example string is invented.',
      'Static and hydrostatic only: dynamic heave loads, bending, buckling of a wall in compression, slip-crush and BOP shear or seal loads are not checked.',
      'The stretch is the axial-force part only; pressure-driven Poisson strain is left out, so it is not the total elongation of a pressurized string.',
      'Uniform vertical sections: tool joints, upsets and couplings are not modelled, so the wall area and weight of a jointed string are approximate.',
      'No yield, code or utilisation limit is applied to the axial stress.',
    ],
  },
  // Text for the generated tool lists (see mcp-server/catalog.js).
  catalog: {
    label: { text: 'landing string force ledger', intro: 'find the hook load, stress and stretch of a landing string' },
    page: {
      summary: 'Axial force ledger of a landing string hanging inside a marine riser, section by section: wall and effective '
        + 'tension at both ends, axial stress and stretch, with the hook load. Hydrostatic fluids inside and outside, a surface '
        + 'pressure, the payload and an overpull. Static screen; no Poisson strain, slip-crush or dynamic load.',
      basis: '<a href="https://openstax.org/books/university-physics-volume-1/pages/14-1-fluids-density-and-pressure">OpenStax '
        + 'University Physics Volume 1, sections 12.3, 14.1 and 14.4</a> as implemented by digitalmodel',
      example: 'An invented landing string has 1,200 m of 168.275 x 12.7 mm pipe over 800 m of 139.7 x 9.2 mm pipe, steel at '
        + '7,850 kg/m3. Bore fluid 1,100 kg/m3 at 20 MPa surface pressure, annulus fluid 1,300 kg/m3, 120 kN payload in fluid. '
        + 'Give the hook load and the stretch.',
    },
  },
};
