'use strict';

// Port of digitalmodel.subsea.mooring_analysis.catenary.CatenaryAnalyzer.solve_catenary.
const { SITE, RefusedInput } = require('./common');
const { exceeds, below } = require('../limits');

const GRAVITY = 9.81;
const MIN_WEIGHT_KN_PER_M = 1e-6;
// Studless chain weighs about 0.0199 d² kg/m in air (d in mm; digitalmodel
// data/marine_engineering/aqwa/chain.csv, mass after OrcaFlex help, chain properties),
// about 0.0173 d² in sea water, so 200 mm chain is about 692 kg/m submerged.
// A heavier input is more likely N/m typed as kg/m (issue #372): warn, do not refuse.
// The warning does not change the result.
const HEAVY_WEIGHT_KG_PER_M = 700;
const HEAVY_WEIGHT_WARNING = 'The submerged weight is above 700 kg/m, heavier than 200 mm studless chain. '
  + 'Check that it is in kg/m and not N/m. submerged_weight_kn_per_m gives the weight the calculation used.';
const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['H', 'height', 'length', 'weight'],
  properties: {
    H: { type: 'number', minimum: 0.001, maximum: 100000, description: 'Horizontal tension H at the touchdown point, in kilonewtons [kN], not N or tonnes. It is the same all along the line' },
    height: { type: 'number', minimum: 0.01, maximum: 12000, description: 'Vertical rise from the touchdown point on the seabed to the fairlead, in metres [m]. This is not the water depth if the fairlead is submerged or above water' },
    length: {
      type: 'number', minimum: 0.01, maximum: 50000,
      description: 'Total line length from anchor to fairlead, in metres [m], at least the suspended arc length',
    },
    weight: {
      type: 'number', minimum: MIN_WEIGHT_KN_PER_M * 1000 / GRAVITY, maximum: 10000,
      description: 'Submerged line weight per metre of line, in kilograms per metre [kg/m], not N/m, kN/m or the weight in air. Positive downward after buoyancy',
    },
  },
};

function crossCheck(args) {
  if (args.length <= args.height) return 'length must exceed height for a horizontal touchdown tangent';
  return null;
}

const unitChecks = [
  {
    field: 'H', unit: 'kN', low: 1, high: 20000,
    basis: 'the strongest mooring chains break at about 35,000 kN and work at less than 60 % of that',
    hint: 'A tension in N must be divided by 1000 and in tonnes-force multiplied by 9.81.',
  },
  {
    // The upper side has its own warning, above.
    field: 'weight', unit: 'kg/m', low: 0.5, high: HEAVY_WEIGHT_KG_PER_M,
    value: ({ weight }) => Math.min(weight, HEAVY_WEIGHT_KG_PER_M),
    basis: 'polyester rope of 100 mm is about 2 kg/m in water and 200 mm studless chain about 692 kg/m',
    hint: 'A weight in kN/m must be multiplied by 102 and in t/m by 1000.',
  },
];

