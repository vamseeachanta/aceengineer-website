'use strict';

// Property spec for tug_rom31_beam_coefficients; the format is in _helpers.js.
const { uniform } = require('./_helpers');

module.exports = {
  // Invented ships: overall length a little above Lpp, CG within a tenth of the length of midships.
  cases: r => {
    const lpp = uniform(r, 60, 300);
    const beam = lpp * uniform(r, 0.12, 0.2);
    return {
      wind_area_m2: lpp * uniform(r, 5, 20), loa_m: lpp * uniform(r, 1.02, 1.1),
      superstructure: 'forward', loading: 'full_load', c_ct: uniform(r, 1, 6),
      lpp_m: lpp, beam_m: beam, draft_m: beam * uniform(r, 0.3, 0.45),
      cg_fwd_m: lpp * uniform(r, -0.05, 0.05),
    };
  },
  // A higher C_CT (shallower water, Table 4.2) raises the current coefficient by the same amount.
  dirs: {
    c_ct: ['+cur_cy', '+cur_cy_new_hull', '+cur_cy_in_service'],
  },
  // The wind area scales the area only; the coefficients are dimensionless.
  scale: [
    { by: { wind_area_m2: 2 }, expect: { wind_cy: 1, wind_cn: 1, wind_area_m2: 2 } },
  ],
};
