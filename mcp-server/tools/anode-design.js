'use strict';

// Sacrificial anode design to DNV-RP-B401 (aluminium anodes in seawater).
// Port of digitalmodel.cathodic_protection.anode_sizing.design_cp_system and
// the Table 10-7 resistance formulas in digitalmodel.cathodic_protection._kernels.

const { pyRound } = require('../numeric');
const { SITE, RefusedInput, EDITION_NOT_ESTABLISHED, followsEdition } = require('./common');
const { atMost, below, exceeds } = require('../limits');
const { CODE_VALUES_SCHEMA, suppliedValues } = require('../code-values');

const HOURS_PER_YEAR = 8760.0;
const ANODE_DENSITY_ALZNI = 2750.0; // kg/m3, typical Al-Zn-In alloy; not tabulated in B401
const MAX_ALLOY_DENSITY = 2800.0; // kg/m3, envelope plausibility screen only
const SHORT_FLUSH_COEFFICIENT = 0.315;
const LENGTH_RATIO = 4.0;

// Al-based anode in seawater at ambient temperature: capacity 2000 Ah/kg and
// design driving voltage 0.25 V in every supported edition; the table cited
// differs by edition.
const EDITIONS = {
  2005: {
    standard: 'DNV-RP-B401 (2005, with 2008 amendments)',
    revision: '2005, amended 2008',
    follows: '2005-01, amended 2008-04',
    wiki: 'wikis/marine-engineering/wiki/papers/dnv-rp-b401-with-2008-amendments-2005-cathodic-protection-design.md',
    prefix: '10', section: '7', potential: '5.4.1',
  },
  2010: {
    standard: 'DNV-RP-B401 (October 2010, amended April 2011)',
    revision: '2010-10, amended 2011-04', follows: '2010-10, amended 2011-04', wiki: 'wikis/engineering-standards/wiki/standards/dnv-rp-b401.md',
    prefix: '10', section: '7', potential: '5.4.1',
  },
  2017: {
    standard: 'DNVGL-RP-B401 (June 2017)',
    revision: '2017-06', wiki: 'wikis/engineering-standards/wiki/standards/dnv-rp-b401-2017.md',
    prefix: 'A', section: '7', potential: '5.4.1',
  },
  2021: {
    standard: 'DNV-RP-B401 (May 2021)',
    revision: '2021-05', wiki: 'wikis/engineering-standards/wiki/standards/dnv-rp-b401-2021.md',
    prefix: '8', section: '4', potential: '2.4.2',
  },
};
const CAPACITY_AH_KG = 2000.0;
const DRIVING_VOLTAGE_V = 0.25;

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['component', 'b401_edition', 'surface_area_m2', 'initial_current_density_ma_m2',
    'mean_current_density_ma_m2', 'final_current_density_ma_m2', 'initial_coating_breakdown_factor',
    'mean_coating_breakdown_factor', 'final_coating_breakdown_factor', 'design_life_years',
    'seawater_resistivity_ohm_m', 'anode_type', 'anode_net_mass_kg', 'anode_length_m',
    'anode_utilisation_factor'],
  properties: {
    component: {
      enum: ['flange', 'pipework', 'structure', 'other'],
      description: 'What the area belongs to; a flange adds flange-specific notes',
    },
    b401_edition: { enum: ['2005', '2010', '2017', '2021'], description: 'B401 reference edition. All choices use the same ambient seawater constants and depletion model.' },
    surface_area_m2: {
      type: 'number', minimum: 0.1, maximum: 1e6,
      description: 'Seawater-exposed steel area to protect [m2]. For a flanged joint: both flanges with their bolting',
    },
    initial_current_density_ma_m2: { type: 'number', minimum: 1, maximum: 1000, description: 'Design initial current density, bare steel [mA/m2]' },
    mean_current_density_ma_m2: { type: 'number', minimum: 1, maximum: 1000, description: 'Design mean current density, bare steel [mA/m2]' },
    final_current_density_ma_m2: { type: 'number', minimum: 1, maximum: 1000, description: 'Design final current density, bare steel [mA/m2]' },
    initial_coating_breakdown_factor: { type: 'number', minimum: 0, maximum: 1, description: 'Initial coating breakdown factor [dimensionless]; 1 is bare steel' },
    mean_coating_breakdown_factor: { type: 'number', exclusiveMinimum: 0, maximum: 1, description: 'Mean coating breakdown factor [dimensionless]; 1 is bare steel' },
    final_coating_breakdown_factor: { type: 'number', exclusiveMinimum: 0, maximum: 1, description: 'Final coating breakdown factor [dimensionless]; 1 is bare steel' },
    design_life_years: { type: 'number', minimum: 1, maximum: 100, description: 'Design life [years]' },
    seawater_resistivity_ohm_m: { type: 'number', minimum: 0.1, maximum: 1.0, description: 'Seawater resistivity [ohm m]' },
    anode_type: { enum: ['stand_off', 'flush_mount'], description: 'Aluminium anode mounting' },
    anode_net_mass_kg: { type: 'number', minimum: 0.5, maximum: 2000, description: 'Net alloy mass of one anode [kg]' },
    anode_length_m: { type: 'number', minimum: 0.05, maximum: 5, description: 'Anode length [m]' },
    anode_utilisation_factor: { type: 'number', minimum: 0.5, maximum: 0.9, description: 'Anode utilisation factor for the anode shape [dimensionless]' },
    anode_equivalent_radius_m: { type: ['number', 'null'], minimum: 0.01, maximum: 0.5, description: 'Stand-off only: radius [m]' },
    anode_width_m: { type: ['number', 'null'], minimum: 0.02, maximum: 1, description: 'Flush-mounted only: width [m]' },
    anode_thickness_m: { type: ['number', 'null'], minimum: 0.01, maximum: 0.5, description: 'Flush-mounted only: thickness [m]' },
    code_values: CODE_VALUES_SCHEMA,
  },
};

