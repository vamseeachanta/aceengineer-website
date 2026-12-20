'use strict';

// Minimum top tension of a marine drilling riser with one tensioner lost.
// Port of digitalmodel.drilling_riser.stackup.minimum_slip_ring_tension and
// digitalmodel.drilling_riser.assembly.tensioner_system_factor and minimum_top_tension_16q, in the same order of
// arithmetic and with the same refusals:
//   T_SRmin = Ws f_wt - Bn f_bt + Ai (dm Hm - dw Hw)
//   T_min   = T_SRmin x N / (Rf (N - n)) x fleet-angle factor
// The tool takes the mud density in kg/m3 and the bore as a diameter. It converts them as
// digitalmodel.drilling_riser.schedule_assembly does: kN/m3 = kg/m3 x 9.80665 / 1000, seawater 1025 kg/m3, and
// Ai = pi d^2 / 4. One tensioner is lost (n = 1), as aceengineer-website #463 asks. The tool list allows this entry
// 1,300 characters, so the seawater density and the number lost are fixed, not inputs.
// The parts of the sum (pipe, buoyancy, contents, tolerances, tensioner lost, fleet angle) are the same terms,
// regrouped so that they add up to T_min.
const { RefusedInput, EDITION_NOT_ESTABLISHED } = require('./common');

const G = 9.80665; // schedule_assembly._G
const KN_PER_KG = G / 1000; // schedule_assembly._KG_TO_KN
// digitalmodel.drilling_riser.stackup.F_WT_DEFAULT and F_BT_DEFAULT, cited there to the ABS Guidance Notes on
// Drilling Riser Analysis (2017), Section 3, Subsection 3, item iii).
const F_WT_DEFAULT = 1.05;
const F_BT_DEFAULT = 0.96;
const SEAWATER_KG_M3 = 1025; // schedule_assembly.SEAWATER_DENSITY_KG_M3
const N_LOST = 1;
const HELD = 'the value digitalmodel holds, cited there to the ABS Guidance Notes 2017';

const force = { type: 'number', minimum: 0, maximum: 50000 };
const column = { type: 'number', minimum: 0, maximum: 4000 };

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['riser_type', 'steel_submerged_weight_kn', 'buoyancy_uplift_kn', 'internal_diameter_m', 'mud_density_kg_m3',
    'mud_column_m', 'seawater_column_m', 'n_tensioners', 'efficiency'],
  properties: {
    riser_type: { enum: ['drilling', 'production'] },
    steel_submerged_weight_kn: { ...force, description: 'Ws flooded, no foam [kN]' },
    buoyancy_uplift_kn: { ...force, description: 'Bn foam lift [kN]' },
    internal_diameter_m: { type: 'number', minimum: 0.1, maximum: 1.5, description: 'Bore [m]' },
    mud_density_kg_m3: { type: 'number', minimum: 800, maximum: 2600, description: '[kg/m3]' },
    mud_column_m: { ...column, description: 'Mud level to point [m]' },
    seawater_column_m: { ...column, description: 'Sea surface to point [m]' },
    f_wt: { type: 'number', minimum: 1, maximum: 1.2, description: 'Omit: 1.05 [-]' },
    f_bt: { type: 'number', minimum: 0, maximum: 1, description: 'Omit: 0.96 [-]' },
    n_tensioners: { type: 'integer', minimum: 2, maximum: 24, description: '[count]' },
    efficiency: { type: 'number', exclusiveMinimum: 0, maximum: 1, description: 'Rf, rig data [-]' },
    fleet_angle_factor: { type: 'number', minimum: 1, maximum: 1.5, description: 'Omit: 1 [-]' },
  },
};

const plain = value => String(Number(value.toPrecision(4)));

function crossCheck(args) {
  if (args.riser_type === 'production') {
    return 'riser_type: the tool covers drilling risers only. Its rule is the API RP 16Q minimum tension of a marine drilling '
      + 'riser on a tensioner system, with a mud column inside and an allowance for tensioners lost; the top tension of a '
      + 'production riser follows from its own design basis (API STD 2RD and the riser analysis), not from this rule. '
      + 'Use the tool for a drilling riser only';
  }
  return null;
}

