'use strict';

module.exports = {
  badInputs: [
    ['no systems', a => { a.pump_systems = []; }, /pump_systems: must have at least 1 item/],
    ['no criteria', a => { delete a.redundancy_basis; }, /redundancy_basis: field required/],
    ['blank project clause', a => { a.redundancy_basis.clause = ' '; }, /redundancy_basis needs non-empty/],
    ['blank pump record', a => { a.pump_systems[0].basis.standard = ' '; }, /basis needs non-empty/],
    ['zero pressure', a => { a.pump_discharge_pressure_kpa = 0; }, /pressure_kpa: must be greater than 0/],
    ['zero flow', a => { a.demand_m3_h = 0; }, /demand_m3_h: must be greater than 0/],
    ['fractional count', a => { a.required_independent_systems = 1.5; }, /must be a whole number/],
    ['blank source', a => { a.pump_systems[0].common_mode.power = ' '; }, /common_mode.*non-empty/],
  ],
  overflowFields: ['demand_m3_h', 'pump_discharge_pressure_kpa'],
  // Project clauses and test records are supplied by the caller.
  uncited: true,
};