function given(value) {
  return value !== undefined && value !== null;
}

const breakdownRises = v => atMost(v.initial_coating_breakdown_factor, v.mean_coating_breakdown_factor)
  && atMost(v.mean_coating_breakdown_factor, v.final_coating_breakdown_factor);
const BREAKDOWN_FALLS = 'coating breakdown factors must not fall from initial to mean to final';

/** Highest utilisation factor for the anode shape. */
function utilisationCap(args) {
  if (args.anode_type === 'stand_off') return args.anode_length_m >= LENGTH_RATIO * args.anode_equivalent_radius_m ? 0.90 : 0.85;
  return longFlush(args) ? 0.85 : 0.80;
}

function crossCheck(args) {
  if (!breakdownRises(args)) return BREAKDOWN_FALLS;
  const radius = given(args.anode_equivalent_radius_m);
  const width = given(args.anode_width_m);
  const thickness = given(args.anode_thickness_m);
  if (args.anode_type === 'stand_off') {
    if (!radius || width || thickness) {
      return 'a stand_off anode needs anode_equivalent_radius_m, without anode_width_m or anode_thickness_m';
    }
  } else if (radius || !width || !thickness) {
    return 'a flush_mount anode needs anode_width_m and anode_thickness_m, without anode_equivalent_radius_m';
  }
  const cap = utilisationCap(args);
  if (exceeds(args.anode_utilisation_factor, cap)) {
    return `anode_utilisation_factor exceeds ${cap.toFixed(2)} for the given anode shape`;
  }
  return null;
}

function longFlush(args) {
  return args.anode_length_m >= LENGTH_RATIO * Math.max(args.anode_width_m, args.anode_thickness_m);
}

/** DNV-RP-B401 Table 10-7 resistances. */
function slenderStandoff(rho, L, r) {
  if (L >= LENGTH_RATIO * r) return (rho / (2.0 * Math.PI * L)) * (Math.log((4.0 * L) / r) - 1.0);
  const ratio = r / (2.0 * L);
  const root = Math.sqrt(1.0 + ratio * ratio);
  return (rho / (2.0 * Math.PI * L)) * (Math.log(((2.0 * L) / r) * (1.0 + root)) + ratio - root);
}

function shortFlush(rho, area) {
  return (SHORT_FLUSH_COEFFICIENT * rho) / Math.sqrt(area);
}

