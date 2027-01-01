'use strict';

// Minimum top tension of a marine drilling riser: slip-ring tension, then the tensioner-system and fleet-angle factors.
// Port of digitalmodel.drilling_riser.stackup.minimum_slip_ring_tension (T_SRmin) and
// digitalmodel.drilling_riser.assembly.minimum_top_tension_16q / tensioner_system_factor (T_min).
const { RefusedInput, EDITION_NOT_ESTABLISHED } = require('./common');

// digitalmodel.riser_database.getters RISER_F_WT_DEFAULT / RISER_F_BT_DEFAULT (= stackup F_WT_DEFAULT / F_BT_DEFAULT).
const F_WT_HELD = 1.05;
const F_BT_HELD = 0.96;

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['riser_type', 'weight_kn', 'buoyancy_kn', 'bore_area_m2', 'mud_kn_m3',
    'mud_column_m', 'water_kn_m3', 'water_column_m', 'tensioners', 'n_lost', 'efficiency'],
  properties: {
    riser_type: { type: 'string', enum: ['drilling', 'production'] },
    weight_kn: { type: 'number', minimum: 0, maximum: 100000, description: 'in water [kN]' },
    buoyancy_kn: { type: 'number', minimum: 0, maximum: 100000, description: '[kN]' },
    bore_area_m2: { type: 'number', minimum: 0, maximum: 1, description: '[m2]' },
    mud_kn_m3: { type: 'number', minimum: 0, maximum: 30, description: '[kN/m3]' },
    mud_column_m: { type: 'number', minimum: 0, maximum: 5000, description: '[m]' },
    water_kn_m3: { type: 'number', minimum: 0, maximum: 12, description: '[kN/m3]' },
    water_column_m: { type: 'number', minimum: 0, maximum: 5000, description: '[m]' },
    tensioners: { type: 'integer', minimum: 1, maximum: 24, description: '[count]' },
    n_lost: { type: 'integer', minimum: 0, maximum: 23, description: '[count]' },
    efficiency: { type: 'number', minimum: 0.5, maximum: 1, description: '[-]' },
    fleet_factor: { type: 'number', minimum: 1, maximum: 1.5, description: 'Default 1 [-]' },
    f_wt: { type: 'number', minimum: 1, maximum: 1.5, description: 'Default 1.05 [-]' },
    f_bt: { type: 'number', minimum: 0, maximum: 1, description: 'Default 0.96 [-]' },
  },
};

const plain = value => Number(value.toPrecision(6)).toLocaleString('en-US', { maximumFractionDigits: 6 });

function crossCheck(args) {
  if (args.riser_type === 'production') {
    return 'riser_type: this tool answers drilling risers only. The tension chain it ports is the marine drilling riser '
      + 'one: a mud column in the bore, buoyancy modules and a tensioner system whose units can be lost. A production riser '
      + 'is held by a different tension basis and is not covered';
  }
  if (args.n_lost >= args.tensioners) return 'n_lost: must be below tensioners';
  return null;
}

// assembly.tensioner_system_factor: N / (Rf (N - n)).
const systemFactor = (n, lost, rf) => n / (rf * (n - lost));

