'use strict';

// Property spec for tug_beam_coefficients; the format is in _helpers.js.
const { uniform } = require('./_helpers');

module.exports = {
  // Invented ships: side areas summing to the area above water, draft above the sea bed.
  cases: r => {
    const lwl = uniform(r, 60, 300);
    const beam = lwl * uniform(r, 0.1, 0.18);
    const draft = beam * uniform(r, 0.3, 0.45);
    const hh = uniform(r, 4, 12);
    const ah = lwl * hh;
    const as = ah * uniform(r, 0.3, 1.2);
    return {
      wind_ship_type: 'typical', wind_yaw_row: 'liner', current_hull: 'series_60',
      water_depth_m: draft * uniform(r, 1.05, 10), super_height_m: uniform(r, 8, 35), hull_height_m: hh,
      super_area_m2: as, hull_area_m2: ah, side_area_m2: as + ah,
      lwl_m: lwl, beam_m: beam, draft_m: draft, midship_coef: uniform(r, 0.75, 0.99),
      volume_m3: lwl * beam * draft * uniform(r, 0.5, 0.85),
    };
  },
  // Deeper water lowers T/d and with it the current coefficient (Eq. 4-10, C1 above C0); a taller superstructure
  // raises the wind coefficient (Eq. 4-2).
  dirs: {
    water_depth_m: ['-t_over_d', '-cur_cy'],
    super_height_m: ['+wind_cy', '+wind_cy_high'],
  },
  // The current area LwL T is linear in the draft at fixed T/d is not tested; area scales with LwL.
  scale: [
    { by: { super_area_m2: 2, hull_area_m2: 2, side_area_m2: 2 }, expect: { wind_cy: 1, wind_area_m2: 2 } },
  ],
};
