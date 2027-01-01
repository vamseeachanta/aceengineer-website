'use strict';

// Port of digitalmodel.current_loads.loads.drag_per_metre and reynolds_number,
// and digitalmodel.current_loads.codes.dnv_cd_steady.
// One difference from the port: at zero current with roughness_ratio, digitalmodel returns its
// roughness Cd (0.65 to 1.05); this tool returns Cd null, because DNV-RP-C205 6.7.1.5 applies only
// above Re 1,000,000 and Re is 0. The drag (0 N/m) and Re (0) agree.
const { RefusedInput } = require('./common');
const { validate } = require('../validate');
const { atMost } = require('../limits');

const SEAWATER_DENSITY = 1025; // kg/m3, digitalmodel default
const SEAWATER_VISCOSITY = 1.19e-6; // m2/s, about 15 degC, digitalmodel default
const POST_CRITICAL_REYNOLDS = 1e6; // DNV-RP-C205 6.7.1.5

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['current_speed_m_s', 'diameter_m'],
  properties: {
    current_speed_m_s: { type: 'number', minimum: 0, maximum: 10, description: 'Normal [m/s]' },
    diameter_m: { type: 'number', minimum: 0.001, maximum: 50, description: 'Include growth [m]' },
    drag_coefficient: { type: 'number', exclusiveMinimum: 0, maximum: 10, description: '[dimensionless]' },
    roughness_ratio: { type: 'number', minimum: 0, maximum: 0.1, description: 'k/D [dimensionless]' },
    water_density_kg_m3: { type: 'number', minimum: 900, maximum: 1100, description: 'Default 1025 [kg/m3]' },
    kinematic_viscosity_m2_s: { type: 'number', minimum: 5e-7, maximum: 5e-6, description: 'Default 1.19e-6 [m2/s]' },
  },
};

function crossCheck(args) {
  if ((args.drag_coefficient === undefined) === (args.roughness_ratio === undefined)) {
    return 'give exactly one of drag_coefficient and roughness_ratio';
  }
  return null;
}

/** DNV-RP-C205 steady-flow drag coefficient for roughness ratio k/D. */
function steadyCd(roughness) {
  if (roughness < 1e-4) return 0.65;
  if (roughness > 1e-2) return 1.05;
  return (29 + 4 * Math.log10(roughness)) / 20;
}

const unitChecks = [
  {
    field: 'current_speed_m_s', unit: 'm/s', low: 0.01, high: 4,
    basis: 'the Gulf Stream reaches about 2.5 m/s and few tidal streams exceed 4 m/s',
    hint: 'A speed in cm/s must be divided by 100 and in knots multiplied by 0.514.',
  },
];

// Accepted domain: a JSON object that passes validate(inputSchema) and crossCheck, the checks the server
// runs first; they are repeated here so a direct call refuses booleans, text, null, NaN, arrays, objects,
// out-of-range numbers and unknown fields the same way.
function compute(args) {
  const problem = validate(inputSchema, args) || crossCheck(args);
  if (problem) throw new RefusedInput(problem);
  const { current_speed_m_s: speed, diameter_m: diameter } = args;
  const density = args.water_density_kg_m3 === undefined ? SEAWATER_DENSITY : args.water_density_kg_m3;
  const viscosity = args.kinematic_viscosity_m2_s === undefined ? SEAWATER_VISCOSITY : args.kinematic_viscosity_m2_s;
  const supplied = args.drag_coefficient !== undefined;
  // DNV-RP-C205 6.7.1.5 gives Cd from roughness only for Re > 1,000,000. Positive flow at or
  // below that is refused; zero current has zero drag and no coefficient from the relation.
  const still = !supplied && speed === 0;
  const cd = supplied ? args.drag_coefficient : (still ? null : steadyCd(args.roughness_ratio));
  const drag = still ? 0 : 0.5 * density * cd * diameter * speed * speed;
  const reynolds = speed * diameter / viscosity;
  if (![drag, reynolds].every(Number.isFinite) || (speed > 0 && drag === 0)) {
    throw new RefusedInput('The drag force falls outside the numeric range of this screen');
  }
  if (!supplied && speed > 0 && atMost(reynolds, POST_CRITICAL_REYNOLDS)) {
    throw new RefusedInput('At Reynolds numbers at or below 1,000,000, supply drag_coefficient instead of roughness_ratio.');
  }
  const warnings = still
    ? ['At zero current the drag is zero. The DNV-RP-C205 roughness relation applies only above Reynolds number '
      + '1,000,000, so no drag coefficient is reported.']
    : [];
  return {
    result: {
      drag_n_per_m: drag,
      drag_coefficient: cd,
      drag_coefficient_source: supplied ? 'supplied' : (still ? 'not_applicable_zero_current' : 'dnv_rp_c205_roughness'),
      reynolds_number: reynolds,
      water_density_kg_m3: density,
    },
    method: 'f = 0.5 ρ Cd D V². Re = V D / ν. With a roughness ratio Δ = k/D, Cd = 0.65 for Δ < 10⁻⁴, '
      + '(29 + 4 log10 Δ) / 20 for 10⁻⁴ <= Δ <= 10⁻² and 1.05 for Δ > 10⁻².',
    references: [
      'DNV-RP-C205 (October 2010) Section 6.7.1.5 (steady drag coefficient against roughness)',
      'Morison drag term for steady flow (as implemented by digitalmodel drag_per_metre)',
    ],
    citations: [{
      code_id: 'dnv-rp-c205', publisher: 'DNV', revision: '2010-10', section: '6.7.1.5',
      wiki_path: 'wikis/marine-engineering/wiki/papers/dnv-rp-c205-2010-environmental-conditions-and-environmental-loads.md',
      source_sibling: 'generic',
      note: 'Applies to the drag coefficient only when roughness_ratio is given. Later editions were not checked.',
    }],
    assumptions: [
      'Steady uniform current normal to a long circular member, fully submerged.',
      'The diameter includes marine growth. The tool adds none.',
      'No waves, shielding, blockage or vortex-induced vibration. Vibration raises the mean drag.',
    ],
    validity_range: [
      'The roughness relation applies for Reynolds numbers above 1,000,000. A supplied Cd is used as given and is not checked against the flow.',
      'The result is a force per metre at one depth. Integrate over the current profile for a total load.',
      'Tool limits are 0 to 10 m/s, 0.001 to 50 m diameter, Cd up to 10 and a roughness ratio of 0 to 0.1.',
    ],
    warnings,
  };
}