function resistances(args) {
  const { anode_length_m: L, anode_width_m: w, anode_thickness_m: t, seawater_resistivity_ohm_m: rho } = args;
  const finalLength = 0.9 * L;
  const finalVolume = args.anode_net_mass_kg * (1 - args.anode_utilisation_factor) / ANODE_DENSITY_ALZNI;
  if (args.anode_type === 'stand_off') {
    const radius = Math.sqrt(finalVolume / (Math.PI * finalLength));
    return [slenderStandoff(rho, L, args.anode_equivalent_radius_m), slenderStandoff(rho, finalLength, radius)];
  }
  if (longFlush(args)) {
    const finalWidth = 2 * Math.sqrt(2 * finalVolume / (Math.PI * finalLength));
    if (below(finalLength, LENGTH_RATIO * finalWidth)) {
      throw new RefusedInput('the depleted anode is outside the long flush-mounted resistance formula, which needs an anode much longer than it is wide. Check anode_length_m, anode_width_m and anode_thickness_m and their unit (m)');
    }
    return [rho / (L + w), rho / (finalLength + finalWidth)];
  }
  const footprint = L * w;
  return [shortFlush(rho, footprint + 2 * (L + w) * t), shortFlush(rho, footprint)];
}

function governing(nMass, nInitial, nFinal) {
  const n = Math.max(nMass, nInitial, nFinal);
  if (nMass === n) return 'mass';
  if (nInitial === n) return 'initial';
  return 'final';
}

const CURRENT_DENSITY_RANGE = {
  unit: 'mA/m2', low: 20, high: 1000,
  basis: 'DNV-RP-B401 uses 20 mA/m2 for bare steel buried in sediment and more for steel in seawater',
  hint: 'A density in mA/ft2 must be multiplied by 10.8.',
};
// A stand-off anode is mostly alloy, so its net mass fills most of a cylinder of its equivalent radius. A diameter entered
// as the radius gives a cylinder four times too large: the mass then fills a quarter of it, and the resistance is too low.
const MIN_FILL = 0.4;
const fillFraction = args => args.anode_net_mass_kg / (ANODE_DENSITY_ALZNI * Math.PI * args.anode_equivalent_radius_m ** 2 * args.anode_length_m);
const shortValue = value => String(Number(value.toPrecision(4)));
const unitChecks = [
  ...['initial', 'mean', 'final'].map(phase => ({ field: `${phase}_current_density_ma_m2`, ...CURRENT_DENSITY_RANGE })),
  {
    ordinary: `stand_off anode_net_mass_kg at least ${MIN_FILL * 100} % of the alloy (${ANODE_DENSITY_ALZNI} kg/m3) that a cylinder of anode_equivalent_radius_m and anode_length_m holds`,
    relation: args => {
      if (args.anode_type !== 'stand_off' || !(args.anode_equivalent_radius_m > 0) || !(args.anode_length_m > 0) || !(args.anode_net_mass_kg > 0)) return null;
      const fill = fillFraction(args);
      if (fill >= MIN_FILL) return null;
      return `Check anode_equivalent_radius_m. It is read as a radius, ${shortValue(args.anode_equivalent_radius_m)} m, and anode_net_mass_kg fills only `
        + `${shortValue(fill * 100)} % of a cylinder of that radius and anode_length_m (at ${ANODE_DENSITY_ALZNI} kg/m3), below the ordinary ${MIN_FILL * 100} to 100 %. `
        + `Is it a diameter? Then enter ${shortValue(args.anode_equivalent_radius_m / 2)}. A thin anode on a large insert can be real: if it is a radius, the numbers stand.`;
    },
  },
];

