'use strict';

// Port of digitalmodel.geotechnical.pile_capacity.alpha_method_capacity, with the tip
// resistance of digitalmodel.geotechnical.piles.tip_resistance. As there, an open-ended pile is
// not taken as plugged by default: the caller gives the wall thickness or states the tip condition.
// The input limits are the ranges in digitalmodel.geotechnical.piles.validate_pile_inputs.
const { RefusedInput } = require('./common');
const { exceeds } = require('../limits');

const DEFAULT_NC = 9;
const TIP_CONDITIONS = ['closed', 'plugged', 'open_lower_bound'];
const TIP_ASSUMPTIONS = {
  closed: 'Closed-ended pile, as stated by the caller. End bearing acts on the full gross tip area.',
  plugged: 'Open-ended pile that plugs, as stated by the caller. The tool did not check it. End bearing acts on the full gross tip area.',
  open_lower_bound: 'Open-ended pile with the wall not given. The tip resistance is the lesser of end bearing on the gross tip area '
    + 'and the outer shaft friction. No wall thickness gives less.',
  wall: 'Open-ended pile. The tip resistance is the lesser of end bearing on the gross tip area (plugged) and end bearing on the '
    + 'wall annulus plus internal shaft friction (unplugged). The internal unit friction equals the outer one.',
};

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['outside_diameter_m', 'embedded_length_m', 'undrained_shear_strength_kpa', 'effective_overburden_kpa'],
  properties: {
    outside_diameter_m: { type: 'number', minimum: 0.3, maximum: 3, description: 'Pile outside diameter D [m]' },
    embedded_length_m: { type: 'number', minimum: 10, maximum: 100, description: 'Embedded length L [m]' },
    undrained_shear_strength_kpa: { type: 'number', minimum: 10, maximum: 200, description: 'Undrained shear strength Su of the clay layer [kPa], one value for shaft and tip' },
    effective_overburden_kpa: { type: 'number', minimum: 10, maximum: 500, description: "Effective vertical overburden stress sigma_v' representative of the shaft [kPa], for example at mid-depth" },
    bearing_capacity_factor: { type: 'number', minimum: 5, maximum: 12, description: 'End bearing factor Nc [dimensionless]. Default 9' },
    wall_thickness_m: {
      type: 'number', minimum: 0.001, maximum: 0.25,
      description: 'Wall thickness at the tip of an open-ended pile [m], less than half the diameter. The tool then compares the '
        + 'plugged and unplugged tip. Give either this or tip_condition, not both',
    },
    tip_condition: {
      enum: TIP_CONDITIONS,
      description: 'Use instead of wall_thickness_m. closed: closed-ended pile. plugged: open-ended pile shown to plug. '
        + 'open_lower_bound: open-ended pile with unknown wall, gives the lowest tip resistance for any wall. No default',
    },
  },
};

function crossCheck(args) {
  if (('wall_thickness_m' in args) === ('tip_condition' in args)) {
    return 'give either wall_thickness_m for an open-ended pile, or tip_condition (closed, plugged or open_lower_bound). '
      + 'An open-ended pile is not taken as plugged by default (API RP 2GEO Section 8.1.2)';
  }
  if (2 * args.wall_thickness_m >= args.outside_diameter_m) return 'wall_thickness_m must be less than half of outside_diameter_m';
  return null;
}

// Tip resistance in kN and its basis, in the words of digitalmodel piles.tip_resistance.
function tipResistance(args, plugged, shaft) {
  if (args.tip_condition === 'open_lower_bound') {
    return [Math.min(plugged, shaft), 'open-ended, wall not given: lower bound for any wall'];
  }
  if (args.tip_condition !== undefined) return [plugged, `${args.tip_condition} (stated by the caller)`];
  const innerRatio = 1 - 2 * args.wall_thickness_m / args.outside_diameter_m;
  const unplugged = plugged * (1 - innerRatio ** 2) + shaft * innerRatio;
  return unplugged < plugged ? [unplugged, 'unplugged'] : [plugged, 'plugged'];
}

