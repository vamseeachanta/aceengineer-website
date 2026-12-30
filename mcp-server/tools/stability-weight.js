'use strict';

// Port of digitalmodel.subsea.on_bottom_stability.dnv_rp_f109.absolute_stability_margin.
const { SITE, RefusedInput, digitalmodelExample } = require('./common');
const { atMost, below, exceeds } = require('../limits');
const { otherReading, passesWith, readAs } = require('../unit-check');

const MAX_FORCE_N_PER_M = 1e7;
const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['submerged_weight_n_per_m', 'horizontal_peak_n_per_m', 'lift_peak_n_per_m', 'mu_soil', 'gamma_sc'],
  properties: {
    submerged_weight_n_per_m: {
      type: 'number', exclusiveMinimum: 0, maximum: MAX_FORCE_N_PER_M,
      description: '[N/m]',
    },
    horizontal_peak_n_per_m: {
      type: 'number', minimum: 0, maximum: MAX_FORCE_N_PER_M,
      description: 'Include inertia [N/m]',
    },
    lift_peak_n_per_m: {
      type: 'number', minimum: 0, maximum: MAX_FORCE_N_PER_M,
      description: 'Upward [N/m]',
    },
    mu_soil: { type: 'number', exclusiveMinimum: 0, maximum: 2, description: 'Friction [dimensionless]' },
    gamma_sc: { type: 'number', exclusiveMinimum: 0, maximum: 10, description: 'Safety factor [dimensionless]' },
    passive_resistance_n_per_m: {
      type: 'number', minimum: 0, maximum: MAX_FORCE_N_PER_M,
      description: 'Default 0. Positive needs basis [N/m]',
    },
    passive_resistance_basis: {
      enum: ['initial_penetration', 'prior_loading'],
    },
  },
};

function crossCheck(args) {
  if (args.passive_resistance_n_per_m > 0 && !args.passive_resistance_basis) {
    return 'positive passive_resistance_n_per_m requires passive_resistance_basis of initial_penetration or prior_loading';
  }
  if (args.passive_resistance_basis && !args.passive_resistance_n_per_m) {
    return 'passive_resistance_basis requires positive passive_resistance_n_per_m';
  }
  return null;
}

// A load in kN/m read as N/m is 1000 times too small and turns an unstable pipe into a stable one.
const LOAD_RANGE = {
  unit: 'N/m', low: 0.1, high: 50000,
  basis: 'drag 0.5 ρ C D U² is about 0.1 N/m for a 0.0213 m pipe at 0.1 m/s and about 50,000 N/m for a 1.5 m line at 5 m/s with C = 2.6',
  hint: 'A load in kN/m must be multiplied by 1000.',
};
const WEIGHT_RANGE = {
  unit: 'N/m', low: 4, high: 50000,
  basis: 'an empty sealed NPS 1/2 steel pipe in sea water weighs about 4.26 N/m for Schedule 5 and 12.27 N/m for Schedule 80',
  hint: 'A weight in kN/m must be multiplied by 1000.',
};
// The two inclusive endpoints are a factor of 1000 apart. A kN/m slip can map one onto the other.
const MAX_HORIZONTAL_TO_LIFT = 100;
const MAX_LIFT_TO_HORIZONTAL = 10;
const MIN_LATERAL_UTILISATION = 0.01;

