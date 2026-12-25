'use strict';

// Property spec for pile_axial_load_displacement; the format is in _helpers.js.
const { uniform } = require('./_helpers');

module.exports = {
  // Invented sand piles (no softening branch), with the head load below the stiffest traced peak.
  cases: r => {
    const d = uniform(r, 0.5, 2.5);
    return {
      ea_kn: uniform(r, 2e6, 5e7),
      diameter_m: d,
      tip_area_m2: (Math.PI * d ** 2) / 4,
      end_bearing_kpa: uniform(r, 500, 8000),
      layers: [
        { thickness_m: uniform(r, 2, 20), soil_type: 'sand', tmax_kpa: uniform(r, 5, 40) },
        { thickness_m: uniform(r, 2, 30), soil_type: 'sand', tmax_kpa: uniform(r, 20, 100) },
      ],
      free_length_m: uniform(r, 0, 50),
    };
  },
  // Stronger soil or a stiffer pile never lowers the peak traced head load.
  dirs: {
    end_bearing_kpa: ['+peak_head_load_kn'],
    tip_area_m2: ['+peak_head_load_kn'],
  },
};
