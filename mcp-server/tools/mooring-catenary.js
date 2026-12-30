'use strict';

// Port of digitalmodel.subsea.mooring_analysis.catenary.CatenaryAnalyzer.solve_catenary.
const { SITE, RefusedInput, digitalmodelExample } = require('./common');
const { exceeds, below, atLeast } = require('../limits');
const { readAs, short, resultFor } = require('../unit-check');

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
  required: ['horizontal_tension_kn', 'height_m', 'length_m', 'submerged_weight_kg_per_m'],
  properties: {
    horizontal_tension_kn: { type: 'number', minimum: 0.001, maximum: 100000, title: 'Touchdown [kN]', description: 'Touchdown, kilonewtons [kN]' },
    height_m: { type: 'number', minimum: 0.01, maximum: 12000, title: 'Rise to fairlead [m]', description: 'Rise to fairlead, metres [m]' },
    length_m: {
      type: 'number', minimum: 0.01, maximum: 50000,
      title: 'Anchor to fairlead ≥ arc [m]',
      description: 'Anchor to fairlead ≥ arc, metres [m]',
    },
    submerged_weight_kg_per_m: {
      type: 'number', minimum: MIN_WEIGHT_KN_PER_M * 1000 / GRAVITY, maximum: 10000,
      title: 'Buoyancy deducted [kg/m]',
      description: 'Buoyancy deducted, kilograms per metre [kg/m]',
    },
  },
};

// The input names before issue #413. Calls that use them are answered under the names above (server.js).
const aliases = { H: 'horizontal_tension_kn', height: 'height_m', length: 'length_m', weight: 'submerged_weight_kg_per_m' };

function crossCheck(args) {
  if (args.length_m <= args.height_m) return 'length_m must exceed height_m for a horizontal touchdown tangent';
  return null;
}

// Breaking load in kN of the weakest offshore chain, grade ORQ: 0.0211 d² (44 - 0.08 d), d in mm (API Spec 2F), with d from the
// submerged weight of studless chain above. Wire and fibre rope break at a higher load for the same weight, so for them the
// limit below is low and the check stays silent rather than warn falsely.
function chainBreakingLoad(weight) {
  const d = Math.sqrt(weight / 0.0173);
  return 0.0211 * d ** 2 * (44 - 0.08 * d);
}
// Mooring lines ordinarily work at about 5 to 20 % of their breaking load in mild weather and at more in a storm. The same
// tension in tonnes-force reads as 0.5 to 2 %. A slack leeward line can be that light, so the warning asks.
const MIN_TENSION_TO_BREAK = 0.02;
const KN_PER_TONNE = 9.81;
const M_PER_FT = 0.3048;
const KG_M_PER_LB_FT = 0.4536 / M_PER_FT;
const fairlead = args => resultFor(compute, args, r => `${short(r.fairlead_tension_kn)} kN at ${short(r.fairlead_angle_deg)} degrees`);

