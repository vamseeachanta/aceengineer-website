'use strict';

const { validate } = require('../../../mcp-server/validate');
const { RefusedInput } = require('../../../mcp-server/tools/common');
const { inputSchema, crossCheck } = require('../../../mcp-server/tools/pump-suction-npsh');

const verdicts = {
  PASS: 'The suction head is enough.',
  FAIL: 'The suction head is short.',
  CHECK_UNITS: 'The verdict is withheld until the input units are confirmed.',
};

// Saved pump results contain finite suction terms and, only with discharge inputs, the TDH terms.
const number = { type: 'number' };
const suction = {
  pressure_head_m: number, vapour_head_m: number, static_head_m: number, loss_head_m: number,
  npsha_m: number, npshr_m: inputSchema.properties.npshr_m, margin_m: number, margin_ratio: number,
  required_ratio: inputSchema.properties.required_ratio, required_npsha_m: number,
  pass_fail: { enum: Object.keys(verdicts) },
};
const withDischarge = {
  ...suction, tdh_pressure_head_m: number, tdh_static_head_m: number, tdh_velocity_head_m: number,
  tdh_loss_head_m: number, tdh_m: number,
};

// Report entries for pump_suction_npsh (format in README.md).
module.exports = {
  labels: {
    surface_pressure_kpa_abs: ['Pressure on the suction surface (absolute)', 'p_s', 'kPa'],
    vapour_pressure_kpa_abs: ['Vapour pressure (absolute)', 'p_v', 'kPa'],
    surface_height_m: ['Suction surface above the pump datum', 'z_s', 'm'],
    suction_loss_m: ['Suction line loss', 'h_s', 'm'],
    npshr_m: ['NPSH required (maker)', 'NPSHr', 'm'],
    'pump_suction_npsh.required_ratio': ['Required ratio NPSHa / NPSHr', 'R', '1'],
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
  plot: ({ n, q }) => ({
    checked: i => `NPSHa against ${n(i.required_ratio)} times the maker's NPSHr of ${q(i, 'npshr_m')}`,
    still: 'the maker\'s NPSHr curve at the duty flow, dissolved gas, transient suction pressure and the suction-specific speed',
    limit: [{
      name: 'NPSH available', value: (i, r) => r.npsha_m, limitName: 'required ratio times NPSHr',
      limit: (i, r) => r.required_npsha_m, unit: 'm', minimum: true,
      // The saved verdict decides the row: a negative NPSHa gives a negative ratio the renderer would pass.
      verdict: r => r.pass_fail,
    }],
    sweep: { input: 'suction_loss_m', span: [0.5, 2], y: 'npsha_m', line: { key: 'required_npsha_m' } },
  }),
  // Accept the tool's inputs, its complete saved result and the shared number formatter.
  answer(i, r, n) {
    const fields = i?.discharge_pressure_kpa_abs === undefined ? suction : withDischarge;
    const invalid = validate(inputSchema, i) || crossCheck(i) || validate({
      type: 'object', properties: fields, required: Object.keys(fields), additionalProperties: false,
    }, r);
    if (invalid) throw new RefusedInput(invalid);
    return `NPSHa is ${n(r.npsha_m)} m, a ratio of ${n(r.margin_ratio)} to the maker's NPSHr. `
      + `The required ratio of ${n(r.required_ratio)} needs ${n(r.required_npsha_m)} m. ${verdicts[r.pass_fail]}`
      + (r.tdh_m === undefined ? '' : ` The total dynamic head is ${n(r.tdh_m)} m.`);
  },
};
