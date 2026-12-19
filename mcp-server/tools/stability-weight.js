'use strict';

// Port of digitalmodel.subsea.on_bottom_stability.dnv_rp_f109.absolute_stability_margin.
const { SITE, RefusedInput } = require('./common');

const MAX_FORCE_N_PER_M = 1e7;
const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['submerged_weight_n_per_m', 'horizontal_peak_n_per_m', 'lift_peak_n_per_m', 'mu_soil', 'gamma_sc'],
  properties: {
    submerged_weight_n_per_m: {
      type: 'number', exclusiveMinimum: 0, maximum: MAX_FORCE_N_PER_M,
      description: 'Supplied net downward submerged pipe weight [N/m]',
    },
    horizontal_peak_n_per_m: {
      type: 'number', minimum: 0, maximum: MAX_FORCE_N_PER_M,
      description: 'Horizontal peak force H for the extreme cycle [N/m], including inertia',
    },
    lift_peak_n_per_m: {
      type: 'number', minimum: 0, maximum: MAX_FORCE_N_PER_M,
      description: 'Upward lift peak L for the same extreme cycle [N/m]',
    },
    mu_soil: { type: 'number', exclusiveMinimum: 0, maximum: 2, description: 'Pipe-soil friction coefficient μ [dimensionless]' },
    gamma_sc: { type: 'number', exclusiveMinimum: 0, maximum: 10, description: 'Selected safety factor γ for this case [dimensionless]' },
    passive_resistance_n_per_m: {
      type: 'number', minimum: 0, maximum: MAX_FORCE_N_PER_M,
      description: 'Fixed passive soil resistance R [N/m]. Omit for zero credit. A positive value requires passive_resistance_basis',
    },
    passive_resistance_basis: {
      enum: ['initial_penetration', 'prior_loading'],
      description: 'Source of positive passive resistance before the extreme cycle',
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
  if (lateral > 1) warnings.push('The supplied submerged weight fails the lateral slip check.');
  if (vertical > 1) warnings.push('The supplied submerged weight fails the uplift check.');
  return {
    result: {
      required_weight_n_per_m: required,
      supplied_weight_n_per_m: weight,
      weight_margin_ratio: ratio,
      weight_margin_n_per_m: weight - required,
      governing_check: governing,
      is_stable: lateral <= 1 && vertical <= 1,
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
    }],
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
  description:
    'Screen DNV-RP-F109 §3.6.2 absolute static stability using extreme-cycle peaks, friction and a safety factor. '
    + 'Returns required submerged weight and margin in N/m, governing check and both utilisations. '
    + 'Supply the submerged weight and the peak horizontal and lift forces in N/m, the pipe-soil friction coefficient '
    + 'and the safety factor. Screening result only. '
    + 'Show the notice in the result word for word.',
  inputSchema,
  crossCheck,
  compute,
  portedFrom: ['digitalmodel.subsea.on_bottom_stability.dnv_rp_f109.absolute_stability_margin'],
  source: 'mcp-server/tools/stability-weight.js',
  links: { standards_page: `${SITE}/standards/dnv-rp-f109-on-bottom-stability.html` },
  // Issue #374 record: review_basis in tests/js/fixtures/mcp-golden/stability_weight.json.
  // Section 3.6 was read in the October 2010 edition as amended in November 2011.
  editionBasis: require('./common').followsEdition('DNV-RP-F109', '2010-10, amended 2011-11'),
  example: {
    submerged_weight_n_per_m: 600, horizontal_peak_n_per_m: 200, lift_peak_n_per_m: 100, mu_soil: 0.5, gamma_sc: 1.25,
  },
  // Text for the generated tool lists (see mcp-server/catalog.js).
  catalog: {
    order: 10,
    instructions: {
      rank: 13,
      text: 'required submerged weight for static stability',
    },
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
