'use strict';

// Refused inputs, overflow fields and verdict cases for pump_suction_npsh (read by tests/js/mcp-server.test.js,
// mcp-limits.test.js and mcp-unit-check.test.js).

module.exports = {
  badInputs: [
    ['no required ratio: no margin defaults', a => { delete a.required_ratio; }, /required_ratio: field required/],
    ['no basis for the ratio', a => { delete a.ratio_basis; }, /ratio_basis: field required/],
    ['a blank basis for the ratio', a => { a.ratio_basis = '  '; }, /ratio_basis: state the source/],
    ['a ratio below 1', a => { a.required_ratio = 0.9; }, /required_ratio: must be at least 1/],
    ['a zero NPSHr', a => { a.npshr_m = 0; }, /npshr_m: must be greater than 0/],
    ['a gauge surface pressure of zero', a => { a.surface_pressure_kpa_abs = 0; }, /surface_pressure_kpa_abs: must be greater than 0/],
    ['liquid boiling at the surface', a => { a.vapour_pressure_kpa_abs = 120; }, /vapour_pressure_kpa_abs: exceeds surface_pressure_kpa_abs/],
    ['a negative suction loss', a => { a.suction_loss_m = -1; }, /suction_loss_m: must be at least 0/],
    ['discharge pressure without its height and loss', a => { delete a.discharge_height_m; }, /discharge_height_m: the total head needs/],
    ['density as text with a unit', a => { a.density_kg_m3 = '998 kg/m3'; }, /density_kg_m3: must be a number/],
    ['a field the engine does not take', a => { a.discharge_velocity_m_s = 2; }, /unknown field/],
  ],
  overflowFields: ['surface_pressure_kpa_abs', 'npshr_m'],
  // Required ratio s times NPSHa / NPSHr of the example (NPSHr 4 m, so the product is exact): pass at the limit,
  // fail beyond it.
  limitCases: [
    ['required NPSHa', (s, tool) => {
      const npsha = (101325 - 2300) / (998 * 9.80665) + (2 - 0.8);
      return { ...tool.example, required_ratio: s * npsha / 4 };
    }, 'pass_fail', 'PASS', 'FAIL'],
  ],
  // A density in t/m3 gives a huge pressure head: a pass is withheld.
  unitSlips: [
    [{ density_kg_m3: 1 }, 'density_kg_m3', 'pass_fail', 'density in t/m3, not kg/m3'],
  ],
  // No code clause is applied: an energy balance with the caller's margin.
  uncited: true,
};
