'use strict';

// Refused inputs and overflow fields for padeye_check (read by tests/js/mcp-server.test.js, mcp-limits.test.js and
// mcp-unit-check.test.js). The tool gives no verdict, so it has no limitCases or unitSlips.

module.exports = {
  badInputs: [
    ['no pin diameter: none defaults', a => { delete a.pin_mm; }, /pin_mm: field required/],
    ['a hole smaller than the pin', a => { a.hole_mm = 85; }, /hole_mm: the hole must not be smaller than the pin/],
    ['a plate radius inside the hole', a => { a.plates[1].radius_mm = 40; }, /radius_mm: plate 2: the radius must exceed half the hole diameter/],
    ['a zero plate thickness', a => { a.plates[0].thickness_mm = 0; }, /thickness_mm: must be greater than 0/],
    ['no plates', a => { a.plates = []; }, /plates/],
    ['a negative load', a => { a.load_n = -1; }, /load_n: must be at least 0/],
    ['a load as text', a => { a.load_n = 'about 500000'; }, /load_n: must be a number/],
    ['a field the engine does not take', a => { a.yield_mpa = 355; }, /unknown field/],
  ],
  overflowFields: ['load_n', 'pin_mm'],
  // No code clause is applied: nominal statics and section properties with the caller's geometry.
  uncited: true,
};
