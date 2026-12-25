'use strict';

// Property spec for lateral_pile_response; the format is in _helpers.js.
const { uniform } = require('./_helpers');

module.exports = {
  // Invented uniform soft-clay profiles and long piles, loads well inside the soil capacity.
  cases: r => {
    const diameter = uniform(r, 0.6, 2.5);
    return {
      embedded_length_m: 30,
      diameter_m: diameter,
      ei_kn_m2: uniform(r, 5e5, 5e7),
      head_shear_kn: uniform(r, 20, 150),
      head_moment_kn_m: 0,
      soil_method: 'matlock_1970_soft_clay',
      layers: [{ top_m: 0, bottom_m: 30, gamma_kn_m3: uniform(r, 5, 8), su_kpa: uniform(r, 15, 60), eps50: uniform(r, 0.005, 0.02), j: 0.5 }],
    };
  },
  // A larger head load never reduces the head displacement or the peak moment.
  dirs: {
    head_shear_kn: ['+head_displacement_m', '+max_moment_kn_m'],
  },
};
