'use strict';

// Refused inputs and overflow fields for after_tax_field_value (read by tests/js/mcp-server.test.js).
const { SENTINEL } = require('./_sentinel');

module.exports = {
  badInputs: [
    ['missing tax rate', a => { delete a.tax_rate_percent; }, /tax_rate_percent: field required/],
    ['missing amortisation years', a => { delete a.amortisation_years; }, /amortisation_years: field required/],
    ['opex for fewer years than production', a => { a.opex_usd_million = [0, 20]; }, /opex_usd_million: give one value per year, 5 as in production_mmbbl/],
    ['a tax rate as a fraction times 100 twice', a => { a.tax_rate_percent = 2100; }, /tax_rate_percent: must be at most 100/],
    ['an expensed share in percent', a => { a.expensed_fraction = 85; }, /expensed_fraction: must be at most 1/],
    ['zero amortisation years', a => { a.amortisation_years = 0; }, /amortisation_years: must be at least 1/],
    ['a negative price', a => { a.price_usd_per_bbl[1] = -70; }, /price_usd_per_bbl\.1: must be at least 0/],
    ['a discount rate in thousands', a => { a.discount_rate_percent = SENTINEL; }, /discount_rate_percent: must be at most 100/],
  ],
  overflowFields: ['discount_rate_percent'],
  // Tax, NPV and IRR are arithmetic on the user's numbers; no code clause is cited.
  uncited: true,
};
