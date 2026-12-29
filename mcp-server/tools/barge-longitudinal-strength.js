'use strict';

// The section and still-water stages of check_barge_strength. The caller supplies
// the allowable, so the rule sizing stage and its section ratios do not apply.
const { RefusedInput } = require('./common');

const G = 9.81; // kN per tonne-force, digitalmodel hull_girder_screening.G_M_S2
const TOL = 1e-9; // still_water_from_strips, no balancing correction
const SOURCE = 'Barrass and Derrett, Ship Stability for Masters and Mates, 6th ed. (2006), '
  + 'Fig. 51.3, pp. 439–441. https://www.sciencedirect.com/science/book/9780750667845';
const LIMITS = [
  'Still water only. Wave loads and midship deflection are outside this screen.',
  'Check the effective section at the peak moment. A smaller local modulus increases stress.',
];

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['length_m', 'barge_breadth_m', 'barge_depth_m', 'section_elements', 'strips', 'allowable_stress_mpa', 'rule_edition'],
  properties: {
    length_m: { type: 'number', exclusiveMinimum: 0, maximum: 1000, description: 'Full loaded span, aft to forward [m]' },
    barge_breadth_m: { type: 'number', exclusiveMinimum: 0, maximum: 500, description: 'Full section breadth [m]' },
    barge_depth_m: { type: 'number', exclusiveMinimum: 0, maximum: 100, description: 'Baseline to deck extreme fibre [m]' },
    section_elements: {
      type: 'array', minItems: 1, maxItems: 500,
      description: 'Effective longitudinal plates and stiffeners across the full section',
      items: {
        type: 'object', additionalProperties: false, required: ['name', 'area_m2', 'z_m'],
        properties: {
          name: { type: 'string', pattern: '\\S', maxLength: 80, description: 'Plate or stiffener group [-]' },
          area_m2: { type: 'number', exclusiveMinimum: 0, description: 'Net area [m2]' },
          z_m: { type: 'number', minimum: 0, description: 'Centroid above baseline [m]' },
          i_self_m4: { type: 'number', minimum: 0, description: 'Own second moment about horizontal centroidal axis, default 0 [m4]' },
        },
      },
    },
    strips: {
      type: 'array', minItems: 1, maxItems: 500,
      description: 'Contiguous uniform loads from zero to length_m. Balance force and moment to 1e-9 relative.',
      items: {
        type: 'object', additionalProperties: false, required: ['x_end_m', 'weight_t_per_m', 'buoyancy_t_per_m'],
        properties: {
          x_end_m: { type: 'number', exclusiveMinimum: 0, description: 'Strip end from aft [m]' },
          weight_t_per_m: { type: 'number', minimum: 0, description: 'Total weight per length [t/m]' },
          buoyancy_t_per_m: { type: 'number', minimum: 0, description: 'Buoyancy per length [t/m]' },
        },
      },
    },
    allowable_stress_mpa: { type: 'number', exclusiveMinimum: 0, description: 'Your bending allowable for both fibres [MPa]' },
    rule_edition: { type: 'string', pattern: '\\S', maxLength: 200, description: 'Rule and edition for that allowable [-]' },
  },
};

function sectionProperties({ section_elements: elements, barge_depth_m: depth, barge_breadth_m: breadth }) {
  let area = 0;
  let firstMoment = 0;
  for (const row of elements) {
    if (row.z_m > depth) throw new RefusedInput('Check section_elements. Each z_m must lie between zero and barge_depth_m');
    area += row.area_m2;
    firstMoment += row.area_m2 * row.z_m;
  }
  if (area > breadth * depth) throw new RefusedInput('Check section_elements. Total area_m2 exceeds barge_breadth_m times barge_depth_m');
  const z = firstMoment / area;
  if (!(z > 0 && z < depth)) throw new RefusedInput('Check section_elements. The neutral axis must be between baseline and deck');
  const inertia = elements.reduce((sum, row) => sum + ((row.i_self_m4 ?? 0) + row.area_m2 * (row.z_m - z) ** 2), 0);
  if (!(inertia > 0 && Number.isFinite(inertia))) throw new RefusedInput('Check section_elements for finite positive section inertia');
  return {
    area_m2: area, neutral_axis_m: z, inertia_m4: inertia,
    sm_deck_m3: inertia / (depth - z), sm_keel_m3: inertia / z,
  };
}

function stillWater({ strips, length_m: length }) {
  let x = 0;
  let weight = 0;
  let shear = 0;
  let moment = 0;
  let peakShear = 0;
  let peakMoment = 0;
  let shearX = 0;
  let momentX = 0;

  // On each uniform strip, shear is linear. Include its interior zero as a
  // station before integrating, as in still_water_from_strips.
  function advance(end, w, q) {
    const dx = end - x;
    const next = shear + q * dx;
    weight += w * dx;
    moment += 0.5 * (shear + next) * dx;
    shear = next;
    x = end;
    if (Math.abs(shear) > Math.abs(peakShear)) {
      peakShear = shear;
      shearX = x;
    }
    // First station for tied peaks of one sign. Hogging wins an opposite-sign tie.
    if (Math.abs(moment) > Math.abs(peakMoment) || (moment > 0 && moment === -peakMoment)) {
      peakMoment = moment;
      momentX = x;
    }
  }

  for (const { x_end_m: end, weight_t_per_m: w, buoyancy_t_per_m: b } of strips) {
    if (end <= x) throw new RefusedInput('Enter strips with strictly increasing x_end_m from aft');
    const q = w - b;
    const next = shear + q * (end - x);
    if ((shear < 0 && next > 0) || (shear > 0 && next < 0)) advance(x - shear / q, w, q);
    advance(end, w, q);
  }
  if (x !== length) throw new RefusedInput(`The last x_end_m is ${x} m. Supply strips ending at length_m`);
  if (![weight, weight * length, shear, moment].every(Number.isFinite)) {
    throw new RefusedInput('The strips exceed the numeric range of this screen');
  }
  if (weight === 0) {
    throw new RefusedInput(`Give positive total weight in strips. Weight minus buoyancy is ${shear} t`);
  }
  if (weight * length === 0 || Math.abs(shear / weight) > TOL || Math.abs(moment / (weight * length)) > TOL) {
    throw new RefusedInput(`Check strips. Weight minus buoyancy is ${shear} t (limit ±${TOL * weight} t). `
      + `Forward end moment is ${moment} t·m (limit ±${TOL * weight * length} t·m). Relative tolerance ${TOL}`);
  }
  return {
    displacement_t: weight, max_shear_t: peakShear, x_max_shear_m: shearX,
    max_bending_moment_t_m: peakMoment, x_max_bending_moment_m: momentX,
  };
}

