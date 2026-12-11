'use strict';

// Sacrificial anode design to DNV-RP-B401 (aluminium anodes in seawater).
// Port of digitalmodel.cathodic_protection.anode_sizing.design_cp_system and
// the Table 10-7 resistance formulas in digitalmodel.cathodic_protection._kernels.

const { pyRound } = require('../numeric');
const { SITE, RefusedInput } = require('./common');

const HOURS_PER_YEAR = 8760.0;
const ANODE_DENSITY_ALZNI = 2750.0; // kg/m3, typical Al-Zn-In alloy; not tabulated in B401
const SHORT_FLUSH_COEFFICIENT = 0.315;
const LENGTH_RATIO = 4.0;

// Al-based anode in seawater at ambient temperature: capacity 2000 Ah/kg and
// design driving voltage 0.25 V in every supported edition; the table cited
// differs by edition.
const EDITIONS = {
  2005: {
    standard: 'DNV-RP-B401 (2005, with 2008 amendments)',
    capacity: 'dnv-rp-b401 2011 Table 10-6',
    voltage: 'dnv-rp-b401 2011 Table 10-6 with Sec. 5.4.1 (design protective potential)',
  },
  2010: {
    standard: 'DNV-RP-B401 (October 2010)',
    capacity: 'dnv-rp-b401 2011 Table 10-6',
    voltage: 'dnv-rp-b401 2011 Table 10-6 with Sec. 5.4.1 (design protective potential)',
  },
  2017: {
    standard: 'DNVGL-RP-B401 (June 2017)',
    capacity: 'dnv-rp-b401 2017-06 Table A-6',
    voltage: 'dnv-rp-b401 2017-06 Table A-6 with [5.4.1] (design protective potential)',
  },
  2021: {
    standard: 'DNV-RP-B401 (May 2021)',
    capacity: 'dnv-rp-b401 2021-05 Table 8-6',
    voltage: 'dnv-rp-b401 2021-05 Table 8-6 with [2.4.2] (design protective potential)',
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
    b401_edition: { enum: ['2005', '2010', '2017', '2021'], description: 'DNV-RP-B401 edition' },
    surface_area_m2: {
      type: 'number', minimum: 0.1, maximum: 1e6,
      description: 'Seawater-exposed steel area to protect [m2]. For a flanged joint: both flanges with their bolting',
    },
    initial_current_density_ma_m2: { type: 'number', minimum: 1, maximum: 1000, description: 'Design initial current density, bare steel [mA/m2]' },
    mean_current_density_ma_m2: { type: 'number', minimum: 1, maximum: 1000, description: 'Design mean current density, bare steel [mA/m2]' },
    final_current_density_ma_m2: { type: 'number', minimum: 1, maximum: 1000, description: 'Design final current density, bare steel [mA/m2]' },
    initial_coating_breakdown_factor: { type: 'number', minimum: 0, maximum: 1, description: 'Initial coating breakdown factor; 1 is bare steel' },
    mean_coating_breakdown_factor: { type: 'number', exclusiveMinimum: 0, maximum: 1, description: 'Mean coating breakdown factor; 1 is bare steel' },
    final_coating_breakdown_factor: { type: 'number', exclusiveMinimum: 0, maximum: 1, description: 'Final coating breakdown factor; 1 is bare steel' },
    design_life_years: { type: 'number', minimum: 1, maximum: 100, description: 'Design life [years]' },
    seawater_resistivity_ohm_m: { type: 'number', minimum: 0.1, maximum: 1.0, description: 'Seawater resistivity [ohm m]' },
    anode_type: { enum: ['stand_off', 'flush_mount'], description: 'Aluminium anode mounting' },
    anode_net_mass_kg: { type: 'number', minimum: 0.5, maximum: 2000, description: 'Net alloy mass of one anode [kg]' },
    anode_length_m: { type: 'number', minimum: 0.05, maximum: 5, description: 'Anode length [m]' },
    anode_utilisation_factor: { type: 'number', minimum: 0.5, maximum: 0.9, description: 'Anode utilisation factor for the anode shape' },
    anode_equivalent_radius_m: { type: ['number', 'null'], minimum: 0.01, maximum: 0.5, description: 'Stand-off only: radius [m]' },
    anode_width_m: { type: ['number', 'null'], minimum: 0.02, maximum: 1, description: 'Flush-mounted only: width [m]' },
    anode_thickness_m: { type: ['number', 'null'], minimum: 0.01, maximum: 0.5, description: 'Flush-mounted only: thickness [m]' },
  },
};

function given(value) {
  return value !== undefined && value !== null;
}

function crossCheck(args) {
  if (!(args.initial_coating_breakdown_factor <= args.mean_coating_breakdown_factor
    && args.mean_coating_breakdown_factor <= args.final_coating_breakdown_factor)) {
    return 'coating breakdown factors must not fall from initial to mean to final';
  }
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
  return null;
}