function compute({ H, height: z, length, weight }) {
  const w = weight * GRAVITY / 1000;
  const a = H / w;
  const s = Math.sqrt(z * (z + 2 * a));
  const x = a * Math.acosh(1 + z / a);
  const vertical = w * s;
  const result = {
    horizontal_tension_kn: H,
    fairlead_tension_kn: Math.sqrt(H ** 2 + vertical ** 2),
    touchdown_tension_kn: H,
    arc_length_m: s,
    horizontal_distance_m: x,
    fairlead_angle_deg: Math.atan2(vertical, H) * 180 / Math.PI,
    catenary_parameter_m: a,
    grounded_length_m: Math.max(0, length - s),
    vertical_height_m: z,
    submerged_weight_kn_per_m: w,
  };
  if (!Object.values(result).every(Number.isFinite)) {
    throw new RefusedInput('Catenary geometry or tension falls outside the numeric range of this screen');
  }
  // Python assumes sufficient line and floors the grounded length at zero.
  if (below(length, s)) {
    throw new RefusedInput('length must be at least the suspended arc length for the given H, height and weight');
  }
  // Adding a tiny z/a to 1 can lose precision. Check the same reach using s = a sinh(x/a).
  const reachFromArc = a * Math.asinh(s / a);
  if (x > s || Math.abs(x - reachFromArc) > 1e-9 * reachFromArc) {
    throw new RefusedInput('height is too small relative to H and weight to resolve horizontal reach reliably');
  }
  return {
    result,
    method: 'Convert submerged weight from kg/m with g = 9.81 m/s2 to w in kN/m. '
      + 'For vertical rise z and a = H/w, suspended arc length s = sqrt(z(z + 2a)) and horizontal reach x = a acosh(1 + z/a). '
      + 'Fairlead tension is sqrt(H² + (ws)²). The angle above horizontal is atan2(ws, H) in degrees.',
    references: ['Physics LibreTexts §19.3, The Catenary (General Physics I: Classical Mechanics)'],
    citations: [{
      code_id: 'libretexts-92208', publisher: 'Physics LibreTexts', revision: null, section: '19.3',
      url: 'https://phys.libretexts.org/@go/page/92208',
      note: 'The lowest point of the catenary serves as the touchdown point.',
    }],
    assumptions: [
      'The line is uniform and inextensible, with a horizontal tangent at touchdown. Only submerged weight acts on the suspended span.',
      'Reach runs from touchdown to the fairlead. It excludes the grounded length on the seabed.',
    ],
    validity_range: [
      'A static touchdown catenary requires total line length at least equal to the suspended arc length. '
        + 'This screen excludes lines suspended between two elevated endpoints.',
      'Tool limits are 0.001 to 100000 kN horizontal tension, 0.01 to 12000 m rise and 0.01 to 50000 m total length. '
        + 'Submerged weight must be at least 1e-6 kN/m after conversion and at most 10000 kg/m.',
      'Reach from the rise and from the suspended arc must agree within 1e-9 relative tolerance.',
      'A submerged weight above 700 kg/m, heavier than 200 mm studless chain, returns a warning that it may be N/m typed as kg/m.',
    ],
    warnings: exceeds(weight, HEAVY_WEIGHT_KG_PER_M) ? [HEAVY_WEIGHT_WARNING] : [],
  };
}

module.exports = {
  name: 'mooring_catenary',
  title: 'Mooring line catenary (LibreTexts §19.3)',
  description:
    'Screen an inextensible mooring line with horizontal touchdown using LibreTexts §19.3. '
    + 'Returns horizontal reach in m, fairlead tension in kN, angle above horizontal in degrees, suspended and grounded lengths '
    + 'and the submerged weight in kN/m used. '
    + 'Warns when the weight is above 700 kg/m, a likely weight in N/m typed as kg/m. '
    + 'Refuses lines shorter than the suspended arc. '
    + 'Supply horizontal tension at touchdown in kN, fairlead height above touchdown and line length in m, and '
    + 'submerged line weight in kg/m. Screening result only. '
    + 'Show the notice in the result word for word.',
  inputSchema,
  crossCheck,
  compute,
  unitChecks,
  portedFrom: ['digitalmodel.subsea.mooring_analysis.catenary.CatenaryAnalyzer.solve_catenary'],
  source: 'mcp-server/tools/mooring-catenary.js',
  links: { related_demo: `${SITE}/demos/mooring.html` },
  example: { H: 500, height: 100, length: 500, weight: 100 },
  // Text for the generated tool lists (see mcp-server/catalog.js).
  catalog: {
    order: 8,
    instructions: {
      rank: 1000,
      text: 'mooring catenary reach, tension and angle',
    },
    label: {
      rank: 14,
      text: 'mooring',
      intro: 'analyse a mooring line',
    },
    page: {
      rank: 12,
      summary:
        'Horizontal reach from touchdown to the fairlead, fairlead tension and angle above horizontal '
        + 'for a uniform, inextensible mooring line. The tool checks that the line is long enough for '
        + 'the suspended arc and reports how much rests on the seabed.',
      basis:
        '<a href="https://phys.libretexts.org/@go/page/92208">Physics LibreTexts §19.3, The '
        + 'Catenary</a>',
      example:
        'A 500 m mooring line weighs 100 kg/m in water. The fairlead is 100 m above touchdown and the '
        + 'horizontal tension is 500 kN. What are the horizontal reach, fairlead tension and angle above '
        + 'horizontal? How much line rests on the seabed?',
    },
  },
};