function compute(inputs) {
  const args = { ...codeValues.ours(inputs), ...suppliedValues(inputs) };
  const { anode_capacity_ah_per_kg: capacity, design_driving_voltage_v: voltage } = args;
  const edition = EDITIONS[args.b401_edition];
  const L = args.anode_length_m;
  const mass = args.anode_net_mass_kg;
  const u = args.anode_utilisation_factor;
  const standoff = args.anode_type === 'stand_off';
  const volume = standoff ? Math.PI * args.anode_equivalent_radius_m ** 2 * L
    : L * args.anode_width_m * args.anode_thickness_m;
  if (exceeds(mass, volume * MAX_ALLOY_DENSITY)) {
    throw new RefusedInput('anode_net_mass_kg is more aluminium alloy than the anode dimensions hold. Check the mass (kg, not lb) and the dimensions (m, not mm or inches)');
  }

  const area = args.surface_area_m2;
  const demand = (densityMa, f) => area * (densityMa / 1000.0) * f;
  const iMean = demand(args.mean_current_density_ma_m2, args.mean_coating_breakdown_factor);
  const iInitial = demand(args.initial_current_density_ma_m2, args.initial_coating_breakdown_factor);
  const iFinal = demand(args.final_current_density_ma_m2, args.final_coating_breakdown_factor);

  const totalMass = (iMean * args.design_life_years * HOURS_PER_YEAR) / (capacity * u);
  const nMass = Math.ceil(totalMass / mass);

  const [rFresh, rFinal] = resistances(args);
  const iAnode = voltage / rFresh;
  const nInitial = Math.ceil(iInitial / iAnode);

  const iAnodeFinal = voltage / rFinal;
  const nFinal = Math.ceil(iFinal / iAnodeFinal);

  const n = Math.max(1, nMass, nInitial, nFinal);
  const assumptions = [
    'All editions use Al-Zn-In in ambient seawater at an anode surface temperature up to 30 °C. '
      + 'Capacity is 2000 Ah/kg and driving voltage is 0.25 V, from steel at -0.80 V and '
      + 'anode at -1.05 V vs Ag/AgCl/seawater. Elevated temperatures and sediment are outside this screen.',
    'Alloy density is assumed to be 2750 kg/m3 for depleted volume. The mass plausibility check uses '
      + 'an upper density of 2800 kg/m3. Insert volume is neglected.',
    standoff ? 'Stand-off clearance is at least 0.30 m. The depleted cylinder has 90% of the original length.'
      : longFlush(args) ? 'The depleted long flush anode is a semicylinder with 90% of the original length.'
        : 'The fresh rectangular plate exposes its outer face and four sides. Final area equals the footprint.',
    'Current densities and coating breakdown factors are taken as given; the tool does not check them '
      + 'against the tables of the edition.',
    'All anodes are electrically continuous with the whole area, and no current drains to other steel.',
    'Anode spacing and shielding between anodes are not considered.',
  ];
  if (args.component === 'flange') {
    assumptions.push(
      'Flange: the area given includes both flanges and the exposed bolting. No flange geometry is calculated.',
      'Flange: the joint is electrically continuous. An isolating flange or coated bolting without a bonding '
        + 'strap breaks the path, and each side then needs its own anodes.',
      'Flange: this is corrosion protection only. The pressure, bolt load and seal capacity of the flange are '
        + 'not checked, nor is hydrogen embrittlement of high-strength bolting under cathodic protection.',
    );
  }
  return {
    result: {
      number_of_anodes: n,
      governing_case: governing(nMass, nInitial, nFinal),
      number_of_anodes_by_case: { mass: nMass, initial_current: nInitial, final_current: nFinal },
      required_total_net_anode_mass_kg: pyRound(totalMass, 2),
      installed_net_anode_mass_kg: n * mass,
      current_demand_a: {
        initial: pyRound(iInitial, 4),
        mean: pyRound(iMean, 4),
        final: pyRound(iFinal, 4),
      },
      one_anode: {
        initial_resistance_ohm: pyRound(rFresh, 6),
        initial_current_output_a: pyRound(iAnode, 4),
        final_resistance_ohm: pyRound(rFinal, 6),
        final_current_output_a: pyRound(iAnodeFinal, 4),
      },
      anode_capacity_ah_per_kg: capacity,
      design_driving_voltage_v: voltage,
      standard: edition.standard,
    },
    method: 'Current demand I = A i f for the initial, mean and final phases; net mass from the mean demand, '
      + 'design life, capacity and utilisation; anode resistance and current output when new and when '
      + 'depleted. The count is the largest of the mass, initial and final cases.',
    references: [
      `${edition.standard}, Sec. ${edition.section}.7 to ${edition.section}.9 (mass, count and resistance)`,
      `${EDITIONS[2010].standard}, Sec. 7.9.3 to 7.9.6 (depleted geometry for all selections)`,
      `${edition.standard}, Table ${edition.prefix}-6 and Sec. ${edition.potential} (ambient seawater design values)`,
      `${edition.standard}, Tables ${edition.prefix}-7 and ${edition.prefix}-8 (resistance and utilisation)`,
    ],
    citations: [{
      code_id: 'dnv-rp-b401', publisher: 'DNV', revision: edition.revision,
      section: `Sec. ${edition.section}.7 to ${edition.section}.9, ${edition.potential}; Tables ${edition.prefix}-6 to ${edition.prefix}-8`,
      wiki_path: edition.wiki, source_sibling: 'generic',
    }, {
      code_id: 'dnv-rp-b401', publisher: 'DNV', revision: EDITIONS[2010].revision,
      section: 'Sec. 7.9.3 to 7.9.6 (depleted geometry)', wiki_path: EDITIONS[2010].wiki, source_sibling: 'generic',
    }],
    assumptions,
    validity_range: [
      'Galvanic anodes, stand-off or flush-mounted. Bracelet anodes, pipelines to DNV-RP-F103, buried steel '
        + 'and impressed current are not covered.',
      'Seawater resistivity 0.1 to 1.0 ohm m. Maximum utilisation: stand-off 0.90 long or 0.85 short; '
        + 'flush-mounted 0.85 long or 0.80 short.',
    ],
    warnings: [],
  };
}

