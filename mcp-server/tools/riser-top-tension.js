'use strict';

// Minimum top tension of a marine drilling riser with one tensioner lost.
// Port of digitalmodel.drilling_riser.stackup.minimum_slip_ring_tension (T_SRmin and its default factors f_wt and f_bt)
// and digitalmodel.drilling_riser.assembly.tensioner_system_factor and minimum_top_tension_16q.

const { RefusedInput } = require('./common');

const G = 9.80665; // kg/m3 -> N/m3 for the densities; the engine reads kN/m3
const F_WT_DEFAULT = 1.05; // stackup.F_WT_DEFAULT; the tool offers no other value
const F_BT_DEFAULT = 0.96; // stackup.F_BT_DEFAULT

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['riser_type', 'flooded_weight_kn', 'buoyancy_kn', 'bore_m', 'mud_kg_m3',
    'mud_column_m', 'seawater_kg_m3', 'sea_column_m', 'tensioners', 'efficiency'],
  properties: {
    riser_type: { enum: ['drilling', 'production'] },
    flooded_weight_kn: { type: 'number', minimum: 0, maximum: 200000, description: '[kN]' },
    buoyancy_kn: { type: 'number', minimum: 0, maximum: 200000, description: '[kN]' },
    bore_m: { type: 'number', minimum: 0.1, maximum: 1.5, description: '[m]' },
    mud_kg_m3: { type: 'number', minimum: 0, maximum: 3000, description: '[kg/m3]' },
    mud_column_m: { type: 'number', minimum: 0, maximum: 15000, description: '[m]' },
    seawater_kg_m3: { type: 'number', minimum: 900, maximum: 1100, description: '[kg/m3]' },
    sea_column_m: { type: 'number', minimum: 0, maximum: 15000, description: '[m]' },
    tensioners: { type: 'integer', minimum: 2, maximum: 24, description: '[count]' },
    efficiency: { type: 'number', minimum: 0.5, maximum: 1, description: '[dimensionless]' },
    fleet_factor: { type: 'number', minimum: 1, maximum: 1.5, description: '[dimensionless]' },
  },
};

const plain = v => Number(v.toPrecision(6)).toLocaleString('en-US', { maximumFractionDigits: 6 });

function crossCheck(args) {
  if (args.riser_type === 'production') {
    return 'riser_type: this minimum top tension is the API RP 16Q method for marine drilling risers. A production riser is '
      + 'tensioned on another basis (for example API RP 2RD), so it is not calculated here';
  }
  return null;
}

// assembly.tensioner_system_factor: N / (Rf (N - n)).
const systemFactor = (units, lost, efficiency) => units / (efficiency * (units - lost));

