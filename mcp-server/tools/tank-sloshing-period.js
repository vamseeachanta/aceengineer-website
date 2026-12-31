'use strict';

// Port of digitalmodel.hydrodynamics.sloshing.api650_convective_period.
const { RefusedInput } = require('./common');

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['tank_diameter_m', 'liquid_height_m'],
  properties: {
    tank_diameter_m: { type: 'number', minimum: 1, maximum: 200, description: '[m]' },
    liquid_height_m: { type: 'number', minimum: 0.1, maximum: 100, description: '[m]' },
  },
};

const unitChecks = [
  {
    field: 'tank_diameter_m', unit: 'm', low: 3, high: 120,
    basis: 'the largest storage tanks are about 110 m across',
    hint: 'A diameter in feet must be multiplied by 0.3048.',
  },
  {
    field: 'liquid_height_m', unit: 'm', low: 0.3, high: 35,
    basis: 'storage tank shells are seldom higher than 25 m',
    hint: 'A height in feet must be multiplied by 0.3048.',
  },
];

function compute(args) {
  const { tank_diameter_m: diameter, liquid_height_m: height } = args;
  const ks = 0.578 / Math.sqrt(Math.tanh(3.68 * height / diameter));
  const period = 1.8 * ks * Math.sqrt(diameter);
  if (!Number.isFinite(period) || period <= 0) {
    throw new RefusedInput('The sloshing period falls outside the numeric range of this screen');
  }
  return {
    result: {
      convective_period_s: period,
      sloshing_period_coefficient_ks: ks,
      liquid_height_to_diameter: height / diameter,
    },
    method: 'Tc = 1.8 Ks sqrt(D) with Ks = 0.578 / sqrt(tanh(3.68 H / D)), D and H in metres and Tc in seconds.',
    references: ['API STD 650 (11th edition, 2007) Annex E, E.4.5.2, Equations (E.4.5.2-a) and (E.4.5.2-c) (convective period)'],
    citations: [{
      code_id: 'api-650', publisher: 'API', revision: '2007', section: 'E.4.5.2, equations (E.4.5.2-a) and (E.4.5.2-c)',
      wiki_path: 'wikis/asset-management/wiki/standards/api-650.md', source_sibling: 'generic',
      note: 'Clause checked against the 11th edition, where the annex is called Appendix E. Later editions were not checked.',
    }],
    assumptions: [
      'Vertical cylindrical tank with a flat bottom, supported on the ground.',
      'First sloshing mode with a free liquid surface and no internal structure or floating roof effect.',
    ],
    validity_range: [
      'The result is the period only. Sloshing wave height, freeboard, seismic forces and the impulsive period are not calculated.',
      'The rounded factor 1.8 gives periods about 0.6 % shorter than the US customary form of the same equation.',
      'Rectangular, horizontal and spherical tanks and tanks on moving vessels are outside this equation.',
      'Tool limits are 1 to 200 m diameter and 0.1 to 100 m liquid height.',
    ],
    warnings: [],
  };
}

module.exports = {
  name: 'tank_sloshing_period',
  title: 'Tank sloshing period (API 650 Annex E)',
  description: 'API 650 Annex E.4.5.2 first sloshing period (s), vertical ground-supported cylinder. No wave height, freeboard or seismic loads.',
  inputSchema,
  crossCheck: () => null,
  compute,
  unitChecks,
  portedFrom: ['digitalmodel.hydrodynamics.sloshing.api650_convective_period'],
  source: 'mcp-server/tools/tank-sloshing-period.js',
  links: {},
  // Issue #374 record: review_basis in the mcp-golden fixture tank_sloshing_period.json.
  // Clause E.4.5.2 was read in the 11th edition.
  editionBasis: require('./common').followsEdition('API STD 650', '11th edition, 2007'),
  example: { tank_diameter_m: 40, liquid_height_m: 20 },
  evidence: {
    checked_against: {
      check_kind: 'published example',
      comparator: 'API STD 650 (11th edition, 2007) Annex EC example tank, D = 100 ft and H = 40 ft: '
        + 'the printed period is 6.08 s and this equation gives 6.05 s in SI units (review basis of the golden case). '
        + 'The other golden cases are digitalmodel api650_convective_period values.',
    },
    known_limits: [
      'The rounded factor 1.8 gives periods about 0.6 % shorter than the US customary form of the same equation.',
      'First convective mode of a flat-bottomed, ground-supported vertical cylinder only; internal structure and a floating roof are not represented.',
      'Period only: sloshing wave height, freeboard, seismic forces and the impulsive period are not calculated.',
    ],
  },
  // Text for the generated tool lists (see mcp-server/catalog.js).
  catalog: {
    order: 17,
    label: {
      rank: 17,
      text: 'tank sloshing period',
      intro: 'find a tank sloshing period',
    },
    page: {
      rank: 17,
      summary:
        'First-mode sloshing period in seconds of liquid in a vertical cylindrical tank on the ground, '
        + 'with the coefficient Ks. Wave height, freeboard and seismic forces are not calculated.',
      basis: 'API 650 (2007) Annex E, E.4.5.2',
      example:
        'A vertical cylindrical storage tank is 40 m in diameter and holds liquid to a height of 20 m. '
        + 'What is its sloshing period by API 650 Annex E?',
    },
  },
};
