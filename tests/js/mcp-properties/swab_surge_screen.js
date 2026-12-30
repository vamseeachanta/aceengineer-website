'use strict';

// Property spec for swab_surge_screen; the format is in _helpers.js.
const { uniform, pick } = require('./_helpers');

module.exports = {
  // Invented trips: drill pipe or casing in a hole 1 to 4 in larger, 2,000 to 20,000 ft TVD, 9 to 16 ppg mud with
  // PV 10 to 50 cP and YP 5 to 30 lbf/100 ft2, 10 to 200 ft/min; pore 0.3 to 1 ppg below and fracture 0.5 to 2 ppg
  // above the mud weight.
  cases: r => {
    const od = pick(r, [3.5, 4.5, 5, 5.5, 7]);
    const mw = uniform(r, 9, 16);
    return {
      pipe_od_in: od,
      pipe_id_in: od * uniform(r, 0.75, 0.92),
      hole_diameter_in: od + uniform(r, 1, 4),
      mud_density_ppg: mw,
      tvd_ft: uniform(r, 2000, 20000),
      plastic_viscosity_cp: uniform(r, 10, 50),
      yield_point_lbf_100ft2: uniform(r, 5, 30),
      trip_speed_ft_min: uniform(r, 10, 200),
      pore_pressure_emw_ppg: mw - uniform(r, 0.3, 1),
      fracture_emw_ppg: mw + uniform(r, 0.5, 2),
      pipe_end: pick(r, ['closed', 'open']),
    };
  },
  // The friction pressure is linear in TVD at fixed speed, and the swab and surge EMW changes do not depend on it.
  scale: [{ by: { tvd_ft: 2 }, expect: { pressure_psi: 2, effective_velocity_ft_min: 1 } }],
  dirs: {
    trip_speed_ft_min: ['+pressure_psi', '+surge_emw_ppg', '-swab_emw_ppg'],
    plastic_viscosity_cp: ['+pressure_psi'],
    fracture_emw_ppg: ['+surge_limited_ft_min'],
  },
};
