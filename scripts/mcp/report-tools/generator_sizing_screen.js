'use strict';

// Report entries for generator_sizing_screen (format in README.md).
module.exports = {
  labels: {
    load_profile_kw: ['Site load profile', 'P', 'kW'],
    step_load_kw: ['Largest block load step', 'ΔP', 'kW'],
    motor_starting_kva: ['Motor starting demand in the step', 'S_m', 'kVA'],
    power_factor: ['Load power factor', 'pf', '—'],
    altitude_m: ['Site altitude', 'z', 'm'],
    ambient_temp_c: ['Ambient temperature', 'T_amb', 'degC'],
    redundancy: ['Redundancy', 'scheme', '—'],
    unit_rating_kw: ['Unit rating', 'P_unit', 'kW'],
    unit_rating_kva: ['Unit nameplate rating', 'S_unit', 'kVA'],
    altitude_derate_pct_per_100m: ['Altitude derating rate', 'r_z', '%/100 m'],
    derate_above_altitude_m: ['Altitude derating threshold', 'z_0', 'm'],
    temp_derate_pct_per_c: ['Temperature derating rate', 'r_T', '%/C'],
    derate_above_temp_c: ['Temperature derating threshold', 'T_0', 'C'],
    xd_subtransient_pu: ['Subtransient reactance', "X''d", 'pu'],
    kva_factor: ['Maker kVA multiplier at the load power factor', 'k', '—'],
    motor_pf: ['Motor starting power factor', 'pf_m', '—'],
    peak_load_kw: ['Peak site load', 'P_peak', 'kW'],
    required_site_kw: ['Required site output', 'P_site', 'kW'],
    required_site_kva: ['Required site apparent power', 'S_site', 'kVA'],
    derating_factor_altitude: ['Altitude derating factor', 'f_z', '—'],
    derating_factor_temperature: ['Temperature derating factor', 'f_T', '—'],
    derating_factor_combined: ['Combined derating factor', 'f', '—'],
    required_rated_kw: ['Required rated output', 'P_rated', 'kW'],
    required_rated_kva: ['Required rated apparent power', 'S_rated', 'kVA'],
    units_running: ['Running units', 'N', '—'],
    units_total: ['Installed units', 'N_total', '—'],
    step_kva: ['Arithmetic sum of step and motor kVA', 'S_step', 'kVA'],
    voltage_dip_pct: ['Voltage dip on the step', 'ΔV', '%'],
  },
  plot: ({ n }) => ({
    checked: i => `Genset count and voltage dip for a peak of ${n(Math.max(...i.load_profile_kw))} kW`,
    still: 'the manufacturer sizing, the maximum transient dip after excitation recovery and engine speed effects, voltage regulator action and the engine transient frequency dip',
    limit: { none: 'No voltage dip limit is an input; the dip is reported, not judged.' },
    sweep: { input: 'step_load_kw', span: [0.5, 1.5], y: 'voltage_dip_pct' },
  }),
  answer: (i, r, n) => (r.units_total === null
    ? `Required site output ${n(r.required_site_kw)} kW; the unit count is not established without the manufacturer data (unit ratings, derating rates, and the kVA multiplier below the rated power factor)`
    : `Required rated output ${n(r.required_rated_kw)} kW after a derating factor of ${n(r.derating_factor_combined)}: `
      + `${r.units_running} running units, ${r.units_total} installed for ${r.redundancy}`)
    + (r.voltage_dip_pct === null ? '; the voltage dip is not established.'
      : `; voltage dip on the step ${n(r.voltage_dip_pct)} %.`),
};
