'use strict';

// Property spec for sling_tension; the format is in _helpers.js.
const { uniform, logUniform } = require('./_helpers');

module.exports = {
  cases: r => ({ load_kn: logUniform(r, 1, 5000), angle_from_vertical_deg: uniform(r, 0, 60) }),
  dirs: { load_kn: ['+tension_per_leg_kn'], angle_from_vertical_deg: ['+tension_per_leg_kn'] },
  scale: [{ by: { load_kn: 2 }, expect: { tension_per_leg_kn: 2, vertical_force_per_leg_kn: 2 } }],
};
