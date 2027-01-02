'use strict';

// Report entries for sea_state_response (format in README.md).
module.exports = {
  labels: {
    hs_m: ['Significant wave height', 'H_s', 'm'],
    // campaign_weather_downtime owns tp_s for an hourly series; one sea state has one peak period.
    'sea_state_response.tp_s': ['Peak period', 'T_p', 's'],
    spectrum: ['Wave spectrum'],
    gamma: ['JONSWAP peakedness', 'γ'],
    rao: ['RAO table'],
    period_s: ['Wave period', 'T', 's'],
    amplitude: ['RAO amplitude', 'H', 'per m'],
    rao_unit: ['RAO unit'],
    exposure_hours: ['Exposure duration', 'T_d', 'h'],
    significant_amplitude: ['Significant response amplitude', 'R_s', 'response unit'],
    significant_double_amplitude: ['Significant double amplitude', '2R_s', 'response unit'],
    rms: ['Root mean square response', 'σ', 'response unit'],
    most_probable_largest: ['Most probable largest response', 'R_mp', 'response unit'],
    expected_largest: ['Expected largest response', 'R_e', 'response unit'],
    response_unit: ['Response unit'],
    response_period_tz_s: ['Mean zero-crossing response period', 'T_z', 's'],
    response_cycles: ['Response cycles in the duration', 'N', 'cycles'],
    bandwidth_epsilon: ['Spectral bandwidth', 'ε'],
    response_m0: ['Zeroth response moment', 'm_0', 'response unit²'],
    response_m2: ['Second response moment', 'm_2', 'response unit²/s²'],
    spectrum_share_covered: ['Share of spectrum energy in the table', 'f_E'],
    table_period_range_s: ['Period range of the table', 'T', 's'],
  },
  plot: ({ q }) => ({
    checked: i => `Response in a sea state of ${q(i, 'hs_m')} Hs and ${q(i, 'tp_s')} Tp over ${q(i, 'exposure_hours')}`,
    still: 'the full RAO set and headings, wave spreading, the operating limits and a motion analysis',
    limit: { none: 'No motion limit is an input.' },
    sweep: { input: 'hs_m', span: [0.5, 1.5], y: 'expected_largest' },
  }),
  answer: (i, r, n) => `The significant amplitude is ${n(r.significant_amplitude)} ${r.response_unit} and the expected largest `
    + `in ${n(i.exposure_hours)} h is ${n(r.expected_largest)} ${r.response_unit}; the table holds ${n(r.spectrum_share_covered * 100)} % of the spectrum energy.`,
};