// assembly.tensioner_system_factor: N / (Rf (N - n)).
const systemFactor = (n, failed, efficiency) => n / (efficiency * (n - failed));

function compute(args) {
  const fWt = args.f_wt ?? F_WT_DEFAULT;
  const fBt = args.f_bt ?? F_BT_DEFAULT;
  const fleet = args.fleet_angle_factor ?? 1;
  const ws = args.steel_submerged_weight_kn;
  const bn = args.buoyancy_uplift_kn;
  const area = Math.PI * args.internal_diameter_m ** 2 / 4;
  const dm = args.mud_density_kg_m3 * KN_PER_KG;
  const dw = SEAWATER_KG_M3 * KN_PER_KG;

  // stackup.minimum_slip_ring_tension, same order of arithmetic.
  const weightTerm = ws * fWt;
  const buoyancyTerm = bn * fBt;
  const contents = area * (dm * args.mud_column_m - dw * args.seawater_column_m);
  const slipRing = weightTerm - buoyancyTerm + contents;
  // assembly.minimum_top_tension_16q refuses a negative T_SRmin (validate.non_negative).
  if (!(slipRing >= 0)) {
    throw new RefusedInput(`steel_submerged_weight_kn, buoyancy_uplift_kn: the slip-ring tension is ${plain(slipRing)} kN, below zero. `
      + 'The buoyancy and the seawater column outweigh the pipe and the mud, so the rule gives no minimum. '
      + 'Check the two weights, the two columns and the mud density');
  }
  const factor = systemFactor(args.n_tensioners, N_LOST, args.efficiency);
  const minimum = slipRing * factor * fleet;
  const noneLost = slipRing * systemFactor(args.n_tensioners, 0, args.efficiency) * fleet;

  const warnings = [];
  if (args.mud_column_m < args.seawater_column_m) {
    warnings.push(`The mud column (${plain(args.mud_column_m)} m) is shorter than the seawater column (${plain(args.seawater_column_m)} m): `
      + 'the mud level lies below the sea surface. Check both columns; they are measured from the mud level and from the sea surface to the same point.');
  }
  if (contents < 0) {
    warnings.push(`The contents term is ${plain(contents)} kN, below zero: the mud column weighs less than the seawater column it replaces, so it lowers the tension. Check the mud density and both columns.`);
  }

  return {
    result: {
      minimum_top_tension_kn: minimum,
      top_tension_none_lost_kn: noneLost,
      slip_ring_tension_kn: slipRing,
      pipe_weight_kn: ws,
      buoyancy_kn: -bn,
      contents_kn: contents,
      weight_tolerance_kn: weightTerm - ws,
      buoyancy_loss_kn: bn - buoyancyTerm,
      tensioner_lost_kn: slipRing * factor - slipRing,
      fleet_angle_kn: minimum - slipRing * factor,
      tensioner_system_factor: factor,
      internal_area_m2: area,
    },
    method: 'T_SRmin = Ws f_wt - Bn f_bt + Ai (dm Hm - dw Hw); T_min = T_SRmin N / (Rf (N - n)) x fleet-angle factor, n = 1. '
      + 'The parts add up to T_min: pipe Ws, buoyancy -Bn, contents Ai (dm Hm - dw Hw), tolerances Ws (f_wt - 1) and Bn (1 - f_bt), '
      + 'tensioner lost T_SRmin (N / (Rf (N - 1)) - 1), and fleet angle. top_tension_none_lost_kn is the same with n = 0.',
    citations: [
      { code_id: 'api-rp-16q', publisher: 'API', revision: null, section: 'minimum top tension (tension factors f_wt, f_bt and the tensioner-system reduction)',
        note: 'As implemented in digitalmodel drilling_riser.stackup and assembly. digitalmodel names the second edition (2017) with the clause text pending confirmation, and cites the first edition (1993), section 3.3, for the two factors; the edition is not established.' },
      { code_id: 'abs-gn-drilling-riser-analysis', publisher: 'ABS', revision: '2017', section: 'Section 3, Subsection 3, item iii), Eq. (3.1) and (3.2)',
        note: 'Guidance Notes on Drilling Riser Analysis, as cited by digitalmodel for the equation and for f_wt 1.05 and f_bt 0.96.' },
    ],
    references: [
      'API RP 16Q, Design, Selection, Operation and Maintenance of Marine Drilling Riser Systems: minimum top tension, '
        + 'as implemented by digitalmodel (edition and clause not confirmed there)',
      'ABS Guidance Notes on Drilling Riser Analysis (2017), Section 3, Subsection 3, item iii), Eq. (3.1) and (3.2), as cited by digitalmodel',
    ],
    assumptions: [
      'Ws is the submerged weight of the steel string above the point of consideration with its bore flooded, without the buoyancy; '
        + 'Bn is the gross lift of the buoyancy modules. The fluid inside is counted once, in the contents term.',
      `f_wt ${plain(fWt)} (${args.f_wt === undefined ? HELD : 'as given'}) and f_bt ${plain(fBt)} (${args.f_bt === undefined ? HELD : 'as given'}). `
        + 'Give your own where the rig or the operator sets them.',
      `Rf ${plain(args.efficiency)} is the mechanical efficiency of the tensioner system as given; digitalmodel holds no value for it. `
        + `The fleet-angle factor is ${plain(fleet)}${args.fleet_angle_factor === undefined ? ' (neutral)' : ''}, applied after Rf.`,
      `One of ${args.n_tensioners} equal tensioners lost at once. Densities give weights with g = 9.80665 m/s^2; `
        + `seawater ${SEAWATER_KG_M3} kg/m^3, as in digitalmodel; Ai = pi d^2 / 4 of the ${plain(args.internal_diameter_m)} m bore.`,
    ],
    validity_range: [
      'A screening estimate of the minimum tension of a drilling riser. It approves no design. It does not check the tensioner '
        + 'capacity, stroke or recoil, the riser stresses, the dynamic response or the disconnect conditions.',
      'Tool limits: drilling risers only, one tensioner lost, seawater 1025 kg/m^3; weights to 50,000 kN, columns to 4,000 m, bore 0.1 to 1.5 m, mud 800 to 2,600 kg/m^3, '
        + '2 to 24 tensioners, f_wt 1 to 1.2, f_bt 0 to 1, fleet-angle factor 1 to 1.5.',
    ],
    warnings,
  };
}

