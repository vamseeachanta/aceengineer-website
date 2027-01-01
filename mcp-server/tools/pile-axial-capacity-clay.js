'use strict';

// Port of digitalmodel.geotechnical.pile_capacity.alpha_method_capacity_multilayer, with the tip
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
    outside_diameter_m: { type: 'number', minimum: 0.3, maximum: 3, description: '[m]' },
    embedded_length_m: { type: 'number', minimum: 10, maximum: 100, description: '[m]' },
    undrained_shear_strength_kpa: { type: 'number', minimum: 10, maximum: 200, description: '[kPa]' },
    effective_overburden_kpa: { type: 'number', minimum: 10, maximum: 500, description: 'Shaft average [kPa]' },
    bearing_capacity_factor: { type: 'number', minimum: 5, maximum: 12, description: 'Default 9 [dimensionless]' },
    wall_thickness_m: {
      type: 'number', minimum: 0.001, maximum: 0.25,
      description: 'Open only, t < D/2 [m]',
    },
    tip_condition: {
      enum: TIP_CONDITIONS,
      description: 'No default. Lower bound for unknown wall',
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

// With linear effective stress, x = sigma_v' / Su grows from zero to xTip.
// Average the local adhesion by integrating 0.5 x^0.25 to 1, 0.5 sqrt(x)
// from 1 to 4, then 1 over the capped part of the shaft.
function averageAlpha(xTip) {
  if (xTip <= 1) return 0.4 * xTip ** 0.25;
  return (0.4 + (Math.min(xTip, 4) ** 1.5 - 1) / 3 + Math.max(0, xTip - 4)) / xTip;
}

function compute(args) {
  // The server runs crossCheck first. Repeated here so that no direct call gets a default tip.
  const problem = crossCheck(args);
  if (problem) throw new RefusedInput(problem);
  const { outside_diameter_m: d, embedded_length_m: length, undrained_shear_strength_kpa: su } = args;
  const nc = args.bearing_capacity_factor === undefined ? DEFAULT_NC : args.bearing_capacity_factor;
  const psi = su / args.effective_overburden_kpa;
  const xTip = 2 / psi;
  const alpha = averageAlpha(xTip);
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
  if (exceeds(xTip, 4)) {
    warnings.push("Local alpha is capped at 1.0 where Su/sigma_v' falls below 0.25. Check whether the clay is still consolidating.");
  }
  if (exceeds(psi, 3)) {
    warnings.push("Su divided by shaft-average effective stress is above 3. Check alpha against pile load tests in similar strongly overconsolidated clay.");
  }
  return {
    result,
    method: "Q = α Su π D L + Qp. For local ψ = Su/σv'(z), average 0.5 ψ^-0.5 for ψ <= 1 and 0.5 ψ^-0.25 for ψ > 1 "
      + 'over depth after capping each value at 1.0. The reported α and unit shaft friction are depth averages. '
      + 'The strength ratio uses shaft-average stress. Closed or plugged tip: Qp = Nc Su π D²/4. Open-ended pile with wall t: Qp is the lesser of that value and '
      + 'Nc Su π D²/4 (1 - r²) + r α Su π D L, with r = 1 - 2t/D.',
    references: [
      'API RP 2GEO Section 8.1.2 (plugged and unplugged tip of an open-ended pile, as implemented by digitalmodel tip_resistance)',
      'API RP 2GEO Section 8.1.3 (local alpha method for clay, integrated over depth as in digitalmodel alpha_method_capacity_multilayer)',
    ],
    citations: ['8.1.3', '8.1.2'].map(section => ({
      code_id: 'api-rp-2geo', publisher: 'API', revision: null, section,
      note: 'Section number as cited by digitalmodel, from a page proof of the 1st edition (January 2011). The published edition was not checked.',
    })),
    assumptions: [
      'One uniform clay layer along the whole shaft and below the tip.',
      'Zero surface surcharge. Effective stress increases linearly from zero to twice the shaft average at the tip.',
      TIP_ASSUMPTIONS[args.tip_condition || 'wall'],
      ...(args.tip_condition === undefined ? [`tip_condition in the result names the smaller tip resistance, which is used: ${tipBasis}. `
        + 'It is the outcome of the comparison, not an assumption that the pile plugs.'] : []),
      'The capacity is ultimate and unfactored. The pile weight is not deducted.',
    ],
    validity_range: [
      'The plugged and unplugged comparison is for static axial compression. Plugging during driving is not covered.',
      'For tension, use the shaft friction only. Layered soil, sand, cyclic loading, set-up, group effects and '
        + 'strain softening of long piles are outside this screen.',
      "Tool limits are 0.3 to 3 m diameter, 10 to 100 m length, Su of 10 to 200 kPa and shaft-average sigma_v' of 10 to 500 kPa.",
    ],
    warnings,
  };
}

module.exports = {
  name: 'pile_axial_capacity_clay',
  title: 'Pile axial capacity in clay (API RP 2GEO alpha method)',
  description: 'API RP 2GEO §8.1.3 alpha. Driven pile capacity (kN), unfactored. One clay layer. Ask for tip or tip wall. Open pile uses lower tip resistance.',
  inputSchema,
  crossCheck,
  compute,
  portedFrom: ['digitalmodel.geotechnical.pile_capacity.alpha_method_capacity_multilayer', 'digitalmodel.geotechnical.piles.tip_resistance'],
  source: 'mcp-server/tools/pile-axial-capacity-clay.js',
  links: {},
  // Issue #374: no record shows the cited clause checked against an edition.
  editionBasis: require('./common').EDITION_NOT_ESTABLISHED,
  example: { outside_diameter_m: 1, embedded_length_m: 30, undrained_shear_strength_kpa: 60, effective_overburden_kpa: 150, wall_thickness_m: 0.025 },
  evidence: {
    checked_against: {
      check_kind: 'independent code',
      comparator: 'digitalmodel geotechnical.pile_capacity.alpha_method_capacity_multilayer and piles.tip_resistance. '
        + 'In the example, effective stress rises from zero to twice the shaft average. At the tip, x = 2 x 150 / 60 = 5. '
        + 'Integrating local adhesion gives mean alpha = (2/5 + 7/3 + 1) / 5 = 56/75 (0.746667). '
        + 'Shaft friction is (56/75) x 60 x pi x 1 x 30 = 4222.301 kN. The plugged tip gives 9 x 60 x pi / 4 = 424.115 kN. '
        + 'With diameter ratio 1 - 2 x 0.025 / 1 = 0.95, the unplugged tip gives 135 pi x (1 - 0.95^2) + 1344 pi x 0.95 '
        + '= 4052.537 kN. The plugged tip governs and the total is 4646.416 kN.',
    },
    known_limits: [
      'No comparison with a pile load test or a published worked example is made: the check is of the equations, not of the method.',
      'The API RP 2GEO section numbers 8.1.2 and 8.1.3 are cited from a page proof of the 1st edition (January 2011); the published edition is not checked.',
      'One uniform clay layer along the shaft and below the tip; layered soil, cyclic loading, set-up, group effects and strain softening of long piles are not covered.',
      'Static compression only for the plugged and unplugged comparison; for tension use the shaft friction alone. The capacity is ultimate and unfactored.',
    ],
  },
  // Text for the generated tool lists (see mcp-server/catalog.js).
  catalog: {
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
        + 'an undrained shear strength of 60 kPa, shaft-average effective stress of 150 kPa and zero surface surcharge? Split it '
        + 'into shaft friction and end bearing.',
    },
  },
};