const unitChecks = [
  // With no lift there is no second load to compare with.
  otherReading({
    field: 'horizontal_peak_n_per_m', unit: 'N/m', other: 'kN/m', factor: 1000, upTo: LOAD_RANGE.high / 1000,
    compute, verdict: ['is_stable', true], when: args => args.lift_peak_n_per_m === 0,
  }),
  { field: 'submerged_weight_n_per_m', ...WEIGHT_RANGE },
  { field: 'horizontal_peak_n_per_m', ...LOAD_RANGE },
  { field: 'lift_peak_n_per_m', ...LOAD_RANGE },
  { field: 'passive_resistance_n_per_m', ...LOAD_RANGE, basis: 'the same order as the peak loads it resists' },
  {
    // Drag and lift are both 0.5 ρ C D U² with coefficients of the same order. Inertia adds to H only,
    // so H can be many times L, while L is never many times H.
    ordinary: `lift_peak_n_per_m at most ${MAX_LIFT_TO_HORIZONTAL} times horizontal_peak_n_per_m, and horizontal at most ${MAX_HORIZONTAL_TO_LIFT} times lift`,
    relation: args => {
      const { horizontal_peak_n_per_m: h, lift_peak_n_per_m: l } = args;
      if (!(h > 0 && l > 0)) return null;
      const liftLarge = exceeds(l / h, MAX_LIFT_TO_HORIZONTAL);
      if (!liftLarge && !exceeds(h / l, MAX_HORIZONTAL_TO_LIFT)) {
        if (below(l / h, MAX_LIFT_TO_HORIZONTAL) && below(h / l, MAX_HORIZONTAL_TO_LIFT)) return null;
        const field = h < l ? 'horizontal_peak_n_per_m' : 'lift_peak_n_per_m';
        const converted = args[field] * 1000;
        const stable = a => passesWith(compute, a, ['is_stable', true]);
        if (!stable(args) || stable({ ...args, [field]: converted })) return null;
        return `Check the unit of ${field}, ${readAs(args[field], 'N/m')}. The load ratio is at an endpoint of the ordinary range. `
          + `If this load is in kN/m, multiplying it by 1000 gives ${converted} N/m and the pipe fails the stability check.`;
      }
      return `Check the units of horizontal_peak_n_per_m, ${readAs(h, 'N/m')}, and lift_peak_n_per_m, ${readAs(l, 'N/m')}. `
        + `${liftLarge ? `The lift is more than ${MAX_LIFT_TO_HORIZONTAL} times the horizontal load` : `The horizontal load is more than ${MAX_HORIZONTAL_TO_LIFT} times the lift`}. `
        + `The ordinary range is lift up to ${MAX_LIFT_TO_HORIZONTAL} times the horizontal load and horizontal load up to ${MAX_HORIZONTAL_TO_LIFT} times the lift, `
        + 'because the same velocity causes both and inertia adds to the horizontal load only. A load in kN/m must be multiplied by 1000.';
    },
  },
  {
    // An extreme cycle that uses less than 1 % of the resistance is 1000 times smaller than one that uses 10 times too much.
    ordinary: 'peak loads that use at least 1 % of the sliding resistance',
    relation: ({ submerged_weight_n_per_m: w, horizontal_peak_n_per_m: h, lift_peak_n_per_m: l, mu_soil: mu, gamma_sc: gamma,
      passive_resistance_n_per_m: r = 0 }) => {
      const utilisation = gamma * (h + mu * l) / (mu * w + r);
      return utilisation > 0 && below(utilisation, MIN_LATERAL_UTILISATION)
        ? `Check the units of the peak loads, horizontal ${readAs(h, 'N/m')} and lift ${readAs(l, 'N/m')}, and of the weight, ${readAs(w, 'N/m')}. `
          + 'The extreme-cycle loads use less than 1 % of the '
          + 'sliding resistance. The ordinary range is 1 % or more. A load in kN/m must be multiplied by 1000.'
        : null;
    },
  },
];

function compute(args) {
  const {
    submerged_weight_n_per_m: weight, horizontal_peak_n_per_m: horizontal, lift_peak_n_per_m: lift,
    mu_soil: mu, gamma_sc: gamma, passive_resistance_n_per_m: resistance = 0,
  } = args;
  const demand = gamma * (horizontal + mu * lift);
  const capacity = mu * weight + resistance;
  const lateral = demand / capacity;
  const requiredVertical = gamma * lift;
  const vertical = requiredVertical / weight;
  const requiredLateral = Math.max(0, (demand - resistance) / mu);
  const required = Math.max(requiredLateral, requiredVertical);
  const ratio = required > 0 ? weight / required : null;
  const noLoad = horizontal === 0 && lift === 0;
  if (![demand, capacity, lateral, vertical, required, weight].every(Number.isFinite)
      || (ratio !== null && !Number.isFinite(ratio))
      || (!noLoad && demand === 0) || (lift > 0 && requiredVertical === 0)) {
    throw new RefusedInput('Weight, load or utilisation falls outside the numeric range of this screen');
  }

  // With fixed resistance, the larger weight boundary can have the smaller utilisation.
  const governing = noLoad ? 'no_load'
    : requiredVertical > 0 && requiredVertical >= requiredLateral ? 'uplift' : 'absolute_lateral';
  const warnings = [];
  if (exceeds(lateral, 1)) warnings.push('The supplied submerged weight fails the lateral slip check.');
  if (exceeds(vertical, 1)) warnings.push('The supplied submerged weight fails the uplift check.');
  return {
    result: {
      required_weight_n_per_m: required,
      supplied_weight_n_per_m: weight,
      weight_margin_ratio: ratio,
      weight_margin_n_per_m: weight - required,
      governing_check: governing,
      is_stable: atMost(lateral, 1) && atMost(vertical, 1),
      lateral_utilisation: lateral,
      vertical_utilisation: vertical,
      required_lateral_weight_n_per_m: requiredLateral,
      required_vertical_weight_n_per_m: requiredVertical,
    },
    method: 'Required submerged weight is the larger of the lateral requirement max(0, (γ(H + μL) - R) / μ) '
      + 'and the uplift requirement γL. Both utilisations γ(H + μL) / (μW + R) and γL / W must be at most 1. '
      + 'The margin is supplied weight W minus required weight. The ratio W / required weight is null at zero demand.',
    references: ['DNV-RP-F109 §3.6.2, equations (3.38) and (3.39) as implemented by digitalmodel absolute_stability_margin'],
    citations: [{
      code_id: 'dnv-rp-f109', publisher: 'DNV', revision: '2010-10, amended 2011-11', section: '3.6.2, equations (3.38) and (3.39)',
      note: 'Design criterion checked against the October 2010 edition as amended in November 2011. Later editions were not checked.',
    }, digitalmodelExample('stability_weight')],
    assumptions: [
      'Use extreme-cycle peaks, including inertia in H. Supply μ and the applicable safety factor γ explicitly.',
      'Passive resistance is zero unless qualified by initial penetration or prior loading. Use zero on rock. '
        + 'Exclude resistance generated by motion and recheck any fixed resistance if weight or penetration changes.',
    ],
    validity_range: [
      'Static only. This no-slip check excludes dynamic response, displacement, flotation and structural assessment.',
      'Supply positive downward weight and nonnegative peaks and resistance. '
        + 'Tool limits are 10,000,000 N/m per input, 0 < μ <= 2 and 0 < γ <= 10.',
    ],
    warnings,
  };
}

