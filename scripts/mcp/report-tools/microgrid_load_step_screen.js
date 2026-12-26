'use strict';

// Report entries for microgrid_load_step_screen (format in README.md).
module.exports = {
  labels: {
    inertia_constant_h_s: ['Aggregate inertia constant', 'H', 's'],
    droop_pct: ['Governor droop', 'R', '%'],
    system_mva: ['System base', 'S', 'MVA'],
    step_load_mw: ['Load step', 'ΔP_L', 'MW'],
    spinning_reserve_mw: ['Spinning reserve', 'P_res', 'MW'],
    governor_time_constant_s: ['Governor time constant', 'T_g', 's'],
    load_damping_pu: ['Load damping', 'D', 'pu/pu'],
    nominal_frequency_hz: ['Nominal frequency', 'f0', 'Hz'],
    nadir_limit_hz: ['Lowest allowed frequency', 'f_min', 'Hz'],
    rocof_limit_hz_per_s: ['Allowed rate of change of frequency', 'RoCoF_max', 'Hz/s'],
    per_unit_step: ['Load step on the system base', 'p', 'pu'],
    rocof_hz_per_s: ['Initial rate of change of frequency', 'RoCoF', 'Hz/s'],
    rocof_within_limit: ['RoCoF within the limit', 'RoCoF ok', '—'],
    steady_state_deviation_hz: ['Steady-state frequency deviation', 'Δf_ss', 'Hz'],
    steady_state_frequency_hz: ['Steady-state frequency', 'f_ss', 'Hz'],
    frequency_nadir_deviation_hz: ['Frequency nadir deviation', 'Δf_nadir', 'Hz'],
    frequency_nadir_hz: ['Frequency nadir', 'f_nadir', 'Hz'],
    time_to_nadir_s: ['Time to nadir', 't_nadir', 's'],
    damping_ratio: ['Damping ratio', 'ζ', '—'],
    natural_frequency_rad_s: ['Natural frequency', 'ω_n', 'rad/s'],
    settling_time_s: ['Settling time to the 2 % band', 't_s', 's'],
    settling_band_pct: ['Settling band', 'band', '%'],
    nadir_within_limit: ['Nadir within the limit', 'nadir ok', '—'],
    load_shed_required_mw: ['Load shed required', 'P_shed', 'MW'],
  },
  plot: ({ q }) => ({
    checked: i => `Frequency response of an island to a load step of ${q(i, 'step_load_mw')}`,
    still: 'turbine or engine dynamics beyond Tg, inverter-based resources, protection and the frequency limits of the governing rule',
    // Limits only when the caller gives them; none are held. The nadir row is drawn only when the tool resolved
    // the nadir verdict: beyond the spinning reserve, or without Tg, the linear nadir is not compared (#643 read).
    limit: {
      rows: [
        { name: 'Initial |RoCoF|', value: (i, r) => Math.abs(r.rocof_hz_per_s), limitName: 'the caller RoCoF limit',
          limit: i => i.rocof_limit_hz_per_s ?? null, unit: 'Hz/s' },
        { name: 'Nadir deviation',
          value: (i, r) => (r.nadir_within_limit === null || r.frequency_nadir_deviation_hz === null ? null : -r.frequency_nadir_deviation_hz),
          limitName: 'the caller nadir limit', limit: i => (i.nadir_limit_hz === undefined ? null : (i.nominal_frequency_hz ?? 60) - i.nadir_limit_hz), unit: 'Hz' },
      ],
      absent: 'No limit was compared: no RoCoF limit was given, and the nadir limit was not given or not resolved.',
    },
    sweep: { input: 'step_load_mw', span: [0.5, 1.5], y: 'frequency_nadir_hz' },
  }),
  // Beyond the spinning reserve the linear nadir is an estimate only and the shed is a minimum, not the requirement.
  answer: (i, r, n) => {
    const beyond = i.step_load_mw > i.spinning_reserve_mw;
    const unresolvedNadir = beyond && i.nadir_limit_hz !== undefined && r.nadir_within_limit === null;
    return `Initial RoCoF is ${n(r.rocof_hz_per_s)} Hz/s and the steady-state frequency ${n(r.steady_state_frequency_hz)} Hz; `
      + (r.frequency_nadir_hz === null ? 'the nadir is not established without a governor time constant'
        : (beyond ? 'the step exceeds the spinning reserve, so the linear model is not valid and its nadir estimate is '
          + (r.time_to_nadir_s === null ? `${n(r.frequency_nadir_hz)} Hz` : `${n(r.frequency_nadir_hz)} Hz at ${n(r.time_to_nadir_s)} s`)
          : (r.time_to_nadir_s === null ? `the response does not overshoot, so the lowest frequency is the steady state ${n(r.frequency_nadir_hz)} Hz`
            : `the nadir is ${n(r.frequency_nadir_hz)} Hz at ${n(r.time_to_nadir_s)} s`)))
      + (r.rocof_within_limit === null ? '' : `; |RoCoF| to the limit of ${n(i.rocof_limit_hz_per_s)} Hz/s is ratio `
        + `${n(Math.abs(r.rocof_hz_per_s) / i.rocof_limit_hz_per_s)} (${r.rocof_within_limit ? 'inside' : 'beyond'} the limit)`)
      + (r.nadir_within_limit === null ? '' : `; the nadir deviation to the allowed ${n(r.nominal_frequency_hz - i.nadir_limit_hz)} Hz is ratio `
        + `${n(-r.frequency_nadir_deviation_hz / (r.nominal_frequency_hz - i.nadir_limit_hz))} (${r.nadir_within_limit ? 'inside' : 'beyond'} the limit)`)
      + (beyond ? `; load shed of at least ${n(r.load_shed_required_mw)} MW`
        + (unresolvedNadir ? '; the shed needed to meet the nadir limit is not resolved: judge the limit on the post-shed step.'
          : '.')
        : `; load shed required ${n(r.load_shed_required_mw)} MW.`);
  },
};
