'use strict';

// Property spec for pisa_lateral_pile_response; the format is in _helpers.js.
const { uniform, pick } = require('./_helpers');

module.exports = {
  // Invented uniform clay profiles and monopiles, loads well inside the soil capacity.
  cases: r => {
    const diameter = uniform(r, 5, 10);
    return {
      embedded_length_m: 4 * diameter,
      diameter_m: diameter,
      ei_kn_m2: uniform(r, 5e8, 5e9),
      head_shear_kn: uniform(r, 200, 2000),
      head_moment_kn_m: 0,
      soil_method: pick(r, ['pisa_cowden_clay_py', 'pisa_bothkennar_clay_py']),
      layers: [{ top_m: 0, bottom_m: 4 * diameter, su_kpa: uniform(r, 40, 150), g0_kpa: uniform(r, 2e4, 8e4) }],
    };
  },
  // A larger head load never reduces the head displacement or the peak moment.
  dirs: {
    head_shear_kn: ['+head_displacement_m', '+max_moment_kn_m'],
  },
};
