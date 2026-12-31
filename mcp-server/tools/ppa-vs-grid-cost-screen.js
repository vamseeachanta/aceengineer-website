'use strict';

// Power purchase agreement against grid supply: levelised escalating contract and grid price, the premium over grid,
// the hourly carbon-free match and avoided t CO2e, all from the caller's prices, shapes and emission factor.
// Port of digitalmodel.economics.ppa_vs_grid_screen.ppa_vs_grid_cost_screen (#8093, part of digitalmodel#8068):
//   P_t = P_1 (1 + g)^(t - 1);  L = sum(P_t / (1 + r)^t) / sum(1 / (1 + r)^t), t = 1 .. N
//   match % = 100 sum(min(load_h, cfe_h)) / sum(load_h);  avoided = matched MWh x emission factor
// No price or emission data is held. The basis-risk band is not established (it needs node and hub price series).
const { RefusedInput } = require('./common');

const NOT_ESTABLISHED = 'not established';
const MAX_HOURS = 8784;
const SCREENING_NOTICE = 'Screening estimate from the caller\'s own prices and shapes. It is not a '
  + 'contract valuation, a bid price or financial advice.';
const BASIS_RISK_NOTE = 'not established: a basis-risk band needs hourly node and hub price series '
  + 'for the contract\'s settlement points, which this screen does not read.';

const REFERENCES = [
  'Levelised price of an escalating contract with equal energy each year, end-of-year discounting at the caller\'s '
    + 'real rate, as digitalmodel economics.ppa_vs_grid_screen',
  'Prices, shapes and emission factor: caller supplied with their source (no EIA, ISO or EPA eGRID values held)',
];

const shape = { type: 'array', minItems: 1, items: { type: 'number', minimum: 0 }, description: '[MWh]' };
const pct = { type: 'number', exclusiveMinimum: -100, maximum: 100, description: '[%]' };

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['contract_price_per_mwh', 'term_years', 'escalation_pct', 'load_shape_mwh', 'region',
    'carbon_free_shape_mwh', 'discount_rate'],
  properties: {
    contract_price_per_mwh: { type: 'number', minimum: 0, description: '[USD/MWh]' },
    term_years: { type: 'integer', minimum: 1, maximum: 60, description: '[yr]' },
    escalation_pct: pct,
    load_shape_mwh: shape,
    region: { type: 'string', maxLength: 80 },
    carbon_free_shape_mwh: shape,
    discount_rate: { type: 'number', minimum: 0, description: '[-]' },
    grid_price_per_mwh: { type: 'number', minimum: 0, description: '[USD/MWh]' },
    grid_escalation_pct: pct,
    emission_factor_t_per_mwh: { type: 'number', minimum: 0, description: '[t CO2e/MWh]' },
    price_basis: { type: 'string' },
    emission_basis: { type: 'string' },
  },
};

function crossCheck(a) {
  for (const key of ['region', 'price_basis', 'emission_basis']) {
    if (a[key] !== undefined && !a[key].trim()) return `${key}: must be non-empty text`;
    if (a[key] !== undefined && a[key].length > 300) return `${key}: at most 300 characters`;
  }
  if (a.load_shape_mwh.length > MAX_HOURS) return `load_shape_mwh: at most ${MAX_HOURS} hourly values`;
  if (a.load_shape_mwh.length !== a.carbon_free_shape_mwh.length) {
    return `carbon_free_shape_mwh: give one value per hour of load_shape_mwh (${a.load_shape_mwh.length})`;
  }
  if (!(a.load_shape_mwh.reduce((s, x) => s + x, 0) > 0)) return 'load_shape_mwh: must have a total above zero';
  return null;
}

// digitalmodel levelised_escalating_price.
function levelised(price, term, escalationPct, rate) {
  const growth = escalationPct / 100.0;
  let num = 0;
  let den = 0;
  for (let t = 1; t <= term; t += 1) {
    const discount = (1.0 + rate) ** -t;
    num += price * (1.0 + growth) ** (t - 1.0) * discount;
    den += discount;
  }
  const value = num / den;
  if (!Number.isFinite(value)) throw new RefusedInput('discount_rate: the levelised price is not finite for this rate and term');
  return value;
}

