'use strict';

// Refused inputs and overflow fields for energization_readiness_check (read by tests/js/mcp-server.test.js).
// No clause, section or table numbers are held (the engine cites document and section names only), so the tool
// publishes no citation records: digitalmodel#8066 lists the clause-level locators as not established.

module.exports = {
  badInputs: [
    ['an unknown record name', a => { a.test_records_present = ['megger_test']; }, /test_records_present\.0: must be one of/],
    ['an unknown equipment type', a => { a.equipment_type = 'busway'; }, /equipment_type: must be one of/],
    ['a negative ground resistance', a => { a.grounding_resistance_ohm = -1; }, /grounding_resistance_ohm: must be at least 0/],
    ['a zero ground-resistance limit', a => { a.ground_resistance_limit_ohm = 0; }, /ground_resistance_limit_ohm: must be greater than 0/],
    ['text for a yes-or-no gate', a => { a.as_builts = 'yes'; }, /as_builts: must be a boolean/],
    ['no records list', a => { delete a.test_records_present; }, /test_records_present/],
    ['a sign-off is not an input', a => { a.sign_off = true; }, /unknown field/],
  ],
  overflowFields: ['grounding_resistance_ohm'],
  uncited: true,
};
