'use strict';

// Refused inputs and overflow fields for safety_incidence_rate (read by tests/js/mcp-server.test.js).
const { SENTINEL } = require('./_sentinel');

module.exports = {
  badInputs: [
    ['missing hours', a => { delete a.hours_worked; }, /hours_worked: field required/],
    ['zero hours', a => { a.hours_worked = 0; }, /hours_worked: must be greater than 0/],
    ['negative hours', a => { a.hours_worked = -1000; }, /hours_worked: must be greater than 0/],
    ['missing count', a => { delete a.incident_count; }, /incident_count: field required/],
    ['fractional count', a => { a.incident_count = 2.5; }, /incident_count: must be a whole number/],
    ['negative count', a => { a.incident_count = -1; }, /incident_count: must be at least 0/],
    ['fewer than 10 peer rates', a => { a.peer_rates = [1, 2, 3]; }, /peer_rates: must have at least 10 items/],
    ['a negative peer rate', a => { a.peer_rates = [-1, 1, 1, 1, 1, 1, 1, 1, 1, 1]; }, /peer_rates\.0: must be at least 0/],
    ['hours far above range', a => { a.hours_worked = SENTINEL * 1e12; }, /hours_worked: must be at most/],
  ],
  overflowFields: ['hours_worked'],
  // The BLS formula is a statistical convention with no code clause to cite.
  uncited: true,
};
