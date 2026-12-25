'use strict';

// Report entries for extreme_wave_height (format in README.md here).
module.exports = {
  labels: {
    annual_maxima_m: ['Yearly maximum wave heights', 'H_max,a', 'm'],
    return_periods_years: ['Return periods', 'T_R', 'years'],
    gev_location_m: ['GEV location', 'μ', 'm'],
    gev_scale_m: ['GEV scale', 'σ', 'm'],
    gev_shape_xi: ['GEV shape', 'ξ'],
    years_of_record: ['Years of record', 'n', 'years'],
    ks_statistic: ['Kolmogorov–Smirnov statistic', 'D'],
    return_levels: ['Return levels'],
    return_period_years: ['Return period', 'T_R', 'years'],
    confidence_interval: ['Confidence interval'],
  },
  plot: () => ({
    checked: i => `GEV fit to ${i.annual_maxima_m.length} yearly maximum wave heights, return levels at ${i.return_periods_years.join(', ')} years`,
    checks: ['that the record holds one height kind per year without a trend', 'the uncertainty of each return level, which the tool does not give'],
    limit: { none: 'No design wave height is an input to compare.' },
    sweep: { none: 'The result already lists the return level against each return period; no single input is varied.' },
  }),
  answer: (i, r, n) => `The fitted return levels are ${r.return_levels.map(l => `${n(l.hs_m)} m at ${l.return_period_years} years`).join(', ')}; no confidence interval is given.`,
};