// Invented drilling riser in about 1,500 m of water: six tensioners, one lost.
const EXAMPLE = {
  riser_type: 'drilling',
  steel_submerged_weight_kn: 6000,
  buoyancy_uplift_kn: 4500,
  internal_diameter_m: 0.48,
  mud_density_kg_m3: 1400,
  mud_column_m: 1525,
  seawater_column_m: 1500,
  n_tensioners: 6,
  efficiency: 0.9,
};

module.exports = {
  name: 'riser_min_top_tension',
  title: 'Minimum top tension of a drilling riser',
  description: 'API RP 16Q drilling riser minimum top tension, one tensioner lost, each part of the sum. Refuses production risers.',
  inputSchema,
  crossCheck,
  compute,
  unitChecks: [],
  portedFrom: [
    'digitalmodel.drilling_riser.stackup.minimum_slip_ring_tension',
    'digitalmodel.drilling_riser.assembly.tensioner_system_factor',
    'digitalmodel.drilling_riser.assembly.minimum_top_tension_16q',
  ],
  editionBasis: EDITION_NOT_ESTABLISHED,
  source: 'mcp-server/tools/riser-min-top-tension.js',
  links: {},
  example: EXAMPLE,
  catalog: {
    label: { text: 'drilling riser top tension', intro: 'find the minimum top tension of a drilling riser' },
    page: {
      summary: 'Minimum top tension of a marine drilling riser by the API RP 16Q rule, with one tensioner lost, and each '
        + 'part of the sum: pipe, buoyancy, contents, tolerances, tensioner lost and fleet angle. Production risers are refused. '
        + 'Screening only.',
      basis: 'API RP 16Q minimum top tension (ABS Guidance Notes on Drilling Riser Analysis 2017, Eq. 3.1 and 3.2), as implemented by digitalmodel',
      example: 'An invented drilling riser has a submerged steel weight of 6,000 kN, 4,500 kN of foam lift and a 0.48 m bore, with '
        + '1,400 kg/m3 mud over 1,525 m and 1,500 m of seawater. Give its minimum top tension with one of six tensioners lost at an efficiency of 0.9.',
    },
  },
};
