'use strict';

// Refused inputs and overflow fields for scale_index (read by tests/js/mcp-server.test.js, mcp-limits.test.js and
// mcp-unit-check.test.js). The tool gives no verdict, so it has no limitCases or unitSlips.

module.exports = {
  badInputs: [
    ['no temperature: none defaults', a => { delete a.temperature_f; }, /temperature_f: field required/],
    ['neither pH nor gas CO2', a => { delete a.co2_mole_fraction_gas; delete a.ph; }, /calcite needs either co2_mole_fraction_gas/],
    ['a negative calcium', a => { a.ca_mg_l = -1; }, /ca_mg_l: must be at least 0/],
    ['a zero pressure', a => { a.pressure_psia = 0; }, /pressure_psia: must be greater than 0/],
    ['a CO2 fraction above 1', a => { a.co2_mole_fraction_gas = 2; }, /co2_mole_fraction_gas/],
    ['a density below the dissolved solids', a => { a.density_g_ml = 0.05; }, /density_g_ml: the water mass/],
    ['a TDS below the dissolved ions', a => { a.tds_mg_l = 0; }, /tds_mg_l: 0 mg\/L is below the/],
    ['a temperature as text', a => { a.temperature_f = 'about 200'; }, /temperature_f: must be a number/],
    ['a coefficient override the tool does not take', a => { a.coefficients = {}; }, /unknown field/],
  ],
  overflowFields: ['temperature_f', 'pressure_psia'],
  // No code clause is applied: a published functional form with the engine's default coefficients.
  uncited: true,
};
