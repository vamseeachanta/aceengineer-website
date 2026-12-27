'use strict';

// Refused inputs and overflow fields for plate_anchor_design_check (read by tests/js/mcp-server.test.js).

module.exports = {
  badInputs: [
    ['no tension', a => { a.mean_tension_kn = 0; a.dynamic_tension_kn = 0; },
      /mean_tension_kn, dynamic_tension_kn: at least one must be greater than 0/],
    ['zero static resistance', a => { a.static_resistance_kn = 0; }, /static_resistance_kn: must be greater than 0/],
    ['an SLS limit state', a => { a.limit_state = 'SLS'; }, /limit_state/],
    ['consequence class 3', a => { a.consequence_class = 'CC3'; }, /consequence_class/],
    ['fewer than one equivalent cycle', a => { a.neqv = 0.5; }, /neqv: must be at least 1/],
    ['OCR below 1', a => { a.ocr = 0.9; }, /ocr: must be at least 1/],
    ['zero Ucy0', a => { a.ucy0 = 0; }, /ucy0: must be greater than 0/],
    // A mean-dominated tension with a strong clay: x = (Td,mean / Td) Ucy has no root in [0, 1].
    ['no tau ratio in [0, 1]', a => { a.dynamic_tension_kn = 0; a.ucy0 = 3; }, /Ucy is not established/],
  ],
  overflowFields: ['static_resistance_kn', 'mean_tension_kn'],
  unitSlips: [
    [{ mean_tension_kn: 1, dynamic_tension_kn: 0.5 }, 'mean_tension_kn + dynamic_tension_kn', 'resistance_adequate', 'tensions in MN'],
  ],
  limitCases: [
    // Rs scaled so that Rd = Td / s: s = 1 puts Rd at Td, s above 1 below it (Ucy does not depend on Rs).
    ['design resistance', (s, tool) => {
      const { design_tension_kn: td, design_resistance_kn: rd } = tool.compute(tool.example).result;
      return { ...tool.example, static_resistance_kn: tool.example.static_resistance_kn * (td / rd) / s };
    }, 'resistance_adequate', true, false],
  ],
};
