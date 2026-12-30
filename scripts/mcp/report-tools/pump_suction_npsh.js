'use strict';

// Report entries for pump_suction_npsh (format in README.md).
module.exports = {
  labels: {
    surface_pressure_kpa_abs: ['Pressure on the suction surface (absolute)', 'p_s', 'kPa'],
    vapour_pressure_kpa_abs: ['Vapour pressure (absolute)', 'p_v', 'kPa'],
    surface_height_m: ['Suction surface above the pump datum', 'z_s', 'm'],
    suction_loss_m: ['Suction line loss', 'h_s', 'm'],
    npshr_m: ['NPSH required (maker)', 'NPSHr', 'm'],
    ratio_basis: ['Basis of the required ratio'],
    discharge_pressure_kpa_abs: ['Pressure at the discharge point (absolute)', 'p_d', 'kPa'],
    discharge_height_m: ['Discharge point above the pump datum', 'z_d', 'm'],
    discharge_loss_m: ['Discharge line loss', 'h_d', 'm'],
    pressure_head_m: ['Surface pressure head', 'p_s / rho g', 'm'],
    vapour_head_m: ['Vapour pressure head', 'p_v / rho g', 'm'],
    static_head_m: ['Static head', 'z_s', 'm'],
    loss_head_m: ['Suction loss head', 'h_s', 'm'],
    npsha_m: ['NPSH available', 'NPSHa', 'm'],
    margin_m: ['Margin on NPSHr', 'NPSHa - NPSHr', 'm'],
    margin_ratio: ['Ratio NPSHa / NPSHr', 'NPSHa / NPSHr', '-'],
    required_npsha_m: ['NPSHa required at the ratio', 'R NPSHr', 'm'],
    tdh_pressure_head_m: ['TDH pressure term', '(p_d - p_s) / rho g', 'm'],
    tdh_static_head_m: ['TDH static term', 'z_d - z_s', 'm'],
    tdh_velocity_head_m: ['TDH velocity term', 'v_d^2 / 2 g', 'm'],
    tdh_loss_head_m: ['TDH loss term', 'h_s + h_d', 'm'],
    tdh_m: ['Total dynamic head', 'TDH', 'm'],
  },
  plot: ({ q }) => ({
    checked: i => `NPSHa against ${q(i, 'required_ratio')} times the maker's NPSHr of ${q(i, 'npshr_m')}`,
    still: 'the maker\'s NPSHr curve at the duty flow, dissolved gas, transient suction pressure and the suction-specific speed',
    limit: [{
      name: 'NPSH available', value: (i, r) => r.npsha_m, limitName: 'required ratio times NPSHr',
      limit: (i, r) => r.required_npsha_m, unit: 'm', minimum: true,
    }],
    sweep: { input: 'suction_loss_m', span: [0.5, 2], y: 'npsha_m', line: { key: 'required_npsha_m' } },
  }),
  answer: (i, r, n) => `NPSHa is ${n(r.npsha_m)} m, a ratio of ${n(r.margin_ratio)} to the maker's NPSHr; the required `
    + `ratio of ${n(r.required_ratio)} needs ${n(r.required_npsha_m)} m`
    + (r.pass_fail === 'PASS' ? ', and the suction head is enough.' : ', so the suction head is short.')
    + (r.tdh_m === undefined ? '' : ` The total dynamic head is ${n(r.tdh_m)} m.`),
};