const unitChecks = [
  {
    field: 'horizontal_tension_kn', unit: 'kN', low: 1, high: 20000,
    basis: 'the strongest mooring chains break at about 35,000 kN and work at less than 60 % of that',
    hint: 'A tension in N must be divided by 1000 and in tonnes-force multiplied by 9.81.',
  },
  {
    // The upper side has its own warning, above.
    field: 'submerged_weight_kg_per_m', unit: 'kg/m', low: 0.5, high: HEAVY_WEIGHT_KG_PER_M,
    value: ({ submerged_weight_kg_per_m: weight }) => Math.min(weight, HEAVY_WEIGHT_KG_PER_M),
    basis: 'polyester rope of 100 mm is about 2 kg/m in water and 200 mm studless chain about 692 kg/m',
    hint: 'A weight in kN/m must be multiplied by 102 and in t/m by 1000.',
  },
  {
    field: 'height_m', unit: 'm', low: 1, high: 3000,
    basis: 'the deepest moored floating platforms stand in about 2,900 m of water',
    hint: 'A height in feet must be multiplied by 0.3048 and in km by 1000.',
    rule: true,
  },
  {
    field: 'length_m', unit: 'm', low: 5, high: 10000,
    basis: 'a line in the deepest water is a few times the depth, with part of it on the seabed',
    hint: 'A length in feet must be multiplied by 0.3048 and in km by 1000.',
    rule: true,
  },
  {
    ordinary: `horizontal_tension_kn at least ${MIN_TENSION_TO_BREAK * 100} % of the breaking load of studless chain of the same weight`,
    relation: args => {
      const { horizontal_tension_kn: tension, submerged_weight_kg_per_m: weight } = args;
      if (exceeds(weight, HEAVY_WEIGHT_KG_PER_M)) return null; // that weight has its own warning
      const breaking = chainBreakingLoad(weight);
      if (atLeast(tension, MIN_TENSION_TO_BREAK * breaking)) return null;
      const inTonnes = tension * KN_PER_TONNE;
      return `Check the unit of horizontal_tension_kn. It is read in kN, and the value, ${readAs(tension, 'kN')}, is ${short(tension / breaking * 100)} % of the breaking load of `
        + `studless chain of this weight, about ${Number(breaking.toPrecision(2))} kN, below the ordinary range of ${MIN_TENSION_TO_BREAK * 100} % or more (mooring lines ordinarily work at 5 to 20 %). `
        + `Is it in tonnes-force? Then enter ${short(inTonnes)}: the fairlead tension is ${fairlead({ ...args, horizontal_tension_kn: inTonnes })} instead of ${fairlead(args)}. `
        + 'A slack line can be this light: if it is in kN, the result stands.';
    },
  },
  {
    // Feet and lb/ft give values of ordinary size, so no warning can see them.
    note: args => {
      const feet = { ...args, height_m: args.height_m * M_PER_FT, length_m: args.length_m * M_PER_FT };
      const pounds = { ...args, submerged_weight_kg_per_m: args.submerged_weight_kg_per_m * KG_M_PER_LB_FT };
      return `If height and length were meant in ft, the fairlead tension would be ${fairlead(feet)}. `
        + `If the weight was meant in lb/ft, it would be ${fairlead(pounds)}.`;
    },
  },
];

function compute({ horizontal_tension_kn: H, height_m: z, length_m: length, submerged_weight_kg_per_m: weight }) {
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
    throw new RefusedInput(`length_m must be at least the suspended arc length for the given tension, height and weight, ${Number(s.toPrecision(6))} m. Give a longer line, or check horizontal_tension_kn (kN) and submerged_weight_kg_per_m (kg/m)`);
  }
  // Adding a tiny z/a to 1 can lose precision. Check the same reach using s = a sinh(x/a).
  const reachFromArc = a * Math.asinh(s / a);
  if (x > s || Math.abs(x - reachFromArc) > 1e-9 * reachFromArc) {
    throw new RefusedInput('height_m is too small relative to the tension and weight to resolve horizontal reach reliably');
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
    }, digitalmodelExample('mooring_catenary')],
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
  description: 'Uniform inextensible line, horizontal touchdown (LibreTexts §19.3). Fairlead kN, angle above horizontal (°), reach and lengths (m). Check >700 kg/m for N/m and low tension for tonnes.',
  inputSchema,
  aliases,
  crossCheck,
  compute,
  unitChecks,
  portedFrom: ['digitalmodel.subsea.mooring_analysis.catenary.CatenaryAnalyzer.solve_catenary'],
  source: 'mcp-server/tools/mooring-catenary.js',
  links: { related_demo: `${SITE}/demos/mooring.html` },
  example: { horizontal_tension_kn: 500, height_m: 100, length_m: 500, submerged_weight_kg_per_m: 100 },
  evidence: {
    checked_against: {
      check_kind: 'hand calculation only',
      comparator: 'Hand check of the 84 mm chain golden case (issue #372) with the catenary from the lowest point (Physics LibreTexts '
        + 'section 19.3): w = 122.06 x 9.81 / 1000 = 1.1974086 kN/m, a = 900 / w = 751.623 m, s = sqrt(120^2 + 2 a 120) = 441.350 m, '
        + 'x = a asinh(s/a) = 419.266 m, T = 900 + w x 120 = 1043.689 kN, grounded 900 - s = 458.650 m. Cases A and B follow the digitalmodel '
        + 'catenary geometry tests. No published mooring worked example is pinned.',
    },
    known_limits: [
      'Inextensible line: elastic stretch is ignored, so for a given top tension the true reach is longer than this result (most for polyester and wire).',
      'One uniform line: a multi-segment line (chain, wire or polyester, clump weights or buoys) is not modelled.',
      'The static model excludes current drag and vessel motion. Dynamic tension can rise above or fall below this static result. '
        + 'Peak tension and slack-line events are not assessed.',
      'Seabed friction and uplift at the anchor are not checked; the line must reach the seabed with a horizontal tangent.',
    ],
  },
  // Text for the generated tool lists (see mcp-server/catalog.js).
  catalog: {
    order: 8,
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
