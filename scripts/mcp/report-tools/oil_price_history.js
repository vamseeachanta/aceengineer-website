'use strict';

// Report entries for oil_price_history (format in README.md).
module.exports = {
  labels: {
    series: ['Data series', '—', '—'],
    start: ['Start of range', '—', '—'],
    end: ['End of range', '—', '—'],
    frequency: ['Frequency', '—', '—'],
    n_periods: ['Number of periods', 'n', '—'],
    mean_usd_per_bbl: ['Simple mean of the periods', 'P̄', 'USD/bbl'],
    prices: ['Price per period', 'P', 'USD/bbl'],
    date: ['Month (YYYY-MM) or year (YYYY)', '—', '—'],
    usd_per_bbl: ['Price, nominal', 'P', 'USD/bbl'],
    lowest: ['Lowest price in the range', 'P_min', 'USD/bbl'],
    highest: ['Highest price in the range', 'P_max', 'USD/bbl'],
    terms: ['Reuse terms', '—', '—'],
    last_period: ['Last period on file', '—', '—'],
  },
  plot: () => ({
    checked: i => `EIA ${i.series} prices from ${i.start} to ${i.end}`,
    still: 'the price basis of the study (real or nominal, the marker crude and any later EIA revision)',
    limit: { none: 'No limit is an input: the tool reports published prices, it gives no verdict.' },
    sweep: { none: 'No input is swept: the tool reads published values.' },
  }),
  primary: 'mean_usd_per_bbl',
  answer: (i, r, n) => `The ${r.frequency} ${r.series} price from ${r.start} to ${r.end} averages ${n(r.mean_usd_per_bbl)} USD/bbl `
    + `(nominal) over ${r.n_periods} periods, from ${n(r.lowest.usd_per_bbl)} (${r.lowest.date}) to ${n(r.highest.usd_per_bbl)} (${r.highest.date}).`,
};
