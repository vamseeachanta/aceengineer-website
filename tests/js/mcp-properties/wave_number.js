'use strict';

// Property spec for wave_number; the format is in _helpers.js.
const { uniform, logUniform } = require('./_helpers');

module.exports = {
  cases: r => ({ period_s: uniform(r, 2, 25), water_depth_m: logUniform(r, 1, 3000), gravity_m_s2: 9.80665 }),
  dirs: {
    period_s: ['+wavelength_m', '-wave_number_rad_per_m', '+phase_speed_m_s'],
    water_depth_m: ['+wavelength_m', '+phase_speed_m_s'],
  },
  units: [res => [[res.wavelength_m * res.wave_number_rad_per_m, 2 * Math.PI]]],
};
