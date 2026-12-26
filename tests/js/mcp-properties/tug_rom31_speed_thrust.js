'use strict';

// Property spec for tug_rom31_speed_thrust; the format is in _helpers.js.
const { uniform } = require('./_helpers');

module.exports = {
  // Invented tugs inside the separate-curve range (5 to 45 % speed), so even 1.15 times the speed has a single-curve value.
  cases: r => ({ propeller: 'fixed_pitch', speed_fraction: uniform(r, 0.05, 0.45), bollard_pull_t: uniform(r, 10, 80) }),
  // A faster tug gives less ahead thrust; more bollard pull gives more thrust in t.
  dirs: {
    speed_fraction: ['-thrust_percent', '-fraction_of_own_bollard_pull', '-thrust_t'],
    bollard_pull_t: ['+thrust_t'],
  },
  // The thrust in t is proportional to the bollard pull; the figure reading does not change.
  scale: [
    { by: { bollard_pull_t: 1.2 }, expect: { thrust_t: 1.2, thrust_percent: 1, fraction_of_own_bollard_pull: 1 } },
  ],
};
