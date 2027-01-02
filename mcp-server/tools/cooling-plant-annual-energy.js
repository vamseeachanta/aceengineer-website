'use strict';

// Annual energy and water of a data-center cooling plant: air-cooled or water-cooled chillers, with or without an economizer.
// Port of digitalmodel.power.datacenter.cooling_plant_annual.cooling_plant_annual_energy (#8052 and #8055, part of
// digitalmodel#8045), with the same order of arithmetic. Every approach, efficiency, auxiliary ratio and water property is
// a caller input: no default values and no manufacturer curves are held.

const KELVIN_OFFSET = 273.15;
const SECONDS_PER_HOUR = 3600.0;
const HOURS_PER_YEAR = 8760.0;
const HOURS_PER_LEAP_YEAR = 8784.0;
const PLANTS = ['air_cooled', 'air_cooled_economizer', 'water_cooled', 'water_cooled_economizer'];
const MAX_BINS = 200;

const REFERENCES = [
  'Chiller COP: reversed-Carnot COP times a second-law efficiency supplied as an input (thermodynamics closed form, '
    + 'no manufacturer curve).',
  'Cooling tower make-up: evaporation + drift + blowdown mass balance with cycles of concentration, B = E/(C-1) - D.',
  'Partial PUE (cooling): The Green Grid partial PUE; PUE per ISO/IEC 30134-2.',
  'WUE: The Green Grid White Paper 35; ISO/IEC 30134-9 (site water / IT energy).',
];

const NOT_ESTABLISHED = [
  'ASHRAE 90.4 mechanical load component compliance: the limit values are not held in this repository.',
  'Chiller capacity derating at high ambient: no manufacturer data supplied.',
  'Humidification, adiabatic assist and other site water uses: not modelled.',
];

const num = (minimum, maximum, title, description) => ({ type: 'number', minimum, maximum, title, description });
const pos = (maximum, title, description) => ({ type: 'number', exclusiveMinimum: 0, maximum, title, description });
const temperature = (title, description) => num(-60, 60, title, description);
const kelvin = (title, description) => num(0, 50, title, description);

const binSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['hours', 'dry_bulb_c', 'wet_bulb_c'],
  properties: {
    hours: num(0, HOURS_PER_LEAP_YEAR, 'Hours in the bin [h]', 'Hours at this coincident dry bulb and wet bulb [h]'),
    dry_bulb_c: temperature('Dry bulb [degC]', 'Dry-bulb temperature of the bin [degC]'),
    wet_bulb_c: temperature('Wet bulb [degC]', 'Coincident wet-bulb temperature, at most the dry bulb [degC]'),
  },
};

