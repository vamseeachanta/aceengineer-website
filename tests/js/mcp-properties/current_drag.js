'use strict';

// Property spec for current_drag; the format is in _helpers.js.
const { uniform, logUniform } = require('./_helpers');

module.exports = {
  cases: r => ({ current_speed_m_s: uniform(r, 0.1, 3), diameter_m: logUniform(r, 0.1, 3), roughness_ratio: logUniform(r, 1e-5, 0.01) }),
  dirs: { current_speed_m_s: ['+drag_n_per_m'], diameter_m: ['+drag_n_per_m'], roughness_ratio: ['+drag_n_per_m'] },
};
