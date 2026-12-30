'use strict';

// Property spec for berthing_energy; the format is in _helpers.js.
const { uniform, logUniform } = require('./_helpers');

module.exports = {
  cases: r => ({ displacement_t: logUniform(r, 500, 300000), approach_speed_m_s: uniform(r, 0.05, 0.6), fender_rated_energy_kj: logUniform(r, 50, 10000), mass_coefficient: uniform(r, 1.3, 2), eccentricity_coefficient: uniform(r, 0.4, 1), softness_coefficient: uniform(r, 0.9, 1) }),
  dirs: {
    displacement_t: ['+berthing_energy_kj', '+utilisation', 'v-adequate'],
    approach_speed_m_s: ['+berthing_energy_kj', '+utilisation', 'v-adequate'],
    fender_rated_energy_kj: ['-utilisation', 'v+adequate'],
  },
  scale: [
    { by: { displacement_t: 2 }, expect: { berthing_energy_kj: 2 } },
    { by: { approach_speed_m_s: 2 }, expect: { berthing_energy_kj: 4 } },
  ],
};