const PROPERTIES = {
  weather_bins: {
    type: 'array', minItems: 1, maxItems: MAX_BINS, items: binSchema, title: 'Weather bins',
    description: 'Hours at coincident dry and wet bulb from a public weather file; totals over 0 h and at most 8784 h',
  },
  it_load_kw: pos(1e6, 'IT load [kW]', 'Constant IT load, all of it heat to the cooling plant [kW]'),
  plant: { enum: PLANTS, title: 'Plant type', description: 'Chiller plant type; economizer plants have a series economizer on the return water' },
  chw_supply_c: temperature('CHW supply [degC]', 'Chilled-water supply temperature [degC]'),
  chw_return_c: temperature('CHW return [degC]', 'Chilled-water return temperature, above the supply [degC]'),
  evaporator_approach_k: kelvin('Evaporator approach [K]', 'Chilled-water supply minus evaporating temperature [K]'),
  air_cooled_condenser_approach_k: kelvin('Air condenser approach [K]', 'Condensing temperature minus dry bulb, air-cooled [K]'),
  water_cooled_condenser_approach_k: kelvin('Water condenser approach [K]', 'Condensing temperature minus condenser water leaving, water-cooled [K]'),
  tower_approach_k: kelvin('Tower approach [K]', 'Condenser water supply minus wet bulb [K]'),
  condenser_water_range_k: pos(50, 'Condenser water range [K]', 'Condenser water temperature rise [K]'),
  economizer_approach_k: kelvin('Economizer approach [K]', 'Economizer fluid minus dry bulb (air) or minus tower water (water) [K]'),
  minimum_lift_k: pos(100, 'Minimum lift [K]', 'Chiller minimum lift held by head pressure control [K]'),
  carnot_efficiency: { type: 'number', exclusiveMinimum: 0, maximum: 1, title: 'Second-law efficiency [-]', description: 'Chiller COP over reversed-Carnot COP, from your chiller data [-]' },
  chw_pump_kw_per_kw: num(0, 1, 'CHW pump ratio [kW/kW]', 'Chilled-water pump power per kW of IT load [kW/kW]'),
  heat_rejection_kw_per_kw: num(0, 1, 'Heat rejection ratio [kW/kW]', 'Fan and condenser-water pump power per kW of heat rejected [kW/kW]'),
  installed_cooling_capacity_kw: pos(1e7, 'Installed capacity [kW]', 'Installed chiller cooling capacity [kW]'),
  cycles_of_concentration: { type: 'number', exclusiveMinimum: 1, maximum: 100, title: 'Cycles of concentration [-]', description: 'Tower cycles of concentration, above 1 [-]' },
  drift_fraction: { type: 'number', minimum: 0, exclusiveMaximum: 1, title: 'Drift fraction [-]', description: 'Drift as a fraction of circulating water [-]' },
  latent_heat_kj_per_kg: pos(5000, 'Latent heat [kJ/kg]', 'Latent heat of evaporation of water, from your property source [kJ/kg]'),
  water_specific_heat_kj_per_kgk: pos(10, 'Water specific heat [kJ/(kg K)]', 'Specific heat of the condenser water [kJ/(kg K)]'),
  water_density_kg_per_m3: pos(2000, 'Water density [kg/m3]', 'Density of the make-up water [kg/m3]'),
};

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: Object.keys(PROPERTIES),
  properties: PROPERTIES,
};

function crossCheck(a) {
  let total = 0.0;
  for (const [i, b] of a.weather_bins.entries()) {
    if (b.wet_bulb_c > b.dry_bulb_c) {
      return `weather_bins.${i}.wet_bulb_c: ${b.wet_bulb_c} exceeds dry_bulb_c ${b.dry_bulb_c}`;
    }
    total += b.hours;
  }
  if (total <= 0.0 || total > HOURS_PER_LEAP_YEAR) {
    return `weather_bins: hours must total more than 0 and at most ${HOURS_PER_LEAP_YEAR}, got ${total}`;
  }
  if (a.chw_return_c <= a.chw_supply_c) return `chw_return_c: ${a.chw_return_c} must exceed chw_supply_c ${a.chw_supply_c}`;
  return null;
}