function compute(args) {
  // The server runs crossCheck first. Repeated here so that no direct call gets a default tip.
  const problem = crossCheck(args);
  if (problem) throw new RefusedInput(problem);
  const { outside_diameter_m: d, embedded_length_m: length, undrained_shear_strength_kpa: su } = args;
  const nc = args.bearing_capacity_factor === undefined ? DEFAULT_NC : args.bearing_capacity_factor;
  const psi = su / args.effective_overburden_kpa;
  const uncapped = 0.5 * psi ** (psi <= 1 ? -0.5 : -0.25);
  const alpha = Math.min(uncapped, 1);
  const friction = alpha * su;
  const shaft = friction * (Math.PI * d) * length;
  const [tip, tipBasis] = tipResistance(args, nc * su * (Math.PI * (d / 2) ** 2), shaft);
  const numbers = {
    total_capacity_kn: shaft + tip,
    shaft_friction_kn: shaft,
    end_bearing_kn: tip,
    alpha,
    unit_shaft_friction_kpa: friction,
    strength_ratio: psi,
    unit_end_bearing_kpa: nc * su,
  };
  if (!Object.values(numbers).every(v => Number.isFinite(v) && v > 0)) {
    throw new RefusedInput('Pile capacity falls outside the numeric range of this screen');
  }
  const result = { ...numbers, tip_condition: tipBasis };
  const warnings = [];
  if (exceeds(uncapped, 1)) {
    warnings.push("alpha is capped at 1.0 because Su/sigma_v' is below 0.25. Check whether the clay is still consolidating.");
  }
  if (exceeds(psi, 3)) {
    warnings.push("Su/sigma_v' is above 3. Check alpha against pile load tests in similar strongly overconsolidated clay.");
  }
  return {
    result,
    method: "Q = α Su π D L + Qp with ψ = Su/σv'. α = 0.5 ψ^-0.5 for ψ <= 1 and 0.5 ψ^-0.25 for ψ > 1, "
      + 'capped at 1.0. Closed or plugged tip: Qp = Nc Su π D²/4. Open-ended pile with wall t: Qp is the lesser of that value and '
      + 'Nc Su π D²/4 (1 - r²) + r α Su π D L, with r = 1 - 2t/D.',
    references: [
      'API RP 2GEO Section 8.1.2 (plugged and unplugged tip of an open-ended pile, as implemented by digitalmodel tip_resistance)',
      'API RP 2GEO Section 8.1.3 (alpha method for piles in clay, as implemented by digitalmodel alpha_method_capacity)',
    ],
    citations: ['8.1.3', '8.1.2'].map(section => ({
      code_id: 'api-rp-2geo', publisher: 'API', revision: null, section,
      note: 'Section number as cited by digitalmodel, from a page proof of the 1st edition (January 2011). The published edition was not checked.',
    })),
    assumptions: [
      'One uniform clay layer along the whole shaft and below the tip.',
      TIP_ASSUMPTIONS[args.tip_condition || 'wall'],
      'The capacity is ultimate and unfactored. The pile weight is not deducted.',
    ],
    validity_range: [
      'The plugged and unplugged comparison is for static axial compression. Plugging during driving is not covered.',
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
    + 'Returns shaft friction, end bearing and total capacity in kN, with alpha and the unit values. Layered soil and sand are not covered. '
    + 'For an open-ended pile give wall_thickness_m: the tool uses the lesser of the plugged and unplugged tip resistance. '
    + 'Otherwise give tip_condition: closed, plugged, or open_lower_bound when the wall is unknown. Ask the user which applies. '
    + 'Supply outside diameter and embedded length in m, and undrained shear strength and effective overburden stress '
    + 'in kPa. Screening result only. '
    + 'Show the notice in the result word for word.',
  inputSchema,
  crossCheck,
  compute,
  portedFrom: ['digitalmodel.geotechnical.pile_capacity.alpha_method_capacity', 'digitalmodel.geotechnical.piles.tip_resistance'],
  source: 'mcp-server/tools/pile-axial-capacity-clay.js',
  links: {},
  // Issue #374: no record shows the cited clause checked against an edition.
  editionBasis: require('./common').EDITION_NOT_ESTABLISHED,
  example: { outside_diameter_m: 1, embedded_length_m: 30, undrained_shear_strength_kpa: 60, effective_overburden_kpa: 150, wall_thickness_m: 0.025 },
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
        + 'friction, end bearing and alpha. An open-ended pile needs its wall '
        + 'thickness, and the lesser of the plugged and unplugged tip resistance is used. Otherwise state '
        + 'the tip condition. Layered soil and sand are not covered.',
      basis: 'API RP 2GEO Sections 8.1.2 and 8.1.3 as implemented by digitalmodel',
      example:
        'What is the ultimate axial capacity of a 1 m diameter open-ended pile with a 0.025 m wall, embedded 30 m in clay with '
        + 'an undrained shear strength of 60 kPa and an effective overburden stress of 150 kPa? Split it '
        + 'into shaft friction and end bearing.',
    },
  },
};