function compute(a) {
  const contract = levelised(a.contract_price_per_mwh, a.term_years, a.escalation_pct, a.discount_rate);
  const grid = a.grid_price_per_mwh === undefined ? null
    : levelised(a.grid_price_per_mwh, a.term_years, a.grid_escalation_pct ?? 0, a.discount_rate);
  const load = a.load_shape_mwh.reduce((s, x) => s + x, 0);
  const matched = a.load_shape_mwh.reduce((s, x, h) => s + Math.min(x, a.carbon_free_shape_mwh[h]), 0);
  const avoided = a.emission_factor_t_per_mwh === undefined ? null : matched * a.emission_factor_t_per_mwh;
  const warnings = [];
  if (!a.price_basis) warnings.push('price_basis not given: the price source is not established; cite it with its retrieval date');
  if (avoided !== null && !a.emission_basis) {
    warnings.push('emission_basis not given: the emission factor source is not established; cite it with its retrieval date');
  }
  warnings.push('basis-risk band not established: it needs hourly node and hub price series for the settlement points');

  return {
    result: {
      region: a.region.trim(),
      levelised_contract_usd_per_mwh: contract,
      levelised_grid_usd_per_mwh: grid,
      premium_over_grid_usd_per_mwh: grid === null ? null : contract - grid,
      load_mwh: load,
      matched_mwh: matched,
      match_pct: (100.0 * matched) / load,
      avoided_tco2e: avoided,
      basis_risk_band: BASIS_RISK_NOTE,
      price_basis: a.price_basis ? a.price_basis.trim() : NOT_ESTABLISHED,
      emission_basis: a.emission_basis ? a.emission_basis.trim() : NOT_ESTABLISHED,
    },
    method: 'Levelised price of a contract escalating each year with equal energy each year: P_t = P_1 (1 + g)^(t - 1) '
      + 'and L = sum(P_t / (1 + r)^t) / sum(1 / (1 + r)^t) for t = 1 to N, end-of-year discounting at the real rate r; '
      + 'the grid price is levelised the same way. Hourly carbon-free match = 100 sum(min(load, carbon-free supply)) / '
      + 'sum(load) over the hours given; avoided t CO2e = matched MWh x the emission factor. ' + SCREENING_NOTICE,
    references: [...REFERENCES],
    assumptions: [
      'Equal contract energy in every year of the term; the hourly shapes cover the period the avoided emissions are for.',
      'Every price, shape and emission factor is the supplied value; none is held by the tool.',
    ],
    validity_range: [
      'Screening of a contract against grid supply; not a contract valuation, a bid price or financial advice.',
      `Up to ${MAX_HOURS} hourly values per shape and a term of 1 to 60 whole years.`,
    ],
    warnings,
  };
}

// Hand check of the digitalmodel #8068 engine test: 50, 51, 52.02 USD/MWh at 7 %, 133.7382 / 2.624316 = 50.961 USD/MWh.
const EXAMPLE = {
  contract_price_per_mwh: 50,
  term_years: 3,
  escalation_pct: 2,
  load_shape_mwh: [10, 10, 10, 10],
  region: 'synthetic region',
  carbon_free_shape_mwh: [0, 5, 10, 20],
  discount_rate: 0.07,
  grid_price_per_mwh: 55,
  emission_factor_t_per_mwh: 0.4,
};

module.exports = {
  name: 'ppa_vs_grid_cost_screen',
  title: 'PPA against grid cost screen (levelised price, hourly CFE match)',
  listTitle: 'PPA against grid cost',
  description: 'Levelised PPA and grid price, hourly carbon-free match and avoided t CO2e from your prices and shapes; no price data held.',
  inputSchema,
  crossCheck,
  compute,
  portedFrom: ['digitalmodel.economics.ppa_vs_grid_screen.ppa_vs_grid_cost_screen'],
  source: 'mcp-server/tools/ppa-vs-grid-cost-screen.js',
  links: {},
  example: EXAMPLE,
  evidence: {
    checked_against: {
      check_kind: 'hand calculation only',
      comparator: 'The tool example (3-year contract at 50 USD/MWh escalating 2 %, discount rate 7 %, four hours of 10 MWh load '
        + 'against 0, 5, 10 and 20 MWh carbon-free supply, grid 55 USD/MWh, 0.4 t/MWh), worked by hand: prices 50, 51, '
        + '52.02 USD/MWh, discount factors 0.934579, 0.873439, 0.816298, levelised 133.7382 / 2.624316 = 50.961 USD/MWh; '
        + 'hourly match min(load, supply) = 0 + 5 + 10 + 10 = 25 of 40 MWh = 62.5 %, 25 x 0.4 = 10 t CO2e. The tool values. '
        + 'Golden values are digitalmodel economics.ppa_vs_grid_screen.ppa_vs_grid_cost_screen on main. '
        + 'No published worked example is pinned.',
    },
    known_limits: [
      'Contract price, escalation, discount rate, grid price and emission factor are the caller\'s; no market or grid data is held.',
      'The hourly match takes the load and supply shapes as given; storage, curtailment and settlement rules are not modelled.',
      'The levelised contract price is compared with the levelised grid price at the same rate; basis risk and shape-dependent prices are not established.',
    ],
  },
  catalog: {
    label: { text: 'power purchase agreement against grid cost and hourly carbon-free match', intro: 'compare a PPA with grid supply' },
    page: {
      summary: 'Levelised price of an escalating power purchase agreement and of grid supply over the same term, the premium '
        + 'over grid, the hourly carbon-free match of a load by a carbon-free supply shape and the avoided t CO2e, all from '
        + 'the prices, shapes and emission factor the caller supplies.',
      basis: 'levelised escalating price with end-of-year discounting and an hourly min(load, supply) match, as ported by digitalmodel',
      example: 'A 3-year PPA starts at 50 USD/MWh and escalates 2 % a year, against a grid price of 55 USD/MWh, at a real '
        + 'discount rate of 0.07. Over four hours of 10 MWh load the carbon-free supply is 0, 5, 10 and 20 MWh, with an '
        + 'emission factor of 0.4 t CO2e/MWh. What is the levelised contract price, its premium over grid and the hourly match?',
    },
  },
};
