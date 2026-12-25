'use strict';

// Report entries for production_profile (format in README.md).
module.exports = {
  labels: {
    ramp_years: ['Build-up duration', 'R', 'years'],
    plateau_years: ['Plateau duration', 'P', 'years'],
    plateau_rate_bopd: ['Plateau rate', 'Q', 'bbl/d'],
    years: ['Years in the profile', 'n', 'years'],
    recoverable_bbl: ['Stated recoverable volume', 'N_r', 'bbl'],
    netback_per_bbl: ['Netback per barrel', 'v', 'currency units/bbl'],
    investment: ['Initial investment', 'I_0', 'currency units'],
    yearly: ['Yearly production'],
    year: ['Year'],
    average_rate_bopd: ['Average oil rate', 'q_avg', 'bbl/d'],
    cumulative_oil_bbl: ['Cumulative oil', 'N_p', 'bbl'],
    yearly_oil_bbl: ['Oil per year', 'N_y', 'bbl'],
    total_oil_bbl: ['Total oil in the profile', 'N_p', 'bbl'],
    share_of_recoverable: ['Share of the recoverable volume', 'N_p/N_r'],
    remaining_after_last_year_bbl: ['EUR after the last year', 'N_rem', 'bbl'],
    cash_flow_value_arguments: ['Arguments for cash_flow_value'],
  },
  plot: ({ q }) => ({
    checked: i => `Oil profile of ${q(i, 'plateau_rate_bopd')} plateau over ${q(i, 'years')} against ${q(i, 'recoverable_bbl')} recoverable`,
    checks: ['the build-up, plateau and decline against reservoir studies', 'facility limits', 'downtime', 'the reserves basis'],
    limit: {
      rows: [{
        name: 'Total oil in the profile', value: (i, r) => r.total_oil_bbl,
        limitName: 'stated recoverable volume', limit: i => i.recoverable_bbl, unit: 'bbl',
      }],
    },
    sweep: { input: 'plateau_rate_bopd', span: [0.5, 1], y: 'total_oil_bbl', line: { key: 'recoverable_bbl' } },
  }),
  answer: (i, r, n) => `The profile produces ${n(r.total_oil_bbl)} bbl in ${i.years} years, `
    + `${n(r.share_of_recoverable * 100)} % of the stated recoverable volume of ${n(i.recoverable_bbl)} bbl.`,
};
