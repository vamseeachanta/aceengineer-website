'use strict';

// Property spec for generator_sizing_screen; the format is in _helpers.js.
const { uniform, logUniform, notBelow, close } = require('./_helpers');

module.exports = {
  // Invented sites: peak 100 kW to 50 MW, units of 5 to 100 % of the peak, derating rates and thresholds that keep
  // capacity at the site, rated power factor 0.7 to 1, Xd'' 0.08 to 0.3 pu, a maker kVA multiplier and a motor starting PF.
  cases: r => {
    const peak = logUniform(r, 100, 50000);
    const unitKw = peak * uniform(r, 0.05, 1);
    return {
      load_profile_kw: [peak * uniform(r, 0.2, 0.9), peak, peak * uniform(r, 0.2, 0.9)],
      step_load_kw: peak * uniform(r, 0, 0.5), motor_starting_kva: peak * uniform(r, 0, 0.5),
      power_factor: uniform(r, 0.7, 1), altitude_m: uniform(r, 0, 3000), ambient_temp_c: uniform(r, 0, 50),
      redundancy: 'n+1', unit_rating_kw: unitKw, unit_rating_kva: unitKw / uniform(r, 0.7, 1),
      altitude_derate_pct_per_100m: uniform(r, 0, 2), derate_above_altitude_m: uniform(r, 0, 1500),
      temp_derate_pct_per_c: uniform(r, 0, 1), derate_above_temp_c: uniform(r, 20, 40),
      xd_subtransient_pu: uniform(r, 0.08, 0.3),
      // STAMFORD AGN 113 issue D, page 4: kVA multipliers 0.84 (PF 0 to 0.2) to 1 (PF 0.8). Motor starting PF 0.1 to 0.5.
      kva_factor: uniform(r, 0.84, 1), motor_pf: uniform(r, 0.1, 0.5),
    };
  },
  paths: [
    // A higher peak cannot need fewer units.
    args => ({
      args: { ...args, load_profile_kw: args.load_profile_kw.map(x => x * 1.15) },
      check: (a, b) => notBelow(b.units_running, a.units_running) && notBelow(b.required_rated_kw, a.required_rated_kw),
    }),
    // A hotter site cannot need fewer units.
    args => ({
      args: { ...args, ambient_temp_c: Math.min(60, args.ambient_temp_c + 5) },
      check: (a, b) => notBelow(b.units_running, a.units_running),
    }),
    // A larger step cannot lower the dip at the same unit count.
    args => ({
      args: { ...args, step_load_kw: args.step_load_kw * 1.15 + 1 },
      check: (a, b) => b.units_running !== a.units_running || notBelow(b.voltage_dip_pct, a.voltage_dip_pct),
    }),
    // A lower load power factor at the same kW cannot need fewer units.
    args => ({
      args: { ...args, power_factor: Math.max(0.5, args.power_factor - 0.1) },
      check: (a, b) => notBelow(b.units_running, a.units_running),
    }),
    // 2n installs twice the running units; n+1 one more.
    args => ({
      args: { ...args, redundancy: '2n' },
      check: (a, b) => b.units_total === 2 * b.units_running && a.units_total === a.units_running + 1
        && close(b.required_rated_kw, a.required_rated_kw),
    }),
  ],
};
