'use strict';

// Port of digitalmodel.subsea.on_bottom_stability.dnv_rp_f109.submerged_weight_per_meter.
const { SITE, RefusedInput, digitalmodelExample } = require('./common');
const { PIPE_DIAMETER_M, PIPE_WALL_M, WATER_DENSITY } = require('../unit-check');

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['outside_diameter_m', 'wall_thickness_m', 'steel_density_kg_m3', 'coating_density_kg_m3',
    'coating_thickness_m', 'contents_density_kg_m3', 'water_density_kg_m3'],
  properties: {
    outside_diameter_m: { type: 'number', minimum: 0.01, maximum: 5, description: 'Bare steel [m]' },
    wall_thickness_m: { type: 'number', minimum: 0.001, maximum: 0.25, description: 't < D/2 [m]' },
    steel_density_kg_m3: { type: 'number', exclusiveMinimum: 0, maximum: 10000, description: '[kg/m3]' },
    coating_density_kg_m3: {
      type: 'number', minimum: 0, maximum: 10000,
      description: 'Positive if coated [kg/m3]',
    },
    coating_thickness_m: { type: 'number', minimum: 0, maximum: 0.5, description: 'Radial, 0 if bare [m]' },
    contents_density_kg_m3: {
      type: 'number', minimum: 0, maximum: 10000,
      description: 'Minimum, 0 only if empty [kg/m3]',
    },
    water_density_kg_m3: { type: 'number', exclusiveMinimum: 0, maximum: 2000, description: '[kg/m3]' },
  },
};

function crossCheck(args) {
  if (args.outside_diameter_m <= 2 * args.wall_thickness_m) {
    return 'outside_diameter_m must exceed twice wall_thickness_m';
  }
  if (args.coating_thickness_m > 0 && args.coating_density_kg_m3 === 0) {
    return 'coating_density_kg_m3 must be positive when coating_thickness_m is positive';
  }
  return null;
}

const unitChecks = [
  PIPE_DIAMETER_M, PIPE_WALL_M, WATER_DENSITY,
  {
    field: 'steel_density_kg_m3', unit: 'kg/m3', low: 7000, high: 8500,
    basis: 'carbon and stainless steels are 7700 to 8000 kg/m3',
    hint: 'A density in t/m3 must be multiplied by 1000.',
  },
  {
    field: 'coating_density_kg_m3', unit: 'kg/m3', low: 400, high: 4000,
    basis: 'insulation foam is about 600 kg/m3, polyethylene 950 kg/m3 and iron-ore concrete up to 3800 kg/m3',
    hint: 'A density in t/m3 must be multiplied by 1000.',
  },
  {
    field: 'contents_density_kg_m3', unit: 'kg/m3', low: 1.2, high: 2500,
    basis: 'air at atmospheric pressure is 1.2 kg/m3 and weighted mud about 2400 kg/m3',
    hint: 'Multiply by 1000 only for densities in t/m3 or liquid specific gravity relative to water at 1000 kg/m3. '
      + 'Gas specific gravity is relative to air. Enter gas density in kg/m3 at the assessed pressure and temperature.',
  },
];

function compute(args) {
  const d = args.outside_diameter_m;
  const inner = d - 2 * args.wall_thickness_m;
  const coated = d + 2 * args.coating_thickness_m;
  // Apply pi/4 after summing the signed terms, as in Python, even near neutral buoyancy.
  const areaFactor = Math.PI / 4;
  const steel = args.steel_density_kg_m3 * (d ** 2 - inner ** 2);
  const coating = args.coating_density_kg_m3 * (coated ** 2 - d ** 2);
  const contents = args.contents_density_kg_m3 * inner ** 2;
  const displaced = args.water_density_kg_m3 * coated ** 2;
  const weight = areaFactor * (steel + coating + contents - displaced) * 9.81;
  const result = {
    submerged_weight_n_per_m: weight,
    coated_diameter_m: coated,
    steel_mass_kg_per_m: areaFactor * steel,
    coating_mass_kg_per_m: areaFactor * coating,
    contents_mass_kg_per_m: areaFactor * contents,
    displaced_water_mass_kg_per_m: areaFactor * displaced,
  };
  if (!Object.values(result).every(Number.isFinite)) {
    throw new RefusedInput('Submerged weight, diameter or mass falls outside the numeric range of this screen');
  }
  return {
    result,
    method: 'Multiply each cross-sectional area by its density to get mass per metre. '
      + 'Subtract displaced water mass from steel, coating and contents mass, then multiply by g = 9.81 m/s2. '
      + 'Net weight in N/m is positive downward and negative upward.',
    references: ['DNV-RP-F109 clauses 1.5 and 2.3 (submerged weight, as implemented by digitalmodel submerged_weight_per_meter)'],
    citations: [{
      code_id: 'dnv-rp-f109', publisher: 'DNV', revision: '2010-10, amended 2011-11', section: '1.5 and 2.3',
      note: 'Checked against the October 2010 edition as amended in November 2011. Later editions were not checked.',
    }, digitalmodelExample('submerged_pipe_weight')],
    assumptions: [
      'D is the steel outside diameter. Hydrodynamic load tools and water displacement use the coated diameter, '
        + 'D plus twice the radial coating thickness.',
      'Supply the minimum contents density for the phase, including gas. Zero represents an explicitly empty idealisation.',
      'Use nominal thicknesses adjusted for significant metal loss. Assess each relevant phase separately.',
    ],
    validity_range: [
      'Fully submerged steel pipe with a positive bore and at most one uniform coating. '
        + 'This weight calculation excludes flotation and on-bottom stability checks.',
      'Tool limits are 0.01 to 5 m steel outside diameter, 0.001 to 0.25 m wall and 0 to 0.5 m coating. '
        + 'Maximum densities are 2000 kg/m3 for water and 10000 kg/m3 for steel, coating and contents.',
    ],
    warnings: weight < 0 ? ['Buoyancy exceeds the weight of the pipe, coating and contents. The net force is upward.'] : [],
  };
}