function compute(a) {
  const q = a.it_load_kw;
  const chws = a.chw_supply_c;
  const chwr = a.chw_return_c;
  const cwRange = a.condenser_water_range_k;
  const minLift = a.minimum_lift_k;
  const eta = a.carnot_efficiency;
  const pump = a.chw_pump_kw_per_kw;
  const rej = a.heat_rejection_kw_per_kw;
  const cap = a.installed_cooling_capacity_kw;
  const coc = a.cycles_of_concentration;
  const drift = a.drift_fraction;
  const hfg = a.latent_heat_kj_per_kg;
  const cp = a.water_specific_heat_kj_per_kgk;
  const rho = a.water_density_kg_per_m3;

  const waterCooled = a.plant.startsWith('water_cooled');
  const economizer = a.plant.endsWith('economizer');
  const tEvap = chws - a.evaporator_approach_k;
  const tEvapK = tEvap + KELVIN_OFFSET;

  let compKwh = 0.0;
  let auxKwh = 0.0;
  let evapKg = 0.0;
  let driftKg = 0.0;
  let blowKg = 0.0;
  let fullH = 0.0;
  let partialH = 0.0;
  let totalH = 0.0;
  let peak = null;
  let blowdownClipped = false;

  for (const { hours, dry_bulb_c: db, wet_bulb_c: wb } of a.weather_bins) {
    totalH += hours;
    let tCond;
    let tEcon;
    if (waterCooled) {
      tCond = wb + a.tower_approach_k + cwRange + a.water_cooled_condenser_approach_k;
      tEcon = wb + a.tower_approach_k + a.economizer_approach_k;
    } else {
      tCond = db + a.air_cooled_condenser_approach_k;
      tEcon = db + a.economizer_approach_k;
    }
    const lift = Math.max(tCond - tEvap, minLift);
    const cop = eta * tEvapK / lift;
    let f = 0.0;
    if (economizer) f = Math.min(Math.max((chwr - tEcon) / (chwr - chws), 0.0), 1.0);
    if (f >= 1.0) fullH += hours;
    else if (f > 0.0) partialH += hours;
    const w = (1.0 - f) * q / cop;
    const qRej = q + w;
    const pAux = pump * q + rej * qRej;
    compKwh += w * hours;
    auxKwh += pAux * hours;
    if (waterCooled) {
      const e = qRej * SECONDS_PER_HOUR / hfg * hours;
      const d = drift * qRej * SECONDS_PER_HOUR / (cp * cwRange) * hours;
      let b = e / (coc - 1.0) - d;
      if (b < 0.0) {
        blowdownClipped = true;
        b = 0.0;
      }
      evapKg += e;
      driftKg += d;
      blowKg += b;
    }
    const power = w + pAux;
    if (hours > 0.0 && (peak === null || power > peak.cooling_power_kw)) {
      peak = { dry_bulb_c: db, wet_bulb_c: wb, cop, economizer_fraction: f, cooling_power_kw: power };
    }
  }

  const itKwh = q * totalH;
  const coolKwh = compKwh + auxKwh;
  const waterM3 = (evapKg + driftKg + blowKg) / rho;

  const warnings = [];
  if (Math.abs(totalH - HOURS_PER_YEAR) > 1e-9 && Math.abs(totalH - HOURS_PER_LEAP_YEAR) > 1e-9) {
    warnings.push(`weather bins cover ${totalH} h, not a full year of 8760 h: annual totals are for the hours given`);
  }
  const margin = cap - q;
  if (margin < 0.0) warnings.push(`installed cooling capacity ${cap} kW is below the IT load ${q} kW`);
  if (blowdownClipped) {
    warnings.push('drift exceeds E/(C-1) in some bins: blowdown set to zero, make-up is evaporation plus drift there');
  }
  if (waterCooled) {
    warnings.push('evaporation assumes all rejected heat leaves as latent heat: an upper bound for screening');
  }

  return {
    result: {
      plant: a.plant,
      total_hours: totalH,
      annual_it_energy_mwh: itKwh / 1000.0,
      annual_cooling_energy_mwh: coolKwh / 1000.0,
      compressor_energy_mwh: compKwh / 1000.0,
      auxiliary_energy_mwh: auxKwh / 1000.0,
      partial_pue_cooling: (itKwh + coolKwh) / itKwh,
      annual_water_m3: waterM3,
      evaporation_m3: evapKg / rho,
      drift_m3: driftKg / rho,
      blowdown_m3: blowKg / rho,
      wue_l_per_kwh: waterM3 * 1000.0 / itKwh,
      full_free_cooling_hours: fullH,
      partial_free_cooling_hours: partialH,
      peak,
      capacity_check: {
        installed_kw: cap,
        required_kw: q,
        margin_kw: margin,
        passes: margin >= 0.0,
        criterion: 'installed chiller capacity >= IT heat load (no ambient derating)',
      },
      not_established: [...NOT_ESTABLISHED],
    },
    method: 'Per weather bin: evaporating temperature T_e = CHW supply - evaporator approach. Condensing temperature = dry bulb '
      + '+ air condenser approach (air-cooled) or wet bulb + tower approach + range + water condenser approach (water-cooled). '
      + 'Lift L = max(T_cond - T_e, minimum lift); COP = second-law efficiency x (T_e + 273.15) / L. A series economizer on the '
      + 'return water carries f = clamp((CHW return - T_econ) / (CHW return - CHW supply), 0, 1) of the load, with T_econ = dry '
      + 'bulb + economizer approach (air) or wet bulb + tower approach + economizer approach (water). Compressor power '
      + 'W = (1 - f) Q / COP; heat rejected Q_rej = Q + W; auxiliary power = CHW pump ratio x Q + heat rejection ratio x Q_rej. '
      + 'Tower water: evaporation E = Q_rej / h_fg, circulating flow M = Q_rej / (c_p x range), drift D = drift fraction x M, '
      + 'blowdown B = E / (C - 1) - D (not below 0). Partial PUE = (E_IT + E_cooling) / E_IT; WUE = make-up water [L] / IT energy [kWh].',
    references: [...REFERENCES],
    citations: [{
      code_id: 'ISO/IEC 30134-2 and 30134-9', publisher: 'ISO/IEC', revision: 'not established',
      section: 'PUE (30134-2) and WUE (30134-9) definitions',
      note: 'Metric definitions as named by digitalmodel power.datacenter.cooling_plant_annual (#8052); no limit values.',
    }],
    assumptions: [
      'Constant IT load over the year; all IT power becomes heat to the cooling plant.',
      'Chiller COP from a constant second-law efficiency; no part-load or manufacturer curve.',
      'Evaporation takes all rejected heat as latent heat (an upper bound); only tower make-up water is counted.',
    ],
    validity_range: [
      'Screening comparison of plant types over binned weather; not a design of a specific plant.',
      `Up to ${MAX_BINS} weather bins totalling more than 0 h and at most 8784 h.`,
      'Every approach, efficiency, auxiliary ratio and water property comes from the caller with its source.',
    ],
    warnings,
  };
}

