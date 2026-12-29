'use strict';

// Port of digitalmodel.wind_energy.costing.lcoe_fcr. Every price is a user input.
const { RefusedInput } = require('./common');

const HOURS = 8760;

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['capex_usd_per_kw', 'opex_usd_per_kw_yr', 'net_energy_mwh_per_mw_yr', 'fixed_charge_rate_percent'],
  properties: {
    capex_usd_per_kw: { type: 'number', minimum: 0, maximum: 100000, description: 'Whole [USD/kW]' },
    opex_usd_per_kw_yr: { type: 'number', minimum: 0, maximum: 10000, description: '[USD per kW per year]' },
    net_energy_mwh_per_mw_yr: { type: 'number', minimum: 1, maximum: HOURS, description: '[MWh per MW of rated power per year]' },
    fixed_charge_rate_percent: { type: 'number', minimum: 0, maximum: 100, description: '[percent of capital expenditure per year]' },
  },
};

function crossCheck() {
  return null;
}

const unitChecks = [
  {
    field: 'capex_usd_per_kw', unit: 'USD/kW', low: 500, high: 20000,
    basis: 'the six NREL 2024 reference projects run from about 2,000 to about 8,500 USD/kW',
    hint: 'A cost in million USD per MW must be multiplied by 1000.',
  },
  {
    field: 'opex_usd_per_kw_yr', unit: 'USD/kW per year', low: 5, high: 1000,
    basis: 'the NREL 2024 reference projects run from about 40 to about 140 USD/kW per year',
    hint: 'A cost in USD per MW must be divided by 1000.',
  },
  {
    field: 'net_energy_mwh_per_mw_yr', unit: 'MWh/MW per year', low: 500, high: 7000,
    basis: 'a net capacity factor of 6 to 80 percent',
    hint: 'A capacity factor in percent must be multiplied by 87.6 and an energy in GWh/MW by 1000.',
  },
  {
    field: 'fixed_charge_rate_percent', unit: 'percent', low: 1, high: 25,
    basis: 'recovery of capital over 20 to 30 years alone takes 3 to 5 percent a year, and 25 percent repays it in four years',
    hint: 'A rate given as a fraction must be multiplied by 100: 0.0676 is 6.76 percent.',
  },
];

function compute(args) {
  const energy = args.net_energy_mwh_per_mw_yr / 1000;
  const capital = (args.fixed_charge_rate_percent / 100) * args.capex_usd_per_kw;
  const lcoe = (capital + args.opex_usd_per_kw_yr) / energy;
  if (!Number.isFinite(lcoe)) {
    throw new RefusedInput('The levelised cost falls outside the numeric range of this screen');
  }
  return {
    result: {
      lcoe_usd_per_mwh: lcoe,
      capital_part_usd_per_mwh: capital / energy,
      operating_part_usd_per_mwh: args.opex_usd_per_kw_yr / energy,
      net_capacity_factor_percent: args.net_energy_mwh_per_mw_yr / HOURS * 100,
    },
    method: 'LCOE = (FCR × CapEx + OpEx) / (AEPnet / 1000), the fixed charge rate method. '
      + 'The net capacity factor is AEPnet / 8760 h.',
    references: ['NREL, Cost of Wind Energy Review: 2024 Edition, NREL/PR-5000-91775, slide 15 (method) and slide 7 (reference projects)'],
    citations: [{
      code_id: 'nrel-pr-5000-91775', publisher: 'NREL', revision: '2024', section: 'slide 15',
      url: 'https://www.osti.gov/biblio/2479271',
      note: 'Method and the six reference projects of slide 7 read in the report.',
    }],
    assumptions: [
      'All prices are the supplied values. The tool has no default prices and applies no inflation.',
      'The fixed charge rate carries the cost of capital, taxes, depreciation and project life. The result is real or nominal, as that rate is.',
      'Annual energy and operational expenditure are the same in every year.',
    ],
    validity_range: [
      'Cost of energy from the plant only. Subsidies, curtailment, developer profit and the sale price are not included, so the result is not a strike price.',
      'Tool limits are 0 to 100000 USD/kW, 0 to 10000 USD/kW per year, 1 to 8760 MWh/MW per year and a fixed charge rate of 0 to 100 percent.',
    ],
    warnings: [],
  };
}

module.exports = {
  name: 'wind_lcoe',
  title: 'Wind levelised cost of energy (fixed charge rate)',
  description: 'Wind LCOE (USD/MWh) by NREL fixed charge rate. No defaults, subsidies, curtailment or sale price.',
  inputSchema,
  crossCheck,
  compute,
  unitChecks,
  portedFrom: ['digitalmodel.wind_energy.costing.lcoe_fcr'],
  source: 'mcp-server/tools/wind-lcoe.js',
  links: {},
  evidence: {
    checked_against: {
      check_kind: 'published example',
      comparator: 'NREL, Cost of Wind Energy Review: 2024 Edition, NREL/PR-5000-91775, slide 7: the six reference projects print '
        + '42, 117, 181, 240, 174 and 80 USD/MWh, and a tool test reproduces each to the printed '
        + 'digit; worked again in this batch: 41.647, 116.597, 180.751, 240.241, 174.013 and 79.850 USD/MWh. Hand check of the '
        + 'tool example: (0.0676 x 5411 + 135) / 4.295 = 116.597 USD/MWh (review basis of the golden case).',
    },
    known_limits: [
      'Cost of energy from the plant only: subsidies, curtailment, developer profit and the sale price are left out, so the result is not a strike price.',
      'One real fixed charge rate stands for the financing over the whole life; the result is only as good as the rate, cost and net energy the user gives.',
      'No escalation, degradation or year-by-year cash flow: operating cost and net energy are taken as constant every year.',
    ],
  },
  example: { capex_usd_per_kw: 5411, opex_usd_per_kw_yr: 135, net_energy_mwh_per_mw_yr: 4295, fixed_charge_rate_percent: 6.76 },
  // Text for the generated tool lists (see mcp-server/catalog.js).
  catalog: {
    order: 18,
    label: {
      rank: 18,
      text: 'wind levelised cost',
      intro: 'calculate the levelised cost of wind energy',
    },
    page: {
      rank: 18,
      summary:
        'Levelised cost of wind energy in USD/MWh, with its capital and operating parts. Every price '
        + 'is an input and no default price is built in. Subsidies, curtailment and the sale price are '
        + 'not covered.',
      basis: 'Fixed charge rate method, NREL Cost of Wind Energy Review 2024',
      example:
        'What is the levelised cost of energy of a wind project with a capital cost of 5411 USD/kW, an '
        + 'operating cost of 135 USD/kW per year, net energy of 4295 MWh/MW per year and a real fixed '
        + 'charge rate of 6.76 percent?',
    },
  },
};