function compute(args) {
  const fwt = F_WT_DEFAULT;
  const fbt = F_BT_DEFAULT;
  const fleet = args.fleet_factor ?? 1.0;
  const area = Math.PI * args.bore_m ** 2 / 4;
  const mud = args.mud_kg_m3 * G / 1000; // kN/m3
  const sea = args.seawater_kg_m3 * G / 1000;
  // stackup.minimum_slip_ring_tension: T_SRmin = Ws f_wt - Bn f_bt + Ai (dm Hm - dw Hw).
  const weightTerm = args.flooded_weight_kn * fwt;
  const buoyancyTerm = args.buoyancy_kn * fbt;
  const contentsTerm = area * (mud * args.mud_column_m - sea * args.sea_column_m);
  const tSrMin = weightTerm - buoyancyTerm + contentsTerm;
  if (!(tSrMin >= 0)) {
    throw new RefusedInput(`the minimum slip-ring tension is ${plain(tSrMin)} kN, below zero: the buoyancy and the seawater column exceed the `
      + 'weight and the mud column. Check buoyancy_kn, the columns and the densities');
  }
  const factorAll = systemFactor(args.tensioners, 0, args.efficiency);
  const factorOneLost = systemFactor(args.tensioners, 1, args.efficiency);
  const allUnits = tSrMin * factorAll * fleet;
  const oneLost = tSrMin * factorOneLost * fleet;
  const warnings = [];
  if (args.mud_column_m > 0 && args.mud_kg_m3 < args.seawater_kg_m3) {
    warnings.push('mud_kg_m3 is below the seawater density: a riser filled with a fluid lighter than seawater lowers the tension. Check the density.');
  }
  return {
    result: {
      weight_term_kn: weightTerm,
      weight_tolerance_kn: args.flooded_weight_kn * (fwt - 1),
      buoyancy_term_kn: -buoyancyTerm,
      buoyancy_loss_kn: args.buoyancy_kn * (1 - fbt),
      contents_term_kn: contentsTerm,
      slip_ring_tension_min_kn: tSrMin,
      tensioner_factor_all_units: factorAll,
      tensioner_factor_one_lost: factorOneLost,
      top_tension_all_units_kn: allUnits,
      tensioner_lost_allowance_kn: oneLost - allUnits,
      top_tension_one_lost_kn: oneLost,
      f_wt: fwt,
      f_bt: fbt,
      fleet_factor: fleet,
    },
    method: 'T_SRmin = Ws f_wt - Bn f_bt + Ai (dm Hm - dw Hw); T_min = T_SRmin N / (Rf (N - n)) x fleet-angle factor, with n = 1 '
      + 'tensioner lost (and n = 0 for comparison). Ai = pi ID^2 / 4; densities in kg/m3 times g = 9.80665 m/s^2.',
    references: [
      'API RP 16Q, Design, Selection, Operation and Maintenance of Marine Drilling Riser Systems, second edition (2017)',
      'ABS Guidance Notes on Drilling Riser Analysis (2017), Section 3, Subsection 3, item iii), Eq. (3.1) and (3.2)',
    ],
    assumptions: [
      'f_wt = 1.05 and f_bt = 0.96: the values digitalmodel holds from the ABS Guidance Notes on Drilling Riser Analysis (2017), Section 3/3 iii).',
      `Fleet-angle factor ${plain(fleet)}${args.fleet_factor === undefined ? ' (not given: 1.0, no allowance)' : ''}; mechanical efficiency Rf ${plain(args.efficiency)}.`,
      'flooded_weight_kn is the flooded steel weight in water and buoyancy_kn the net lift of the buoyancy modules, both above the slip ring; '
        + 'the fluid columns are counted once, in the contents term.',
      `The ${args.tensioners} tensioners share the load equally; one is lost suddenly.`,
    ],
    validity_range: [
      'Marine drilling risers only. A screening of the minimum top tension; it does not check the tensioner capacity, stroke, '
        + 'riser angles or a dynamic analysis, and it approves no design.',
      'digitalmodel has not confirmed the API RP 16Q clause text against a held edition.',
    ],
    warnings,
  };
}

const unitChecks = [
  {
    field: 'mud_kg_m3', unit: 'kg/m3', low: 800, high: 2400,
    basis: 'drilling fluids range from oil-based muds near 800 kg/m3 to heavy muds near 2,300 kg/m3 (19 ppg)',
    hint: 'A specific gravity must be multiplied by 1000; a mud weight in ppg by 119.83.',
  },
];

// Invented drilling riser in about 1,500 m of water: 9,000 kN flooded steel, 7,000 kN of buoyancy, 0.4826 m (19 in) bore.
const EXAMPLE = {
  riser_type: 'drilling',
  flooded_weight_kn: 9000,
  buoyancy_kn: 7000,
  bore_m: 0.4826,
  mud_kg_m3: 1500,
  mud_column_m: 1520,
  seawater_kg_m3: 1025,
  sea_column_m: 1500,
  tensioners: 6,
  efficiency: 0.9,
  fleet_factor: 1.02,
};

module.exports = {
  name: 'drilling_riser_top_tension',
  title: 'Drilling riser minimum top tension (API RP 16Q method)',
  description: 'Drilling riser T_SRmin parts, minimum top tension with one tensioner lost (API RP 16Q method). Refuses production risers.',
  inputSchema,
  crossCheck,
  compute,
  unitChecks,
  portedFrom: [
    'digitalmodel.drilling_riser.stackup.minimum_slip_ring_tension',
    'digitalmodel.drilling_riser.assembly.tensioner_system_factor',
    'digitalmodel.drilling_riser.assembly.minimum_top_tension_16q',
  ],
  editionBasis: require('./common').EDITION_NOT_ESTABLISHED,
  source: 'mcp-server/tools/riser-top-tension.js',
  links: {},
  example: EXAMPLE,
  catalog: {
    label: { text: 'drilling riser top tension', intro: 'find the minimum top tension of a drilling riser' },
    page: {
      summary: 'Minimum slip-ring tension of a marine drilling riser from its flooded weight, buoyancy and fluid columns, with each part '
        + 'of the sum, and the minimum top tension with one tensioner lost, from the tensioner count, efficiency and fleet angle. '
        + 'Production risers are refused. Screening only.',
      basis: 'API RP 16Q (2017) and ABS Guidance Notes on Drilling Riser Analysis (2017), as implemented by digitalmodel',
      example: 'An invented drilling riser in 1,500 m of water weighs 9,000 kN flooded and carries 7,000 kN of buoyancy. Find its minimum '
        + 'top tension with one of six tensioners lost, mud of 1,500 kg/m3 and an efficiency of 0.9.',
    },
  },
};
