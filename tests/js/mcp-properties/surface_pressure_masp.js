'use strict';

// Property spec for surface_pressure_masp; the format is in _helpers.js.
const { uniform, pick } = require('./_helpers');

module.exports = {
  // Invented vertical wells: 100 to 10,000 ft of water, 2,000 to 25,000 ft below the mudline, mud 9 to 18 ppg.
  cases: r => {
    const wd = uniform(r, 100, 10000);
    const gap = uniform(r, 0, 100);
    const td = wd + gap + uniform(r, 2000, 25000);
    const mud = uniform(r, 9, 18);
    return {
      water_depth_ft: wd, air_gap_ft: gap, total_depth_ft: td, shoe_depth_ft: wd + gap + uniform(r, 0.3, 1) * (td - wd - gap),
      mud_ppg: mud, shoe_fracture_ppg: mud + uniform(r, -0.5, 3), influx_height_ft: uniform(r, 0, 0.5) * (td - wd - gap),
      influx_ppg: uniform(r, 1, 8), seawater_ppg: uniform(r, 8.4, 8.7), overbalance_ppg: uniform(r, 0, 1),
      fg_offset_ppg: uniform(r, -1, 1), hc_fraction: uniform(r, 0, 1), applied_psi: uniform(r, 0, 1000),
      hole_in: pick(r, [8.5, 12.25, 17.5]), pipe_od_in: pick(r, [0, 5, 5.5]),
    };
  },
  // Every term is a gradient times a depth, so doubling every depth doubles each pressure (with no applied pressure)
  // and each annular volume.
  scale: [{
    by: { water_depth_ft: 2, air_gap_ft: 2, total_depth_ft: 2, shoe_depth_ft: 2, influx_height_ft: 2, applied_psi: 2 },
    expect: { bottom_hole_psi: 2, masp_full_psi: 2, masp_partial_psi: 2, masp_shoe_psi: 2, shut_in_surface_psi: 2,
      mudline_differential_psi: 2, influx_volume_bbl: 2, annulus_below_mudline_bbl: 2, masp_psi: 2 },
  }],
  dirs: {
    influx_ppg: ['-shut_in_surface_psi', '-masp_full_psi', '-masp_psi'],
    overbalance_ppg: ['-bottom_hole_psi', '-shut_in_surface_psi', '-masp_full_psi', '-masp_psi'],
    applied_psi: ['+shut_in_surface_psi', '+mudline_differential_psi', '+masp_psi'],
    seawater_ppg: ['-mudline_differential_psi'],
    shoe_fracture_ppg: ['+masp_shoe_psi'],
    hole_in: ['+influx_volume_bbl', '+annulus_below_mudline_bbl'],
  },
};
