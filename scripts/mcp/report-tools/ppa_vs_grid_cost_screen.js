'use strict';

// Report entries for ppa_vs_grid_cost_screen (format in README.md).
module.exports = {
  labels: {
    contract_price_per_mwh: ['Contract price in year 1', 'P_1', 'USD/MWh'],
    term_years: ['Contract term', 'N', 'yr'],
    escalation_pct: ['Contract escalation a year', 'g', '%'],
    load_shape_mwh: ['Hourly load', 'load', 'MWh'],
    carbon_free_shape_mwh: ['Hourly carbon-free supply', 'CFE', 'MWh'],
    discount_rate: ['Real discount rate', 'r', '—'],
    grid_price_per_mwh: ['Grid price in year 1', 'G_1', 'USD/MWh'],
    grid_escalation_pct: ['Grid escalation a year', 'g_grid', '%'],
    emission_factor_t_per_mwh: ['Grid emission factor', 'EF', 't CO2e/MWh'],
    emission_basis: ['Emission factor source', '—', '—'],
    levelised_contract_usd_per_mwh: ['Levelised contract price', 'L', 'USD/MWh'],
    levelised_grid_usd_per_mwh: ['Levelised grid price', 'L_grid', 'USD/MWh'],
    premium_over_grid_usd_per_mwh: ['Contract premium over grid', 'L - L_grid', 'USD/MWh'],
    load_mwh: ['Load over the hours given', 'E_load', 'MWh'],
    matched_mwh: ['Load matched by carbon-free supply', 'E_match', 'MWh'],
    match_pct: ['Hourly carbon-free match', 'match', '%'],
    avoided_tco2e: ['Avoided emissions over the hours given', 'avoided', 't CO2e'],
    basis_risk_band: ['Basis-risk band', '—', '—'],
  },
  plot: ({ q }) => ({
    checked: i => `Contract at ${q(i, 'contract_price_per_mwh')} against grid supply over ${q(i, 'term_years')}`,
    still: 'the price and emission factor sources and dates, basis risk at the settlement points, and the contract terms',
    limit: { none: 'No price target is an input: the tool reports the levelised prices and the match, it does not judge them.' },
    sweep: { input: 'contract_price_per_mwh', span: [0.5, 1.5], y: 'levelised_contract_usd_per_mwh' },
  }),
  answer: (i, r, n) => `Levelised contract price is ${n(r.levelised_contract_usd_per_mwh)} USD/MWh`
    + (r.premium_over_grid_usd_per_mwh === null ? '' : `, ${n(r.premium_over_grid_usd_per_mwh)} USD/MWh over grid`)
    + `; the hourly carbon-free match is ${n(r.match_pct)} %.`,
};
