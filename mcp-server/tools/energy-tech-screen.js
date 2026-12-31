'use strict';

// Levelised cost of energy of one generation technology from the caller's costs, with a capacity-factor and WACC band.
// Port of digitalmodel.economics.energy_tech_screen.energy_tech_screen (#8081, part of digitalmodel#8068), with the same
// order of arithmetic:
//   CRF = i (1 + i)^n / ((1 + i)^n - 1) (1/n at i = 0);  E = 8760 CF / 1000 [MWh/kW yr]
//   LCOE = CRF capex / E + fixed O&M / E + variable O&M + fuel [USD/MWh]
// No cost data is held: every cost, the capacity factor, the cost of capital and the life are inputs.
const { RefusedInput } = require('./common');

const HOURS_PER_YEAR = 8760;
const NOT_ESTABLISHED = 'not established';

const SCREENING_NOTICE = 'Screening estimate: an annualised levelised cost from the caller\'s own cost '
  + 'inputs. It is not a project cost estimate, a bid price or financial advice, '
  + 'and it carries no degradation, tax, inflation or grid charges.';

const trlNote = trl => 'not established: a cost or contingency adjustment for technology readiness '
  + `level ${trl} is not established here. Missing evidence: a published mapping `
  + 'from readiness level to capital-cost contingency for this technology. The '
  + 'level is reported as given by the caller, on the DOE technology-readiness '
  + 'definitions the caller cites.';

const REFERENCES = [
  'Capital recovery factor CRF = i (1 + i)^n / ((1 + i)^n - 1) and the fixed-charge-rate levelised cost, as '
    + 'digitalmodel economics.energy_tech_screen and wind_energy.costing.lcoe_fcr',
  'Cost, capacity factor, cost of capital and life: caller supplied with their source (no NREL ATB or EIA values held)',
];

const cf = { type: 'number', exclusiveMinimum: 0, maximum: 1 };
const rate = { type: 'number', minimum: 0 };
const pair = items => ({ type: 'array', minItems: 2, items, description: '[-]' });
const usd = description => ({ type: 'number', minimum: 0, description });

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['technology', 'capacity_factor', 'capex_usd_per_kw', 'fixed_om_usd_per_kw_yr', 'variable_om_usd_per_mwh',
    'fuel_usd_per_mwh', 'wacc', 'life_years'],
  properties: {
    technology: { type: 'string', maxLength: 80 },
    capacity_factor: { ...cf, description: '[-]' },
    capex_usd_per_kw: usd('[USD/kW]'),
    fixed_om_usd_per_kw_yr: usd('[USD/kW-yr]'),
    variable_om_usd_per_mwh: usd('[USD/MWh]'),
    fuel_usd_per_mwh: usd('[USD/MWh]'),
    wacc: { ...rate, description: '[-]' },
    life_years: { type: 'number', exclusiveMinimum: 0, description: '[yr]' },
    trl: { type: 'integer', minimum: 1, maximum: 9, description: '[-]' },
    cost_basis: { type: 'string', maxLength: 300 },
    capacity_factor_range: pair(cf),
    wacc_range: pair(rate),
  },
};

function crossCheck(a) {
  if (!a.technology.trim()) return 'technology: name the technology being screened';
  for (const key of ['capacity_factor_range', 'wacc_range']) {
    if (a[key] && a[key].length !== 2) return `${key}: give two values, low and high`;
  }
  return null;
}

// digitalmodel capital_recovery_factor.
function crf(i, n) {
  if (i === 0) return 1.0 / n;
  const growth = (1.0 + i) ** n;
  return (i * growth) / (growth - 1.0);
}

function screen(a, capacityFactor, wacc) {
  const factor = crf(wacc, a.life_years);
  const energy = (HOURS_PER_YEAR * capacityFactor) / 1000.0;
  const components = {
    capital: (factor * a.capex_usd_per_kw) / energy,
    fixed_om: a.fixed_om_usd_per_kw_yr / energy,
    variable_om: a.variable_om_usd_per_mwh,
    fuel: a.fuel_usd_per_mwh,
  };
  if (!Number.isFinite(factor) || !Number.isFinite(components.capital)) {
    throw new RefusedInput('wacc: the capital recovery factor is not finite for this cost of capital and life');
  }
  const lcoe = Object.values(components).reduce((s, x) => s + x, 0);
  return { capital_recovery_factor: factor, annual_energy_mwh_per_kw: energy, components_usd_per_mwh: components,
    lcoe_usd_per_mwh: lcoe };
}

