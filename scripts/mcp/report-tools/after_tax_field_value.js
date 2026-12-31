'use strict';

// Report entries for after_tax_field_value (format in README.md).
module.exports = {
  labels: {
    production_mmbbl: ['Net production by year', 'Q', 'MMbbl'],
    price_usd_per_bbl: ['Realised price by year', 'P', 'USD/bbl'],
    opex_usd_million: ['Operating cost by year', 'OPEX', 'USD million'],
    capex_usd_million: ['Investment by year', 'CAPEX', 'USD million'],
    abandonment_usd_million: ['Abandonment cost by year', 'ABEX', 'USD million'],
    tax_rate_percent: ['Income tax rate', 't', '%'],
    expensed_fraction: ['Share of capex deducted at once', 'f_exp', '-'],
    amortisation_years: ['Straight-line years for the rest of capex', 'n_am', 'yr'],
    discount_rate_percent: ['Discount rate per year', 'r', '%'],
    first_year_offset_years: ['First year after the valuation date', 't0', 'yr'],
    revenue_usd_million: ['Revenue by year', 'R', 'USD million'],
    tax_deductions_usd_million: ['Capex tax deductions by year', 'D', 'USD million'],
    tax_usd_million: ['Income tax by year', 'T', 'USD million'],
    net_cash_flow_usd_million: ['After-tax cash flow by year', 'CF', 'USD million'],
    total_tax_usd_million: ['Total income tax', 'sum T', 'USD million'],
    total_net_cash_flow_usd_million: ['Total after-tax cash flow, undiscounted', 'sum CF', 'USD million'],
    npv_usd_million: ['Net present value after tax', 'NPV', 'USD million'],
    irr_percent: ['Internal rate of return after tax', 'IRR', '%'],
    economic_life_years: ['Economic life', 'L', 'yr'],
  },
  plot: () => ({
    checked: () => 'After-tax value of a field from the user\'s own production, price, cost and tax inputs',
    still: 'royalty, production sharing, ring fencing, loss carry-forward, inflation, debt and the uncertainty of every input',
    limit: { none: 'No limit is an input: the NPV is compared with zero only.' },
    sweep: { none: 'The inputs are yearly series, so no single input is swept.' },
  }),
  answer: (i, r, n) => `The after-tax NPV at ${n(i.discount_rate_percent)} % is ${n(r.npv_usd_million)} USD million; `
    + `${r.irr_percent === null ? 'no single rate of return is given (none or several between 0 % and 500 % a year; see the warnings)' : `the rate of return is ${n(r.irr_percent)} %`}. `
    + `The economic life is ${r.economic_life_years} years.`,
};
