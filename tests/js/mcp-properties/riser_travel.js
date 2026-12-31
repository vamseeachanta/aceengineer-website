'use strict';

// Property spec for riser_travel; the format is in _helpers.js.
const { uniform, logUniform, pick } = require('./_helpers');

module.exports = {
  // Invented risers: tension above the riser weight, offsets below 10 % of length.
  cases: r => {
    const length = uniform(r, 300, 3000);
    const weight = uniform(r, 0.5, 2.5);
    return {
      length_m: length, tension_kn: weight * length * uniform(r, 1.2, 2.5), weight_kn_m: weight,
      riser_ea_kn: logUniform(r, 1e6, 2e7), offset_mean_m: length * uniform(r, 0, 0.05), offset_dyn_m: length * uniform(r, 0, 0.03),
      heave_m: uniform(r, 0, 3), tide_m: uniform(r, 0, 1), draft_change_m: uniform(r, 0, 2),
      up_stroke_m: uniform(r, 2, 12), down_stroke_m: uniform(r, 2, 12), neutral: pick(r, ['tensioned', 'untensioned']),
    };
  },
  dirs: {
    offset_dyn_m: ['+set_down_total_m', '+down_travel_m', '-down_margin_m', 'v-pass_fail'],
    heave_m: ['+down_travel_m', '+up_travel_m', 'v-pass_fail'],
    down_stroke_m: ['+down_margin_m', 'v+pass_fail'],
    up_stroke_m: ['+up_margin_m', 'v+pass_fail'],
  },
  // Stretch is proportional to mean tension and inversely proportional to EA.
  scale: [{ by: { riser_ea_kn: 2 }, expect: { stretch_m: 0.5 } }],
};
