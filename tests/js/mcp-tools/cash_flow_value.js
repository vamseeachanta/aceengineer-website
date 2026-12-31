'use strict';

// Refused inputs and overflow fields for cash_flow_value (read by tests/js/mcp-server.test.js).
const { SENTINEL } = require('./_sentinel');

module.exports = {
  badInputs: [
    ['missing rate', a => { delete a.discount_rate_percent; }, /discount_rate_percent: field required/],
    ['missing period', a => { delete a.period; }, /period: field required/],
    ['quarterly period', a => { a.period = 'quarterly'; }, /period: must be one of/],
    ['one flow', a => { a.cash_flows = [-1000]; }, /cash_flows: must have at least 2 items/],
    ['rate of -100 %', a => { a.discount_rate_percent = -100; }, /discount_rate_percent: must be at least -99/],
    ['rate as a factor in thousands', a => { a.discount_rate_percent = SENTINEL; }, /discount_rate_percent: must be at most 1000/],
    ['text in a flow', a => { a.cash_flows[1] = 'about 300'; }, /cash_flows\.1: must be a number/],
  ],
  overflowFields: ['discount_rate_percent'],
  // NPV, IRR and payback are textbook definitions with no code clause to cite.
  uncited: true,
};