function compute(args) {
  const fwt = args.f_wt === undefined ? F_WT_HELD : args.f_wt;
  const fbt = args.f_bt === undefined ? F_BT_HELD : args.f_bt;
  const fleet = args.fleet_factor === undefined ? 1 : args.fleet_factor;
  const ws = args.weight_kn;
  const bn = args.buoyancy_kn;
  // stackup.minimum_slip_ring_tension: Ws fwt - Bn fbt + Ai (dm Hm - dw Hw).
  const weightTerm = ws * fwt;
  const buoyancyTerm = bn * fbt;
  const contents = args.bore_area_m2 * (args.mud_kn_m3 * args.mud_column_m
    - args.water_kn_m3 * args.water_column_m);
  const slipRing = weightTerm - buoyancyTerm + contents;
  if (!(slipRing > 0)) {
    throw new RefusedInput(`the slip-ring tension is ${plain(slipRing)} kN, which is not positive: the factored buoyancy is not `
      + 'outweighed by the factored riser weight and the bore contents, so this minimum tension does not apply. Check buoyancy_kn (net lift, not module '
      + 'weight) and weight_kn (weight in water, not in air)');
  }
  const n = args.tensioners;
  const factor = systemFactor(n, args.n_lost, args.efficiency);
  const top = slipRing * factor * fleet;
  const noneLost = slipRing * systemFactor(n, 0, args.efficiency) * fleet;
  const oneLost = n > 1 ? slipRing * systemFactor(n, 1, args.efficiency) * fleet : null;
  if (![top, noneLost].every(Number.isFinite)) {
    throw new RefusedInput('The minimum top tension falls outside the numeric range of this screen');
  }

  const warnings = [];
  if (args.mud_kn_m3 > 0 && args.mud_kn_m3 < args.water_kn_m3) {
    // Equal fluid heads can differ by a rounding error after multiplication.
    const roundoff = Number.EPSILON * args.bore_area_m2 * args.water_kn_m3 * args.water_column_m;
    const effect = Math.abs(contents) <= roundoff ? 'do not change' : contents < 0 ? 'reduce' : 'increase';
    warnings.push(`The drilling fluid is lighter than seawater. At the given column heights, the bore contents ${effect} the tension.`);
  }
  if (args.mud_column_m < args.water_column_m) {
    warnings.push('The mud column is shorter than the seawater column. In a riser full of mud down to the point of consideration it is '
      + 'normally the longer of the two; check both heights.');
  }

  return {
    result: {
      submerged_weight_kn: ws,
      weight_tolerance_kn: weightTerm - ws,
      submerged_weight_term_kn: weightTerm,
      buoyancy_uplift_kn: bn,
      buoyancy_loss_kn: bn - buoyancyTerm,
      buoyancy_term_kn: -buoyancyTerm,
      contents_term_kn: contents,
      slip_ring_tension_kn: slipRing,
      f_wt: fwt,
      f_bt: fbt,
      fleet_angle_factor: fleet,
      tensioner_system_factor: factor,
      minimum_top_tension_kn: top,
      minimum_top_tension_no_unit_lost_kn: noneLost,
      efficiency_and_fleet_angle_kn: noneLost - slipRing,
      tensioners_lost_kn: top - noneLost,
      minimum_top_tension_one_unit_lost_kn: oneLost,
    },
    method: 'Slip-ring tension T_SRmin = Ws fwt - Bn fbt + Ai (dm Hm - dw Hw). Minimum top tension T_min = T_SRmin N / (Rf (N - n)) '
      + 'times the fleet-angle factor. The parts are the riser weight Ws and its tolerance Ws (fwt - 1), the buoyancy -Bn and its '
      + 'loss Bn (1 - fbt), the bore contents, the efficiency and fleet-angle allowance T_SRmin (fleet / Rf - 1), and the units lost, '
      + 'T_min less the tension with no unit lost.',
    references: [
      'ABS Guidance Notes on Drilling Riser Analysis (2017), Section 3, Subsection 3, item iii), equations (3.1) and (3.2)',
      'API RP 16Q, tension factors fwt and fbt, Section 3.3, as held by digitalmodel',
    ],
    citations: [
      {
        code_id: 'abs-gn-drilling-riser-analysis', publisher: 'ABS', revision: '2017', section: 'Section 3, Subsection 3, item iii), equations (3.1) and (3.2)',
        note: 'Equations as implemented and cited in digitalmodel drilling_riser.stackup and drilling_riser.assembly. digitalmodel splits the '
          + 'reduction factor of equation (3.1) into the efficiency Rf and a separate fleet-angle factor.',
      },
      {
        code_id: 'api-rp-16q', publisher: 'API', revision: '1993', section: '3.3 (tension factors)',
        note: 'fwt 1.05 and fbt 0.96 as held by digitalmodel riser_database.getters, which cites the first edition (1993). '
          + 'digitalmodel drilling_riser names the second edition (2017) with its clause text not yet confirmed.',
      },
    ],
    assumptions: [
      args.f_wt === undefined && args.f_bt === undefined
        ? `f_wt = ${F_WT_HELD} and f_bt = ${F_BT_HELD} as held by digitalmodel; give f_wt and f_bt to use the values of the edition that applies.`
        : `f_wt = ${fwt} and f_bt = ${fbt}${args.f_wt === undefined || args.f_bt === undefined ? '; the factor not given is the one held by digitalmodel' : ', as given'}.`,
      ...(fwt < F_WT_HELD
        ? [`Use f_wt below ${F_WT_HELD} only if the riser has been accurately weighed (ABS GN 2017, 3/3 iii).`]
        : []),
      ...(fbt > F_BT_HELD
        ? [`Use f_bt above ${F_BT_HELD} only if the buoyancy material was weighed while submerged and compressed to the pressure at its rated water depth (ABS GN 2017, 3/3 iii).`]
        : []),
      'Ws is the weight in water of the riser below the slip ring, down to the point of consideration (usually the LMRP), '
        + 'flooded with seawater, so the fluid heads are counted once, in the contents term. Hm and Hw run to the same point.',
      `Efficiency Rf = ${plain(args.efficiency)} and fleet-angle factor ${plain(fleet)} are rig data given by the user`
        + `${args.fleet_factor === undefined ? ' (fleet-angle factor not given: 1.0)' : ''}. Rf here excludes the fleet angle, `
        + 'which has its own factor; the ABS reduction factor Rf of eq. (3.1) includes it.',
      `${args.n_lost} of ${n} tensioner units lost suddenly; the surviving units carry the whole tension.`,
    ],
    validity_range: [
      'Marine drilling risers in the connected mode only. No dynamic tension, stroke, recoil, riser angle or tensioner capacity check.',
      'A screening value from the weights and factors the user states. It approves no design and sets no tensioner setting.',
      'Tool limits: weights and lift to 100,000 kN, bore area to 1 m2, columns to 5,000 m, 1 to 24 tensioner units, efficiency 0.5 to 1.',
    ],
    warnings,
  };
}

