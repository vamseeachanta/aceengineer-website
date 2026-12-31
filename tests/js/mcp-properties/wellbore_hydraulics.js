'use strict';

// Property spec for wellbore_hydraulics; the format is in _helpers.js.
const { uniform, pick } = require('./_helpers');

module.exports = {
  // Invented sections: 6 to 17.5 in holes, 100 to 1,200 gal/min, Bingham muds of PV 5 to 40 cP and YP 0 to 30.
  cases: r => {
    const hole = pick(r, [6, 8.5, 12.25, 17.5]);
    const tvd = uniform(r, 1000, 20000);
    return { pipe_od_in: pick(r, [3.5, 4.5, 5]), hole_in: hole, mud_ppg: uniform(r, 8.5, 17), flow_gpm: uniform(r, 100, 1200),
      tvd_ft: tvd, measured_depth_ft: tvd * uniform(r, 1, 1.6), pv_cp: uniform(r, 5, 40), yp_lbf_100ft2: uniform(r, 0, 30) };
  },
  // Friction accumulates over the flow length: doubling it doubles the loss.
  scale: [{ by: { measured_depth_ft: 2, tvd_ft: 2 }, expect: { annular_loss_psi: 2, annular_velocity_ft_min: 1, ecd_ppg: 1 } }],
  dirs: {
    flow_gpm: ['+annular_velocity_ft_min', '+annular_loss_psi', '+ecd_ppg', '+capped_cleaning_velocity_ratio'],
    pv_cp: ['+annular_loss_psi', '+ecd_ppg'],
    yp_lbf_100ft2: ['+annular_loss_psi', '+ecd_ppg'],
    mud_ppg: ['+ecd_ppg'],
    hole_in: ['-annular_velocity_ft_min', '-annular_loss_psi', '-ecd_ppg'],
    measured_depth_ft: ['+annular_loss_psi', '+ecd_ppg'],
  },
};
