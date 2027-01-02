'use strict';

// Property spec for microgrid_load_step_screen; the format is in _helpers.js.
const { uniform, logUniform, notBelow, close } = require('./_helpers');

module.exports = {
  // Invented islands: H 1 to 10 s, droop 2 to 10 %, Tg 0.05 to 5 s, a step of 1 to 30 % of the base within the reserve.
  cases: r => {
    const system_mva = logUniform(r, 1, 1000);
    const step_load_mw = system_mva * uniform(r, 0.01, 0.3);
    return {
      inertia_constant_h_s: uniform(r, 1, 10), droop_pct: uniform(r, 2, 10), system_mva, step_load_mw,
      spinning_reserve_mw: step_load_mw * uniform(r, 2, 3), governor_time_constant_s: logUniform(r, 0.05, 5),
      load_damping_pu: uniform(r, 0, 2),
      // Peak governor demand is below twice the step, so both verdicts are reached.
      nadir_limit_hz: 60 - uniform(r, 0.2, 3), rocof_limit_hz_per_s: uniform(r, 0.2, 3),
    };
  },
  paths: [
    // Bring reserve down to 1 to 2 times the step, where the governor can saturate.
    args => ({
      args: { ...args, spinning_reserve_mw: args.spinning_reserve_mw - args.step_load_mw },
      check: (a, b) => notBelow(b.load_shed_required_mw, a.load_shed_required_mw)
        && (b.nadir_within_limit === null ? b.load_shed_required_mw > 0 : b.nadir_within_limit === a.nadir_within_limit),
    }),
    // A larger step cannot raise the nadir frequency or lower the RoCoF magnitude.
    args => ({
      args: { ...args, step_load_mw: args.step_load_mw * 1.15 },
      check: (a, b) => notBelow(a.frequency_nadir_hz, b.frequency_nadir_hz)
        && notBelow(Math.abs(b.rocof_hz_per_s), Math.abs(a.rocof_hz_per_s)),
    }),
    // More inertia cannot raise the initial RoCoF magnitude.
    args => ({
      args: { ...args, inertia_constant_h_s: args.inertia_constant_h_s * 1.15 },
      check: (a, b) => notBelow(Math.abs(a.rocof_hz_per_s), Math.abs(b.rocof_hz_per_s)),
    }),
    // Step and base scaled together keep every per-unit result (the model is linear in p = step / base).
    args => ({
      args: { ...args, system_mva: args.system_mva * 2, step_load_mw: args.step_load_mw * 2, spinning_reserve_mw: args.spinning_reserve_mw * 2 },
      check: (a, b) => close(b.frequency_nadir_deviation_hz, a.frequency_nadir_deviation_hz)
        && close(b.rocof_hz_per_s, a.rocof_hz_per_s) && close(b.settling_time_s, a.settling_time_s, 1e-6),
    }),
    // The nadir is never above the steady-state frequency.
    args => ({ args, check: (a, b) => notBelow(b.steady_state_frequency_hz, b.frequency_nadir_hz) }),
  ],
};
