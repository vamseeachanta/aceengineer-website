'use strict';

// Property spec for sea_state_response; the format is in _helpers.js.
const { uniform, pick } = require('./_helpers');

module.exports = {
  // Invented RAO tables from 2 to 60 s, wide enough for every drawn Tp; amplitudes rise towards long periods.
  cases: r => {
    const periods = [2, 3, 4, 5, 6, 8, 10, 12, 14, 17, 20, 25, 30, 40, 60];
    const peak = uniform(r, 0.5, 3);
    const spectrum = pick(r, ['jonswap', 'pierson_moskowitz']);
    return {
      hs_m: uniform(r, 0.5, 8),
      tp_s: uniform(r, 5, 16),
      spectrum,
      ...(spectrum === 'jonswap' ? { gamma: uniform(r, 1, 7) } : {}),
      rao: periods.map(p => ({ period_s: p, amplitude: peak * p * p / (p * p + 100) })),
      rao_unit: pick(r, ['m/m', 'deg/m']),
      exposure_hours: uniform(r, 0.5, 12),
    };
  },
  // A longer exposure never lowers the largest response; Hs never lowers any response.
  dirs: {
    exposure_hours: ['+most_probable_largest', '+expected_largest', '+response_cycles'],
    hs_m: ['+significant_amplitude', '+expected_largest'],
  },
  // The response is linear in Hs: doubling it doubles the amplitudes and keeps Tz.
  scale: [{ by: { hs_m: 2 }, expect: { significant_amplitude: 2, response_period_tz_s: 1 } }],
};
