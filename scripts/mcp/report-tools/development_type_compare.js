'use strict';

// Report entries for development_type_compare (format in README.md).
module.exports = {
  // The price, tax, expensed share, amortisation and discount labels are the shared entries of after_tax_field_value.
  labels: {
    cases: ['Development cases, the first is the reference', 'cases', '-'],
    label: ['Case label', '—', '—'],
    uptime: ['Share of the production profile produced', 'u', '-'],
    host_capex_usd_million: ['Host investment by year', 'CAPEX_h', 'USD million'],
    subsea_capex_usd_million: ['Subsea investment by year', 'CAPEX_s', 'USD million'],
    wells_capex_usd_million: ['Well investment by year', 'CAPEX_w', 'USD million'],
    interventions_per_year: ['Well interventions by year', 'n_i', 'count/yr'],
    intervention_cost_usd_million: ['Cost of one intervention', 'C_i', 'USD million'],
    break_even_price_usd_per_bbl: ['Break-even flat price', 'P_be', 'USD/bbl'],
    difference_by_line: ['NPV of this case less the first case, by line', 'dNPV', 'USD million'],
    revenue_delta_usd_million: ['Revenue line difference', 'dNPV_R', 'USD million'],
    host_delta_usd_million: ['Host line difference', 'dNPV_h', 'USD million'],
    subsea_delta_usd_million: ['Subsea line difference', 'dNPV_s', 'USD million'],
    wells_delta_usd_million: ['Wells line difference', 'dNPV_w', 'USD million'],
    opex_delta_usd_million: ['Opex line difference', 'dNPV_o', 'USD million'],
    interventions_delta_usd_million: ['Interventions line difference', 'dNPV_i', 'USD million'],
    abandonment_delta_usd_million: ['Abandonment line difference', 'dNPV_a', 'USD million'],
    break_even_recovery_factor: ['Factor on production to match the first case', 'k_be', '-'],
    break_even_uptime: ['Uptime to match the first case', 'u_be', '-'],
  },
  plot: () => ({
    checked: () => 'After-tax value of two to four development cases from the user\'s own production, cost and tax inputs',
    still: 'royalty, production sharing, ring fencing, loss carry-forward, inflation, debt, schedule risk and the uncertainty of every input',
    limit: { none: 'No limit is an input: each case is compared with the first case only.' },
    sweep: { none: 'The inputs are yearly series per case, so no single input is swept.' },
  }),
  answer: (i, r, n) => r.cases.map(c => `${c.label}: after-tax NPV ${n(c.npv_usd_million)} USD million at ${n(i.discount_rate_percent)} %`
    + (c.break_even_price_usd_per_bbl === null ? '' : `, break-even price ${n(c.break_even_price_usd_per_bbl)} USD/bbl`)).join('; ') + '.',
};