// Values a user may supply from another edition (see ../code-values.js).
const PHASES = [['initial', 'at the start of life'], ['mean', 'averaged over the design life'], ['final', 'at the end of life']];
const codeValues = {
  standard: 'DNV-RP-B401',
  edition: ({ b401_edition: e }) => (e ? EDITIONS[e].follows || `${EDITIONS[e].revision}, value tables only`
    : '2005-01, amended 2008-04, and 2010-10, amended 2011-04'),
  ours: args => ({ ...args, anode_capacity_ah_per_kg: CAPACITY_AH_KG, design_driving_voltage_v: DRIVING_VOLTAGE_V }),
  oursNote: 'We provide the electrochemical capacity and driving voltage. The other comparison values come from the main inputs.',
  fields: [
    ...PHASES.map(([phase, when]) => ({
      field: `${phase}_current_density_ma_m2`, unit: 'mA/m2', meaning: `Design current density for bare steel ${when}`,
      stands: 'Tables of design current densities by climate and depth, in the chapter on design parameters',
      low: 20, high: 500, basis: 'bare steel in sediment and in seawater', min: 1, max: 1000,
    })),
    ...PHASES.map(([phase, when]) => ({
      field: `${phase}_coating_breakdown_factor`, unit: 'dimensionless', meaning: `Share of the bare steel current that coated steel needs ${when}. 1 is bare steel`,
      stands: 'Section on coating breakdown factors, in the chapter on design parameters. It is often calculated from two constants and the design life',
      low: phase === 'initial' ? 0 : 0.001, high: 1, basis: 'from a sound coating to bare steel', ...(phase === 'initial' ? { min: 0 } : { above: 0 }), max: 1,
    })),
    {
      field: 'anode_utilisation_factor', unit: 'dimensionless', meaning: 'Share of the anode mass that the design may use, for the anode shape',
      stands: 'Table of anode utilisation factors by anode type', low: 0.75, high: 0.95, basis: 'flush-mounted to long stand-off anodes', above: 0, max: 0.99,
    },
    {
      field: 'anode_capacity_ah_per_kg', unit: 'Ah/kg', meaning: 'Design electrochemical capacity of the aluminium anode alloy in the environment of the anode',
      stands: 'Table of design electrochemical capacity by anode material', low: 1500, high: 2700, basis: 'aluminium anode alloys in sediment and in seawater',
      above: 0, max: 2980, // pure aluminium: 3 F / M = 3 x 96485 / 3600 / 0.026982 = 2980 Ah/kg
    },
    {
      field: 'design_driving_voltage_v', unit: 'V', meaning: 'Steel protection potential minus anode closed-circuit potential, both on the same reference scale',
      stands: 'Sections on steel protection criteria and anode closed-circuit potentials',
      low: 0.15, high: 0.35, basis: 'aluminium anodes protecting steel in seawater', min: 0.01, max: 1,
    },
  ],
  compared: ['number_of_anodes', 'required_total_net_anode_mass_kg', 'number_of_anodes_by_case.initial_current', 'number_of_anodes_by_case.final_current'],
  formulas: 'Current demand is area x current density x breakdown factor for each phase. Net mass is the mean demand x life x 8760 / (capacity x '
    + 'utilisation). The output of one anode is the driving voltage / its resistance, when new and when depleted.',
  kept: [
    'The anode resistance formulas, the depleted shape and the alloy density of 2750 kg/m3 are ours.',
  ],
  check: values => (breakdownRises(values) ? null : `in code_values the ${BREAKDOWN_FALLS}`),
  warn: (values, args) => (exceeds(values.anode_utilisation_factor, utilisationCap(args))
    ? [`The supplied anode_utilisation_factor is above ${utilisationCap(args).toFixed(2)}, the highest that we accept for this anode shape in our edition.`] : []),
};