function compute(a) {
  const reference = screen(a, a.capacity_factor, a.wacc);
  const sensitivity = {};
  if (a.capacity_factor_range) {
    const [low, high] = a.capacity_factor_range;
    sensitivity.capacity_factor = [low, a.capacity_factor, high]
      .map(x => ({ capacity_factor: x, lcoe_usd_per_mwh: screen(a, x, a.wacc).lcoe_usd_per_mwh }));
  }
  if (a.wacc_range) {
    const [low, high] = a.wacc_range;
    sensitivity.wacc = [low, a.wacc, high]
      .map(x => ({ wacc: x, lcoe_usd_per_mwh: screen(a, a.capacity_factor, x).lcoe_usd_per_mwh }));
  }
  const every = [reference.lcoe_usd_per_mwh, ...Object.values(sensitivity).flatMap(rows => rows.map(r => r.lcoe_usd_per_mwh))];
  const trl = a.trl ?? null;
  const warnings = [];
  if (!a.cost_basis) warnings.push('cost_basis not given: the cost source is not established; cite the cost source and its retrieval date');
  warnings.push('real, before tax, constant annual energy: degradation, tax, depreciation, inflation, grid charges '
    + 'and end-of-life cost are outside this screen');

  return {
    result: {
      technology: a.technology.trim(),
      capacity_factor: a.capacity_factor,
      wacc: a.wacc,
      life_years: a.life_years,
      ...reference,
      sensitivity,
      lcoe_band_usd_per_mwh: { low: Math.min(...every), high: Math.max(...every) },
      cost_basis: a.cost_basis ? a.cost_basis : NOT_ESTABLISHED,
      trl,
      trl_risk_note: trl !== null ? trlNote(trl) : 'not established: no technology readiness level was given.',
    },
    method: 'Annualised levelised cost: LCOE = (CRF x capex + fixed O&M) / (8760 x CF / 1000) + variable O&M + fuel, '
      + 'CRF = i(1+i)^n/((1+i)^n-1), 1/n at i = 0. Real, before tax, no degradation. Each sensitivity row repeats the '
      + 'screen at one capacity factor or one cost of capital; the band spans the reference and every row. '
      + SCREENING_NOTICE,
    references: [...REFERENCES],
    assumptions: [
      'Every cost, the capacity factor, the cost of capital and the life are the supplied values; none is held by the tool.',
      'Annual energy and operating costs are the same in every year of the life.',
    ],
    validity_range: [
      'Screening of the levelised cost of one technology; not a project cost estimate, a bid price or financial advice.',
      'Technology readiness is echoed, not scored: no readiness-to-contingency mapping is established.',
    ],
    warnings,
  };
}

// Hand-check case of the digitalmodel #8068 engine test: CRF 0.0805864, 3.504 MWh/kW yr, 30.706 USD/MWh.
const EXAMPLE = {
  technology: 'onshore wind (synthetic)',
  capacity_factor: 0.4,
  capex_usd_per_kw: 1000,
  fixed_om_usd_per_kw_yr: 20,
  variable_om_usd_per_mwh: 2,
  fuel_usd_per_mwh: 0,
  wacc: 0.07,
  life_years: 30,
};

module.exports = {
  name: 'energy_tech_screen',
  listTitle: 'Energy cost',
  title: 'Energy technology levelised cost screen (CRF, LCOE band)',
  description: 'LCOE from your capex, O&M, fuel, capacity factor, WACC and life; no cost data held.',
  inputSchema,
  crossCheck,
  compute,
  portedFrom: ['digitalmodel.economics.energy_tech_screen.energy_tech_screen'],
  source: 'mcp-server/tools/energy-tech-screen.js',
  links: {},
  example: EXAMPLE,
  evidence: {
    checked_against: {
      check_kind: 'independent code',
      comparator: 'digitalmodel economics.energy_tech_screen.energy_tech_screen at adc01c81 (5 parity cases, equal on every parity value), '
        + 'and a hand check of the tool example: CRF = 0.07 x 1.07^30 / (1.07^30 - 1) = 0.0805864, energy 0.40 x 8760 / 1000 = '
        + '3.504 MWh/kW-yr, capital 1000 x 0.0805864 / 3.504 = 22.9984, fixed O&M 20 / 3.504 = 5.7078, variable O&M 2, fuel 0, '
        + 'LCOE 30.7062 USD/MWh, the value pinned in the digitalmodel MCP contract table.',
    },
    known_limits: [
      'No published LCOE reference case is compared: the check is of the equations, not of the cost basis (digitalmodel#8068).',
      'Real, before-tax levelised cost: tax, inflation, degradation, grid and interconnection charges are not included.',
      'Annual energy and operating costs are the same in every year; construction time, decommissioning and residual value are not modelled.',
      'Technology readiness is echoed, not scored: no readiness-to-contingency mapping is established.',
    ],
  },
  catalog: {
    label: { text: 'levelised cost of energy of a generation technology', intro: 'screen what a megawatt-hour costs over a plant life' },
    page: {
      summary: 'Capital recovery factor, annual energy per kW, the capital, fixed O&M, variable O&M and fuel parts of the '
        + 'levelised cost of energy, and a band from capacity-factor and cost-of-capital sensitivity rows, all from the '
        + 'costs the caller supplies.',
      basis: 'fixed-charge-rate levelised cost with the capital recovery factor of the caller\'s cost of capital and life, as ported by digitalmodel',
      example: 'A synthetic onshore wind plant costs 1000 USD per kW, 20 USD per kW-yr fixed O&M and 2 USD/MWh variable '
        + 'O&M with a fuel cost of 0 USD/MWh, at a capacity factor of 0.4, a real WACC of 0.07 and a 30-year life. What is the levelised cost of energy?',
    },
  },
};