module.exports = {
  name: 'submerged_pipe_weight',
  title: 'Submerged pipe weight (DNV-RP-F109)',
  description: 'DNV-RP-F109 §§1.5, 2.3 net downward weight (N/m) and coated OD. Bare or single coat.',
  inputSchema,
  crossCheck,
  compute,
  unitChecks,
  portedFrom: ['digitalmodel.subsea.on_bottom_stability.dnv_rp_f109.submerged_weight_per_meter'],
  source: 'mcp-server/tools/submerged-pipe-weight.js',
  links: { standards_page: `${SITE}/standards/dnv-rp-f109-on-bottom-stability.html` },
  // Issue #374 record: review_basis in the mcp-golden fixture submerged_pipe_weight.json.
  // Sections 1.5 and 2.3 were read in the October 2010 edition as amended in November 2011.
  editionBasis: require('./common').followsEdition('DNV-RP-F109', '2010-10, amended 2011-11'),
  example: {
    outside_diameter_m: 0.5, wall_thickness_m: 0.02, steel_density_kg_m3: 7800,
    coating_density_kg_m3: 2400, coating_thickness_m: 0.05, contents_density_kg_m3: 800, water_density_kg_m3: 1000,
  },
  evidence: {
    checked_against: {
      check_kind: 'hand calculation only',
      comparator: 'Hand check in the review basis of the golden case (digitalmodel test_weight_geometry_and_reference_gravity), with '
        + 'the quantities read in DNV-RP-F109 (October 2010, amended November 2011) sections 1.5 and 2.3, which print no summed equation: '
        + 'D 0.5 m, t 0.02 m, 0.05 m coating, 7800 x 0.0384 + 2400 x 0.11 + 800 x 0.2116 - 1000 x 0.36 = 372.8 kg/m, '
        + 'x pi/4 x 9.81 = 2872.3 N/m. No published worked example is pinned.',
    },
    known_limits: [
      'One uniform coating: a multi-layer coating (anti-corrosion coat, insulation, concrete) enters as one layer, so its density must be the area-weighted mean of the layers.',
      'Nominal thicknesses: corrosion and wall-thickness tolerance lower the steel weight, so a corroded or under-tolerance pipe is lighter than this result.',
      'Water absorption of the coating and marine growth are not included; field joints and anodes are not added.',
      'Weight only: on-bottom stability, flotation and the safety factors of DNV-RP-F109 are not checked, and later editions were not compared.',
    ],
  },
  // Text for the generated tool lists (see mcp-server/catalog.js).
  catalog: {
    order: 7,
    label: {
      rank: 11,
      text: 'submerged weight',
      intro: 'calculate submerged pipe weight',
    },
    page: {
      rank: 10,
      summary:
        'Net downward weight in N/m for bare steel pipe or pipe with one coating. A negative value '
        + 'means the pipe is buoyant. Enter the steel outside diameter. The result includes the coated '
        + 'diameter for hydrodynamic loads and the masses per metre of steel, coating, contents and '
        + 'displaced water.',
      basis: 'DNV-RP-F109 clauses 1.5 and 2.3 as implemented by digitalmodel',
      example:
        'Using AceEngineer, calculate the submerged weight in N/m of an oil-filled pipe with a steel '
        + 'outside diameter of 0.5 m, a 0.02 m wall and a 0.05 m coating. Use densities of 7800 '
        + 'kg/m&sup3; for steel, 2400 kg/m&sup3; for coating, 800 kg/m&sup3; for oil and 1000 kg/m&sup3; '
        + 'for water. What diameter should I use for hydrodynamic loads?',
    },
  },
};