module.exports = {
  name: 'cathodic_protection_anode_design',
  title: 'Cathodic protection anode design (DNV-RP-B401)',
  description:
    'Size aluminium galvanic anodes (stand-off or flush-mounted) for submerged steel, including flanged '
    + 'joints, using the DNV-RP-B401 ambient seawater screen: initial, mean and final current demand, '
    + 'net anode mass, anode resistance and the number of anodes, taken as the largest of '
    + 'the mass, initial-current and final-current cases. Current densities and breakdown factors are '
    + 'inputs, not looked up. For a flange, give the exposed area of both flanges and their bolting. This '
    + 'is not a flange strength or leak check. '
    + 'Supply the area in m2, current densities in mA/m2, design life in years, seawater resistivity in ohm m, the '
    + 'B401 edition, and the anode mass in kg and dimensions in m. '
    + 'For an edition we do not have, call code_values_needed and give code_values. '
    + 'Screening result only. '
    + 'Show the notice in the result word for word.',
  inputSchema,
  crossCheck,
  compute,
  unitChecks,
  codeValues,
  portedFrom: [
    'digitalmodel.cathodic_protection.anode_sizing.design_cp_system',
    'digitalmodel.cathodic_protection.b401_tables.anode_capacity',
    'digitalmodel.cathodic_protection.b401_tables.design_driving_voltage',
    'digitalmodel.cathodic_protection.dnv_rp_b401.equivalent_radius_from_mass',
  ],
  source: 'mcp-server/tools/anode-design.js',
  links: { standards_page: `${SITE}/standards/dnv-rp-b401-cathodic-protection.html` },
  // Issue #374 record: review_basis in tests/js/fixtures/mcp-golden/cathodic_protection_anode_design.json.
  // Sections 7.7 to 7.9 and Tables 10-6 to 10-8 were read in the 2005 and 2010 editions. For the 2017 and 2021
  // editions only the value tables were checked, not the resistance formulas and the depletion clauses.
  editionBasis: args => (EDITIONS[args.b401_edition].follows
    ? followsEdition('DNV-RP-B401', EDITIONS[args.b401_edition].follows)
    : EDITION_NOT_ESTABLISHED),
  example: {
    component: 'structure',
    b401_edition: '2010',
    surface_area_m2: 8000,
    initial_current_density_ma_m2: 200,
    mean_current_density_ma_m2: 100,
    final_current_density_ma_m2: 130,
    initial_coating_breakdown_factor: 1,
    mean_coating_breakdown_factor: 1,
    final_coating_breakdown_factor: 1,
    design_life_years: 25,
    seawater_resistivity_ohm_m: 0.3,
    anode_type: 'stand_off',
    anode_net_mass_kg: 200,
    anode_length_m: 2,
    anode_equivalent_radius_m: 0.1076,
    anode_utilisation_factor: 0.9,
  },
  // Text for the generated tool lists (see mcp-server/catalog.js).
  catalog: {
    order: 3,
    instructions: {
      rank: 4,
      text: 'DNV-RP-B401 anode design',
    },
    label: {
      rank: 4,
      text: 'anodes',
      intro: 'size anodes',
    },
    page: {
      rank: 3,
      summary:
        'Sizes stand-off or flush-mounted aluminium anodes for submerged steel. The governing count is '
        + 'the largest required by mass, initial current or final current. Supply the current densities '
        + 'and coating breakdown factors. The defaults are 2,000 Ah/kg and 0.25 V for Al-Zn-In in '
        + 'ambient seawater at anode surface temperatures up to 30 °C, with a steel protective potential '
        + 'of &minus;0.80 V vs Ag/AgCl. You can supply the capacity and driving voltage from your edition. '
        + 'Elevated-temperature and sediment derating are outside scope.',
      basis: 'DNV-RP-B401 galvanic anode sizing with the 2010 depletion model',
      example:
        'Size stand-off aluminium anodes for 8,000 m&sup2; of bare surface on a steel structure using '
        + 'the 2010 B401 basis. Use initial, mean and final current densities of 200, 100 and 130 '
        + 'mA/m&sup2;, respectively, with all three coating breakdown factors equal to 1. Use a 25-year '
        + 'life, seawater resistivity of 0.30 &ohm;&middot;m, 200 kg net mass per anode, length 2.0 m, '
        + 'equivalent radius 0.1076 m and utilisation 0.9.',
    },
  },
};
