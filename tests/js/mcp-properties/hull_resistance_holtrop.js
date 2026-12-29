'use strict';

// Property spec for hull_resistance_holtrop; the format is in _helpers.js.
const { uniform, close } = require('./_helpers');

module.exports = {
  // Invented displacement hulls near the H82 ship, one appendage, one speed below Fn 0.3.
  cases: r => {
    const lwl = uniform(r, 100, 250);
    const beam = lwl / uniform(r, 5.5, 7.5);
    const draft = beam / uniform(r, 2.4, 3.4);
    const cm = uniform(r, 0.95, 0.99);
    const cb = uniform(r, 0.55, 0.75);
    return {
      length_waterline_m: lwl,
      beam_m: beam,
      draft_m: draft,
      draft_forward_m: draft,
      displacement_volume_m3: cb * lwl * beam * draft,
      midship_coefficient: cm,
      waterplane_coefficient: uniform(r, 0.7, 0.85),
      lcb_aft_percent_lwl: uniform(r, -2, 2),
      stern_shape_cstern: 0,
      bulb_transverse_area_m2: uniform(r, 0, 0.06) * beam * draft,
      bulb_centre_height_m: uniform(r, 0.3, 0.5) * draft,
      transom_area_m2: uniform(r, 0.005, 0.05) * beam * draft,
      appendage_areas_m2: [uniform(r, 0, 0.002) * lwl * beam],
      appendage_form_factors: [uniform(r, 1.3, 3)],
      speeds_knots: [uniform(r, 0.15, 0.28) * Math.sqrt(9.80665 * lwl) / (1852 / 3600)],
    };
  },
  // A larger immersed transom raises its own resistance term.
  dirs: {
    transom_area_m2: ['+by_speed.0.rtr_n'],
  },
  paths: [
    // A higher form factor of the one appendage raises RAPP in proportion and nothing else.
    args => ({
      args: { ...args, appendage_form_factors: [args.appendage_form_factors[0] * 2] },
      check: (a, b) => close(b.by_speed[0].rapp_n, 2 * a.by_speed[0].rapp_n) && close(b.by_speed[0].rw_n, a.by_speed[0].rw_n),
    }),
    // Speeds are independent rows: adding a speed leaves the first row as it was.
    args => ({
      args: { ...args, speeds_knots: [...args.speeds_knots, args.speeds_knots[0] * 0.8] },
      check: (a, b) => close(b.by_speed[0].rt_n, a.by_speed[0].rt_n),
    }),
  ],
};