function compute(args) {
  const section = sectionProperties(args);
  const loads = stillWater(args);
  const moment = Math.abs(loads.max_bending_moment_t_m) * G;
  const deck = moment / (section.sm_deck_m3 * 1000);
  const bottom = moment / (section.sm_keel_m3 * 1000);
  const result = {
    ...section, ...loads,
    deck_stress_mpa: deck, bottom_stress_mpa: bottom,
    utilisation: Math.max(deck, bottom) / args.allowable_stress_mpa,
  };
  if (![...Object.values(result), section.sm_deck_m3 * 1000, section.sm_keel_m3 * 1000].every(Number.isFinite)) {
    throw new RefusedInput('The section_elements or allowable_stress_mpa exceed the numeric range of this screen');
  }
  return {
    result,
    method: 'Integrate weight minus buoyancy twice from aft, including interior shear zeros. '
      + 'Use the parallel-axis theorem for I and Z = I / fibre distance. Stress magnitudes are |M| / Z. '
      + 'Utilisation is the larger stress divided by the supplied allowable.',
    references: [SOURCE, `Bending allowable supplied by the caller from ${args.rule_edition}. Verify the edition and value.`],
    assumptions: [
      'The effective midship section applies at the peak. Include own inertia for deep elements.',
      'Peaks retain their signs. Positive moment means hogging (deck in tension), negative means sagging (bottom in tension). '
        + 'Positions run forward from aft. Forces use tonnes-force at 9.81 kN per tonne-force.',
    ],
    validity_range: [
      'End shear and moment must close within 1e-9 of total weight and total weight times span respectively. No correction is applied.',
      'Global elastic bending only. Check local stresses, shear stress, buckling and class requirements separately.',
    ],
    warnings: LIMITS,
  };
}

module.exports = {
  name: 'barge_longitudinal_strength',
  title: 'Barge longitudinal strength',
  description: 'Still water only. Barge shear and moment peaks with positions, deck and bottom stress and utilisation against your allowable.',
  inputSchema,
  crossCheck: () => null,
  compute,
  unitChecks: [{
    relation: a => a.barge_breadth_m > a.length_m ? 'Check barge_breadth_m and length_m in metres. The breadth exceeds the loaded span.' : null,
    ordinary: 'the barge is usually longer than it is wide',
  }],
  portedFrom: [
    'digitalmodel.naval_architecture.barge_longitudinal_strength.check_barge_strength',
    'digitalmodel.naval_architecture.hull_girder_screening.section_properties',
    'digitalmodel.naval_architecture.hull_girder_screening.still_water_from_strips',
    'digitalmodel.naval_architecture.hull_girder_strength.bending_stress_mpa',
    'digitalmodel.structural.weld_strength_aisc.utilization',
  ],
  source: 'mcp-server/tools/barge-longitudinal-strength.js',
  links: {},
  example: {
    length_m: 32, barge_breadth_m: 12, barge_depth_m: 4,
    section_elements: [
      { name: 'bottom', z_m: 0, area_m2: 0.1 },
      { name: 'deck', z_m: 4, area_m2: 0.1 },
      { name: 'sides', z_m: 2, area_m2: 0.06, i_self_m4: 0.08 },
    ],
    strips: [
      { x_end_m: 8, weight_t_per_m: 33, buoyancy_t_per_m: 38 },
      { x_end_m: 16, weight_t_per_m: 45, buoyancy_t_per_m: 38 },
      { x_end_m: 24, weight_t_per_m: 39, buoyancy_t_per_m: 38 },
      { x_end_m: 32, weight_t_per_m: 35, buoyancy_t_per_m: 38 },
    ],
    allowable_stress_mpa: 10, rule_edition: 'Fictitious test basis, revision A',
  },
  evidence: {
    checked_against: {
      check_kind: 'published example',
      comparator: SOURCE + ' The four-hold example checks the shear and moment peaks. The section and allowable are illustrative.',
    },
    known_limits: LIMITS,
  },
  catalog: {
    label: { text: 'barge longitudinal strength', intro: 'check a barge in still water' },
    page: {
      summary: 'Locate the largest shear and bending moment and check deck and bottom bending stresses in still water.',
      basis: 'Barrass and Derrett, Fig. 51.3, with your effective section, allowable stress and rule edition',
      example: 'Use my section and balanced weight and buoyancy strips to locate peak bending and check both fibres against my allowable.',
    },
  },
};