// Synthetic hand-check case (assumed inputs, from digitalmodel tests/power/datacenter/test_cooling_plant_annual.py):
// 1000 kW for 1000 h at 30 degC dry bulb and 20 degC wet bulb, water-cooled. T_cond = 20 + 4 + 5 + 2 = 31 degC, lift 21 K,
// COP = 0.5 x 283.15 / 21 = 6.7417, W = 148.33 kW.
const EXAMPLE = {
  weather_bins: [{ hours: 1000, dry_bulb_c: 30, wet_bulb_c: 20 }],
  it_load_kw: 1000,
  plant: 'water_cooled',
  chw_supply_c: 15,
  chw_return_c: 25,
  evaporator_approach_k: 5,
  air_cooled_condenser_approach_k: 15,
  water_cooled_condenser_approach_k: 2,
  tower_approach_k: 4,
  condenser_water_range_k: 5,
  economizer_approach_k: 2,
  minimum_lift_k: 15,
  carnot_efficiency: 0.5,
  chw_pump_kw_per_kw: 0.02,
  heat_rejection_kw_per_kw: 0.03,
  installed_cooling_capacity_kw: 1200,
  cycles_of_concentration: 4,
  drift_fraction: 0.0005,
  latent_heat_kj_per_kg: 2450,
  water_specific_heat_kj_per_kgk: 4.18,
  water_density_kg_per_m3: 1000,
};

module.exports = {
  name: 'cooling_plant_annual_energy',
  title: 'Data-center cooling plant annual energy and water',
  description: 'Annual cooling energy, partial PUE, tower water and WUE of air- or water-cooled chillers, with or without economizer, from binned weather.',
  inputSchema,
  crossCheck,
  compute,
  portedFrom: ['digitalmodel.power.datacenter.cooling_plant_annual.cooling_plant_annual_energy'],
  source: 'mcp-server/tools/cooling-plant-annual-energy.js',
  links: {},
  example: EXAMPLE,
  catalog: {
    label: { text: 'data-center cooling plant annual energy and water', intro: 'compare air-cooled, water-cooled and economizer cooling energy and water' },
    page: {
      summary: 'Annual compressor and auxiliary energy, partial PUE for cooling, free-cooling hours, peak cooling power, '
        + 'cooling tower evaporation, drift and blowdown, and WUE of a data-center chiller plant, from binned dry-bulb and '
        + 'wet-bulb hours and the approaches, second-law efficiency and auxiliary ratios the caller supplies.',
      basis: 'Reversed-Carnot COP times a second-law efficiency, tower mass balance with cycles of concentration, '
        + 'The Green Grid partial PUE and WUE, as ported by digitalmodel',
      example: 'A 1000 kW data hall runs 1000 h at 30 degC dry bulb and 20 degC wet bulb on water-cooled chillers with '
        + '15/25 degC chilled water. What are the cooling energy, partial PUE and tower make-up water?',
    },
  },
};
