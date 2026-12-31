'use strict';

// Refused inputs and overflow fields for compressor_stage_power (read by tests/js/mcp-server.test.js).
const { SENTINEL } = require('./_sentinel');

module.exports = {
  badInputs: [
    ['discharge at the suction pressure', a => { a.discharge_p_psia = a.suction_p_psia; }, /discharge_p_psia: must exceed suction_p_psia/],
    ['k of one', a => { a.k_ratio = 1; }, /k_ratio: must be greater than 1/],
    ['an efficiency in percent', a => { a.reciprocating_efficiency = 82; }, /reciprocating_efficiency: must be at most 1/],
    ['a zero rate', a => { a.rate_mmscfd = 0; }, /rate_mmscfd: must be greater than 0/],
    ['no suction pressure', a => { delete a.suction_p_psia; }, /suction_p_psia: field required/],
    ['rate as text', a => { a.rate_mmscfd = 'about 24'; }, /rate_mmscfd: must be a number/],
    ['rate above range', a => { a.rate_mmscfd = SENTINEL; }, /rate_mmscfd: must be at most 2000/],
    ['a centrifugal efficiency is not an input', a => { a.polytropic_efficiency = 0.75; }, /unknown field/],
  ],
  overflowFields: ['rate_mmscfd', 'discharge_p_psia'],
};
