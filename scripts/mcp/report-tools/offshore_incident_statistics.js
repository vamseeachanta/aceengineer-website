'use strict';

// Report entries for offshore_incident_statistics (format in README.md).
module.exports = {
  labels: {
    start_year: ['First year', '—', '—'],
    end_year: ['Last year', '—', '—'],
    periods: ['Published count per period', 'N', '—'],
    n_periods: ['Number of periods', 'n', '—'],
    total_count: ['Sum of the published counts', 'ΣN', '—'],
    published_count: ['Published count', 'N', '—'],
    workbook_recount: ['Recount of the BSEE incident workbook', 'N_wb', '—'],
    period_type: ['Period type', '—', '—'],
    period_start: ['Period start', '—', '—'],
    period_end: ['Period end', '—', '—'],
    workbook_url: ['BSEE incident workbook', '—', '—'],
    provisional: ['Provisional year', '—', '—'],
    locator: ['Figure and page in the report', '—', '—'],
    terms: ['Reuse terms', '—', '—'],
    required_attribution: ['Attribution the licence requires', '—', '—'],
  },
  plot: () => ({
    checked: i => `published ${i.region} ${i.category} counts from ${i.start_year} to ${i.end_year}`,
    still: 'the exposure basis (such as work-hours or production) of any rate, and the authority\'s reporting rules for each year',
    limit: { none: 'No limit is an input: the tool reports published counts, it gives no verdict.' },
    sweep: { none: 'No input is swept: the tool reads published values.' },
  }),
  primary: 'total_count',
  answer: (i, r) => `${r.region} ${r.category}: ${r.total_count} ${r.unit} published over ${r.n_periods} periods from `
    + `${r.start_year} to ${r.end_year}.`,
};
