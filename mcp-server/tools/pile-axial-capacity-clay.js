'use strict';

// Port of digitalmodel.geotechnical.pile_capacity.alpha_method_capacity.
// The input limits are the ranges in digitalmodel.geotechnical.piles.validate_pile_inputs.
const { RefusedInput } = require('./common');
const { exceeds } = require('../limits');

const DEFAULT_NC = 9;

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['outside_diameter_m', 'embedded_length_m', 'undrained_shear_strength_kpa', 'effective_overburden_kpa'],
  properties: {
    outside_diameter_m: { type: 'number', minimum: 0.3, maximum: 3, description: 'Pile outside diameter D [m]' },
    embedded_length_m: { type: 'number', minimum: 10, maximum: 100, description: 'Embedded length L [m]' },
    undrained_shear_strength_kpa: { type: 'number', minimum: 10, maximum: 200, description: 'Undrained shear strength Su of the clay layer [kPa], one value for shaft and tip' },
    effective_overburden_kpa: { type: 'number', minimum: 10, maximum: 500, description: "Effective vertical overburden stress sigma_v' representative of the shaft [kPa], for example at mid-depth" },
    bearing_capacity_factor: { type: 'number', minimum: 5, maximum: 12, description: 'End bearing factor Nc. Default 9' },
  },
};

function compute(args) {
  const { outside_diameter_m: d, embedded_length_m: length, undrained_shear_strength_kpa: su } = args;
  const nc = args.bearing_capacity_factor === undefined ? DEFAULT_NC : args.bearing_capacity_factor;
  const psi = su / args.effective_overburden_kpa;
  const uncapped = 0.5 * psi ** (psi <= 1 ? -0.5 : -0.25);
  const alpha = Math.min(uncapped, 1);
  const friction = alpha * su;
  const shaft = friction * (Math.PI * d) * length;
  const tip = nc * su * (Math.PI * (d / 2) ** 2);
  const result = {
    total_capacity_kn: shaft + tip,
    shaft_friction_kn: shaft,
    end_bearing_kn: tip,
    alpha,
    unit_shaft_friction_kpa: friction,
    strength_ratio: psi,
    unit_end_bearing_kpa: nc * su,
  };
  if (!Object.values(result).every(v => Number.isFinite(v) && v > 0)) {
    throw new RefusedInput('Pile capacity falls outside the numeric range of this screen');
  }
  const warnings = [];
  if (exceeds(uncapped, 1)) {
    warnings.push("alpha is capped at 1.0 because Su/sigma_v' is below 0.25. Check whether the clay is still consolidating.");
  }
  if (exceeds(psi, 3)) {
    warnings.push("Su/sigma_v' is above 3. Check alpha against pile load tests in similar strongly overconsolidated clay.");
  }
  return {
    result,
    method: "Q = α Su π D L + Nc Su π D²/4 with ψ = Su/σv'. α = 0.5 ψ^-0.5 for ψ <= 1 and 0.5 ψ^-0.25 for ψ > 1, "
      + 'capped at 1.0.',
    references: ['API RP 2GEO Section 8.1.3 (alpha method for piles in clay, as implemented by digitalmodel alpha_method_capacity)'],
    citations: [{
      code_id: 'api-rp-2geo', publisher: 'API', revision: null, section: '8.1.3',
      note: 'Section number as cited by digitalmodel, which does not state an edition.',
    }],
    assumptions: [
      'One uniform clay layer along the whole shaft and below the tip.',
      'End bearing acts on the full gross tip area. This applies to a closed-ended pile or an open pile that is fully plugged.',
      'The capacity is ultimate and unfactored. The pile weight is not deducted.',
    ],
    validity_range: [
      'An open pile that cores (unplugged) has less end bearing than this result. The tool does not check plugging.',
      'For tension, use the shaft friction only. Layered soil, sand, cyclic loading, set-up, group effects and '
        + 'strain softening of long piles are outside this screen.',
      "Tool limits are 0.3 to 3 m diameter, 10 to 100 m length, Su of 10 to 200 kPa and sigma_v' of 10 to 500 kPa.",
    ],
    warnings,
  };
}

module.exports = {
  name: 'pile_axial_capacity_clay',
  title: 'Pile axial capacity in clay (API RP 2GEO alpha method)',
  description:
    'Screen the ultimate, unfactored axial capacity of a driven pile in one clay layer with the API RP 2GEO Section 8.1.3 alpha method. '
    + 'Returns shaft friction, end bearing and total capacity in kN, with alpha and the unit values. End bearing uses the gross tip area '
    + '(closed-ended or fully plugged pile). Layered soil, sand and unplugged piles are not covered. '
    + 'Supply outside diameter and embedded length in m, and undrained shear strength and effective overburden stress '
    + 'in kPa. Screening result only. '
    + 'Show the notice in the result word for word.',
  inputSchema,
  crossCheck: () => null,
  compute,
  portedFrom: ['digitalmodel.geotechnical.pile_capacity.alpha_method_capacity'],
  source: 'mcp-server/tools/pile-axial-capacity-clay.js',
  links: {},
  // Issue #374: no record shows the cited clause checked against an edition.
  editionBasis: require('./common').EDITION_NOT_ESTABLISHED,
  example: { outside_diameter_m: 1, embedded_length_m: 30, undrained_shear_strength_kpa: 60, effective_overburden_kpa: 150 },
  // Text for the generated tool lists (see mcp-server/catalog.js).
  catalog: {
    instructions: {
      text: 'API RP 2GEO axial pile capacity in one clay layer',
    },
    label: {
      text: 'pile capacity in clay',
      intro: 'estimate the axial capacity of a pile in clay',
    },
    page: {
      summary:
        'Ultimate, unfactored axial capacity in kN of a driven pile in one clay layer, with shaft '
        + 'friction, end bearing and alpha. End bearing uses the gross tip area, so the pile must be '
        + 'closed-ended or fully plugged. Layered soil and sand are not covered.',
      basis: 'API RP 2GEO Section 8.1.3 as implemented by digitalmodel',
      example:
        'What is the ultimate axial capacity of a 1 m diameter plugged pile embedded 30 m in clay with '
        + 'an undrained shear strength of 60 kPa and an effective overburden stress of 150 kPa? Split it '
        + 'into shaft friction and end bearing.',
    },
  },
};
