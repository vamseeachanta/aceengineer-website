'use strict';

// Report entries for carbon_breakeven_price (format in README.md).
module.exports = {
  labels: {
    net_cash_flows: ['Cash flow before carbon by year', 'CF', 'currency'],
    emissions_tco2: ['Emissions by year', 'E', 't CO2'],
    discount_rate_percent: ['Discount rate per year', 'r', '%'],
    carbon_prices: ['Carbon prices evaluated', 'p', 'currency/t CO2'],
    search_upper_carbon_price: ['Highest carbon price searched', 'p_max', 'currency/t CO2'],
    npv_at_zero_carbon_price: ['NPV with no carbon price', 'NPV(0)', 'currency'],
    npv_by_carbon_price: ['NPV at each carbon price', '—', '—'],
    carbon_price: ['Carbon price', 'p', 'currency/t CO2'],
    breakeven_carbon_price: ['Carbon price where the NPV is zero', 'p*', 'currency/t CO2'],
    breakeven_note: ['Note on the break-even price', '—', '—'],
  },
  plot: () => ({
    checked: () => 'Value of a field\'s own cash flows against one flat carbon price on its own emissions',
    still: 'a carbon price path, free allowances, tax relief on the carbon cost and the uncertainty of every input',
    limit: { none: 'No limit is an input: the NPV is compared with zero only.' },
    sweep: { none: 'The carbon prices are the user\'s own list; no other input is swept.' },
  }),
  answer: (i, r, n) => `With no carbon price the NPV at ${n(i.discount_rate_percent)} % is ${n(r.npv_at_zero_carbon_price)}; `
    + `${r.breakeven_carbon_price === null ? `there is no break-even carbon price (${r.breakeven_note.slice(6)})`
      : r.breakeven_carbon_price === 0 ? r.breakeven_note
        : `it falls to zero at a carbon price of ${n(r.breakeven_carbon_price)} per t CO2`}.`,
};