const unitChecks = [
  {
    field: 'mud_kn_m3', unit: 'kN/m3', low: 8, high: 25,
    basis: 'drilling fluids weigh about 1 to 2.5 times water, about 10 to 25 kN/m3',
    hint: 'A density in kg/m3 must be multiplied by 0.00980665; a specific gravity by 9.80665; a mud weight in ppg by 1.1751.',
    rule: true,
  },
  {
    field: 'water_kn_m3', unit: 'kN/m3', low: 9.8, high: 10.3,
    basis: 'seawater of 1,000 to 1,050 kg/m3 weighs 9.8 to 10.3 kN/m3',
    hint: 'A density in kg/m3 must be multiplied by 0.00980665.',
  },
];

// Invented riser: 4,000 kN in water, 2,500 kN of buoyancy lift, 0.19 m2 bore, 14 kN/m3 mud, six tensioners at 90 %.
const EXAMPLE = {
  riser_type: 'drilling',
  weight_kn: 4000,
  buoyancy_kn: 2500,
  bore_area_m2: 0.19,
  mud_kn_m3: 14,
  mud_column_m: 1520,
  water_kn_m3: 10.05,
  water_column_m: 1500,
  tensioners: 6,
  n_lost: 1,
  efficiency: 0.9,
  fleet_factor: 1.02,
  f_wt: 1.05,
  f_bt: 0.96,
};

module.exports = {
  name: 'riser_top_tension',
  title: 'Minimum top tension of a drilling riser',
  description: 'Drilling riser minimum top tension (kN), its parts, one unit lost. No production riser.',
  inputSchema,
  crossCheck,
  compute,
  unitChecks,
  portedFrom: [
    'digitalmodel.drilling_riser.stackup.minimum_slip_ring_tension',
    'digitalmodel.drilling_riser.assembly.minimum_top_tension_16q',
    'digitalmodel.drilling_riser.assembly.tensioner_system_factor',
  ],
  source: 'mcp-server/tools/riser-top-tension.js',
  links: {},
  // digitalmodel cites the factors to the 1993 edition and the equations to the 2017 edition with its clause text unconfirmed.
  editionBasis: EDITION_NOT_ESTABLISHED,
  example: EXAMPLE,
  evidence: {
    checked_against: {
      check_kind: 'hand calculation only',
      comparator: 'Hand check of the first golden case (review basis): Ws fwt = 4,200 kN, Bn fbt = 2,400 kN, contents term '
        + '0.19 x (14 x 1520 - 10.05 x 1500) = 1,178.95 kN, T_SRmin = 2,978.95 kN; T_min = 2,978.95 x 6 / (0.9 x 5) x 1.02 = 4,051.372 kN; '
        + 'with no unit lost 3,376.143 kN. The inputs are invented. No published worked example is pinned.',
    },
    known_limits: [
      'Connected mode only: dynamic tension, stroke, recoil, riser angle and tensioner capacity are not checked.',
      'The held tension factors fwt 1.05 and fbt 0.96 cite the 1993 first edition of API RP 16Q; the clause text of the 2017 edition is not confirmed.',
      'Efficiency, fleet-angle factor and weights are user data; the result is only as good as those inputs.',
    ],
  },
  // Text for the generated tool lists (see mcp-server/catalog.js).
  catalog: {
    label: { text: 'drilling riser top tension', intro: 'find the minimum top tension of a drilling riser' },
    page: {
      summary: 'Minimum top tension of a marine drilling riser from its weight in water, the buoyancy lift and the mud column, '
        + 'with the tensioner-system allowance for units lost. Each part of the sum is returned, with the tension when one unit is '
        + 'lost. Production risers are refused. Screening only; no dynamic or capacity check.',
      basis: 'ABS Guidance Notes on Drilling Riser Analysis (2017), equations (3.1) and (3.2), as implemented by digitalmodel',
      example: 'An invented drilling riser weighs 4,000 kN in water and its buoyancy lifts 2,500 kN. The bore is 0.19 m2, full of '
        + '14 kN/m3 mud over 1,520 m, against 1,500 m of seawater. Six tensioners at 90 % efficiency, one lost. Give the minimum top tension.',
    },
  },
};