function equivalentRadiusFromMass(massKg, lengthM) {
  return Math.sqrt(massKg / (Math.PI * lengthM * ANODE_DENSITY_ALZNI));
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

function anodeResistance(type, L, r, rho, width, thickness) {
  if (type === 'flush_mount') {
    const w = given(width) ? width : 2.0 * r;
    const t = given(thickness) ? thickness : w;
    if (L >= LENGTH_RATIO * w && L >= LENGTH_RATIO * t) return rho / (2.0 * ((L + w) / 2.0));
    return shortFlush(rho, L * w);
  }
  return slenderStandoff(rho, L, r);
}

function governing(nMass, nInitial, nFinal) {
  const n = Math.max(nMass, nInitial, nFinal);
  if (nMass === n) return 'mass';
  if (nInitial === n) return 'initial';
  return 'final';
}

function compute(args) {
  const edition = EDITIONS[args.b401_edition];
  const L = args.anode_length_m;
  const mass = args.anode_net_mass_kg;
  const u = args.anode_utilisation_factor;
  const rho = args.seawater_resistivity_ohm_m;
  let radius;
  let fits;
  if (args.anode_type === 'stand_off') {
    radius = args.anode_equivalent_radius_m;
    fits = equivalentRadiusFromMass(mass, L) <= radius * 1.001;
  } else {
    radius = args.anode_width_m / 2.0;
    const volume = L * args.anode_width_m * args.anode_thickness_m;
    fits = mass <= volume * ANODE_DENSITY_ALZNI * 1.001;
  }
  if (!fits) throw new RefusedInput('anode_net_mass_kg is more aluminium alloy than the anode dimensions hold');

  const area = args.surface_area_m2;
  const demand = (densityMa, f) => area * (densityMa / 1000.0) * f;
  const iMean = demand(args.mean_current_density_ma_m2, args.mean_coating_breakdown_factor);
  const iInitial = demand(args.initial_current_density_ma_m2, args.initial_coating_breakdown_factor);
  const iFinal = demand(args.final_current_density_ma_m2, args.final_coating_breakdown_factor);

  const totalMass = (iMean * args.design_life_years * HOURS_PER_YEAR) / (CAPACITY_AH_KG * u);
  const nMass = Math.ceil(totalMass / mass);

  const rFresh = anodeResistance(args.anode_type, L, radius, rho, args.anode_width_m, args.anode_thickness_m);
  const iAnode = DRIVING_VOLTAGE_V / rFresh;
  const nInitial = Math.ceil(iInitial / iAnode);

  // Depleted anode (B401 Sec. 7.8): same length, a cylinder of the (1 - u) mass left.
  const rDepleted = equivalentRadiusFromMass((1.0 - u) * mass, L);
  const rFinal = anodeResistance(args.anode_type, L, rDepleted, rho);
  const iAnodeFinal = DRIVING_VOLTAGE_V / rFinal;
  const nFinal = Math.ceil(iFinal / iAnodeFinal);

  const n = Math.max(1, nMass, nInitial, nFinal);
  const assumptions = [
    'Aluminium-based anodes in seawater at ambient temperature.',
    'The depleted anode keeps its length and is a cylinder of the remaining alloy.',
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
      anode_capacity_ah_per_kg: CAPACITY_AH_KG,
      design_driving_voltage_v: DRIVING_VOLTAGE_V,
      standard: edition.standard,
    },
    method: 'Current demand I = A i f for the initial, mean and final phases; net mass from the mean demand, '
      + 'design life, capacity and utilisation; anode resistance and current output when new and when '
      + 'depleted. The count is the largest of the mass, initial and final cases.',
    references: [
      `${edition.standard}, design procedure (Sec. 7 in the 2005 and 2010 editions)`,
      `${edition.capacity} (anode capacity)`,
      `${edition.voltage} (design driving voltage)`,
    ],
    assumptions,
    validity_range: [
      'Galvanic anodes, stand-off or flush-mounted. Bracelet anodes, pipelines to DNV-RP-F103, buried steel '
        + 'and impressed current are not covered.',
      'Seawater resistivity 0.1 to 1.0 ohm m; utilisation factor 0.5 to 0.9 (input limits of this tool).',
    ],
    warnings: [],
  };
}

module.exports = {
  name: 'cathodic_protection_anode_design',
  title: 'Cathodic protection anode design (DNV-RP-B401)',
  description:
    'Size aluminium galvanic anodes (stand-off or flush-mounted) for submerged steel, including flanged '
    + 'joints, to DNV-RP-B401 (2005, 2010, 2017 or 2021 edition): initial, mean and final current demand, '
    + 'net anode mass, anode resistance (Table 10-7 forms) and the number of anodes, taken as the largest of '
    + 'the mass, initial-current and final-current cases. Current densities and breakdown factors are '
    + 'inputs, not looked up. For a flange, give the exposed area of both flanges and their bolting. This '
    + 'is not a flange strength or leak check. Show the notice in the result word for word.',
  inputSchema,
  crossCheck,
  compute,
  portedFrom: [
    'digitalmodel.cathodic_protection.anode_sizing.design_cp_system',
    'digitalmodel.cathodic_protection.b401_tables.anode_capacity',
    'digitalmodel.cathodic_protection.b401_tables.design_driving_voltage',
    'digitalmodel.cathodic_protection.dnv_rp_b401.equivalent_radius_from_mass',
  ],
  source: 'mcp-server/tools/anode-design.js',
  links: { standards_page: `${SITE}/standards/dnv-rp-b401-cathodic-protection.html` },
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
};
