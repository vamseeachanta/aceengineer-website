'use strict';

// Property spec for pump_suction_npsh; the format is in _helpers.js.
const { uniform } = require('./_helpers');

module.exports = {
  // Invented pumps: open or pressurised suction 80 to 600 kPa abs, liquid 600 to 1100 kg/m3, flooded suction.
  // Heights stay positive: the property check scales an input, and a negative height scaled up falls.
  cases: r => {
    const ps = uniform(r, 80, 600);
    return {
      surface_pressure_kpa_abs: ps,
      vapour_pressure_kpa_abs: uniform(r, 0.5, 0.9 * ps),
      density_kg_m3: uniform(r, 600, 1100),
      surface_height_m: uniform(r, 0.1, 10),
      suction_loss_m: uniform(r, 0, 3),
      npshr_m: uniform(r, 1, 8),
      required_ratio: uniform(r, 1, 1.5),
      ratio_basis: 'invented property case',
      discharge_pressure_kpa_abs: uniform(r, 80, 3000),
      discharge_height_m: uniform(r, 0.1, 60),
      discharge_loss_m: uniform(r, 0, 20),
    };
  },
  // A higher surface pressure or level raises NPSHa; vapour pressure and suction loss lower it. A higher NPSHr or
  // ratio cannot turn a FAIL into a PASS.
  dirs: {
    surface_height_m: ['+npsha_m', '+margin_m', 'v+pass_fail', '-tdh_m'],
    suction_loss_m: ['-npsha_m', '-margin_m', 'v-pass_fail', '+tdh_m'],
    vapour_pressure_kpa_abs: ['-npsha_m', 'v-pass_fail'],
    npshr_m: ['-margin_m', 'v-pass_fail'],
    required_ratio: ['v-pass_fail'],
    discharge_height_m: ['+tdh_m'],
    discharge_loss_m: ['+tdh_m'],
  },
  scale: [],
  units: [res => [[res.margin_m + res.npshr_m, res.npsha_m]]],
};
