'use strict';

// Property spec for safety_incidence_rate; the format is in _helpers.js.
const { logUniform, close } = require('./_helpers');

module.exports = {
  // Invented crews: 0 to 50 cases in 10,000 to 10,000,000 h.
  cases: r => ({ incident_count: Math.floor(r() * 51), hours_worked: logUniform(r, 1e4, 1e7) }),
  // More hours for the same cases can only lower the rate.
  dirs: { hours_worked: ['-rate_per_200000_hours'] },
  paths: [
    // Pooling a group with itself (twice the cases and twice the hours) leaves the rate unchanged.
    args => ({
      args: { incident_count: 2 * args.incident_count, hours_worked: 2 * args.hours_worked },
      check: (a, b) => close(a.rate_per_200000_hours, b.rate_per_200000_hours, 1e-12),
    }),
  ],
};
