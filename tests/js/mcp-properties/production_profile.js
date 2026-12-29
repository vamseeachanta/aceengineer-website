'use strict';

// Property spec for production_profile; the format is in _helpers.js.
const { uniform, pick } = require('./_helpers');

module.exports = {
  // Invented profiles with a recoverable volume far above any total, so that no draw is refused for it.
  cases: r => ({
    ramp_years: uniform(r, 0, 3),
    plateau_years: uniform(r, 0, 6),
    plateau_rate_bopd: uniform(r, 1000, 100000),
    nominal_decline_di_per_year: uniform(r, 0.02, 1),
    b_exponent: pick(r, [0, 0.3, 0.5, 1]),
    economic_limit_bopd: uniform(r, 0, 500),
    years: pick(r, [5, 10, 20, 30]),
    recoverable_bbl: 1e11,
  }),
  // More rate, a longer plateau or a lower decline never gives less oil; a higher shut-in rate never gives more.
  dirs: {
    plateau_rate_bopd: ['+total_oil_bbl'],
    plateau_years: ['+total_oil_bbl'],
    nominal_decline_di_per_year: ['-total_oil_bbl'],
    economic_limit_bopd: ['-total_oil_bbl'],
    recoverable_bbl: ['-share_of_recoverable'],
  },
  // Volumes scale with the plateau and shut-in rates together.
  scale: [{ by: { plateau_rate_bopd: 2, economic_limit_bopd: 2 }, expect: { total_oil_bbl: 2 } }],
};