module.exports = {
  name: 'current_drag',
  title: 'Steady current drag on a cylinder (DNV-RP-C205)',
  description: 'Steady cylinder drag (N/m). Either Cd or k/D (DNV-RP-C205, Re > 1e6). No waves, shielding or VIV.',
  inputSchema,
  crossCheck,
  compute,
  unitChecks,
  portedFrom: [
    'digitalmodel.current_loads.loads.drag_per_metre',
    'digitalmodel.current_loads.loads.reynolds_number',
    'digitalmodel.current_loads.codes.dnv_cd_steady',
  ],
  source: 'mcp-server/tools/current-drag.js',
  links: {},
  // Issue #374 record: review_basis in the mcp-golden fixture current_drag.json.
  // Clause 6.7.1.5 was read in the October 2010 edition.
  editionBasis: args => args.drag_coefficient === undefined
    ? require('./common').followsEdition('DNV-RP-C205', '2010-10')
    : 'Caller-supplied Cd. The DNV-RP-C205 coefficient clause was not applied.',
  example: { current_speed_m_s: 1.5, diameter_m: 1.2, roughness_ratio: 0.001 },
  evidence: {
    checked_against: {
      check_kind: 'hand calculation only',
      comparator: 'Hand checks in the review basis of the golden case: 0.5 x 1025 x 1.05 x 0.5 x 2^2 = 1076.25 N/m, and Cd at '
        + 'k/D = 0.001 is (29 - 12) / 20 = 0.85 by DNV-RP-C205 (October 2010) 6.7.1.5. No published worked example is pinned.',
    },
    known_limits: [
      'Steady current normal to the member: vortex-induced vibration raises the mean drag above this result.',
      'No waves, shielding or blockage.',
      'The roughness relation holds above Re = 1,000,000; a supplied Cd is used as given and is not checked against the flow.',
    ],
  },
  // Text for the generated tool lists (see mcp-server/catalog.js).
  catalog: {
    order: 16,
    label: {
      rank: 16,
      text: 'current drag',
      intro: 'calculate steady current drag',
    },
    page: {
      rank: 16,
      summary:
        'Steady current drag in N/m on a circular member. Supply a drag coefficient or a surface '
        + 'roughness ratio, and the result states which coefficient was used and the Reynolds number. '
        + 'Waves, shielding and vortex-induced vibration are not covered.',
      basis: 'Morison drag term, with Cd from DNV-RP-C205 (2010) 6.7.1.5 when roughness is given',
      example:
        'A steady current of 1.5 m/s flows across a 1.2 m diameter member with a surface roughness '
        + 'ratio k/D of 0.001. What is the drag per metre, and which drag coefficient was used?',
    },
  },
};