module.exports = {
  name: 'stability_weight',
  title: 'Required submerged weight for static stability (DNV-RP-F109)',
  description: 'DNV-RP-F109 §3.6.2 static stability, required weight and margin (N/m) from extreme-cycle peaks.',
  inputSchema,
  crossCheck,
  compute,
  unitChecks,
  verdicts: [{ field: 'is_stable', pass: true }],
  portedFrom: ['digitalmodel.subsea.on_bottom_stability.dnv_rp_f109.absolute_stability_margin'],
  source: 'mcp-server/tools/stability-weight.js',
  links: { standards_page: `${SITE}/standards/dnv-rp-f109-on-bottom-stability.html` },
  // Issue #374 record: review_basis in the mcp-golden fixture stability_weight.json.
  // Section 3.6 was read in the October 2010 edition as amended in November 2011.
  editionBasis: require('./common').followsEdition('DNV-RP-F109', '2010-10, amended 2011-11'),
  evidence: {
    checked_against: {
      check_kind: 'hand calculation only',
      comparator: 'Hand check of the first golden case against DNV-RP-F109 (October 2010, amended November 2011), 3.6.2, Eqs. (3.38) '
        + 'and (3.39): lateral utilisation 1.25 x (200 + 0.5 x 100) / (0.5 x 600) = 1.0417, vertical 1.25 x 100 / 600 = 0.2083, '
        + 'required weight 1.25 x 250 / 0.5 = 625 N/m. The golden cases were generated from digitalmodel '
        + 'subsea.on_bottom_stability.dnv_rp_f109 (5b20ebaf), so they are not an independent check. No published worked example is pinned.',
    },
    known_limits: [
      'Absolute static stability only: a line that may move a little within the allowed displacement needs less weight than this result.',
      'Peak loads H and L are caller inputs: the result is only as good as the hydrodynamic coefficients and the extreme-cycle kinematics behind them.',
      'Passive resistance R is a caller input with no default; resistance from motion must be left out, or the required weight is understated.',
      'The safety factor is an input and is not checked against the F109 safety-class tables.',
      'Later editions of DNV-RP-F109 were not checked.',
    ],
  },
  example: {
    submerged_weight_n_per_m: 600, horizontal_peak_n_per_m: 200, lift_peak_n_per_m: 100, mu_soil: 0.5, gamma_sc: 1.25,
  },
  // Text for the generated tool lists (see mcp-server/catalog.js).
  catalog: {
    order: 10,
    label: {
      rank: 13,
      text: 'stability',
      intro: 'check static stability',
    },
    page: {
      rank: 14,
      summary:
        'Required submerged pipe weight in N/m to resist lateral slip and uplift. Compares the '
        + 'supplied weight with both requirements and reports the margin and governing check. Supply '
        + 'extreme-cycle peak forces, soil friction and the safety factor. Static only.',
      basis: 'DNV-RP-F109 §3.6.2 as implemented by digitalmodel',
      example:
        'A pipe weighs 600 N/m in water. For the extreme cycle, the horizontal peak is 200 N/m and the '
        + 'lift peak is 100 N/m. With a soil friction coefficient of 0.5, a safety factor of 1.25 and no '
        + 'passive resistance, what submerged weight is required for static stability? Which check '
        + 'governs?',
    },
  },
};
