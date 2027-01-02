'use strict';

// Refused inputs and overflow fields for development_type_compare (read by tests/js/mcp-server.test.js).
const { SENTINEL } = require('./_sentinel');

module.exports = {
  badInputs: [
    ['missing tax rate', a => { delete a.tax_rate_percent; }, /tax_rate_percent: field required/],
    ['one case only', a => { a.cases = a.cases.slice(0, 1); }, /cases: must have at least 2 items/],
    ['opex for fewer years than production', a => { a.cases[1].opex_usd_million = [0, 18]; }, /B: opex_usd_million: give one value per year, 5 as in production_mmbbl/],
    ['a repeated case label', a => { a.cases[1].label = 'A'; }, /each case needs its own label/],
    ['uptime in percent', a => { a.cases[0].uptime = 95; }, /cases\.0\.uptime: must be at most 1/],
    ['zero uptime', a => { a.cases[0].uptime = 0; }, /cases\.0\.uptime: must be greater than 0/],
    ['an expensed share in percent', a => { a.expensed_fraction = 85; }, /expensed_fraction: must be at most 1/],
    ['a discount rate in thousands', a => { a.discount_rate_percent = SENTINEL; }, /discount_rate_percent: must be at most 100/],
  ],
  overflowFields: ['discount_rate_percent'],
  // NPV and break-even values are arithmetic on the user's numbers; no code clause is cited.
  uncited: true,
};
