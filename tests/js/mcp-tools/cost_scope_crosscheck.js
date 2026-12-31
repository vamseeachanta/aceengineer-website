'use strict';

// Refused inputs for cost_scope_crosscheck (read by tests/js/mcp-server.test.js).
const { SENTINEL } = require('./_sentinel');

module.exports = {
  badInputs: [
    ['nothing to compare', a => { delete a.quantities; delete a.quotes; }, /quantities and quotes: at least one quantity or quote is required\. Give a quantity/],
    ['empty quantities', a => { a.quantities = {}; delete a.quotes; }, /quantities and quotes: at least one quantity or quote is required\. Give a quantity/],
    ['project name', a => { a.name = 'x'; }, /unknown field/],
    ['unknown quantity', a => { a.quantities.jumpers = 3; }, /unknown field/],
    ['unknown development type', a => { a.development_type = 'tieback'; }, /development_type: must be one of/],
    ['SURF length in metres', a => { a.quantities.surf_km = 30000; }, /quantities\.surf_km: must be at most 1000/],
    ['part of a well', a => { a.quantities.wells = 4.5; }, /quantities\.wells: must be a whole number/],
    ['negative length', a => { a.quantities.tieback_km = -1; }, /quantities\.tieback_km: must be at least 0/],
    ['weight above range', a => { a.quantities.host_tonnes = SENTINEL * 1000; }, /quantities\.host_tonnes: must be at most 1000000/],
    ['quote in USD, not millions', a => { a.quotes.surf_km.value = 250000000; }, /quotes\.surf_km\.value: must be at most 100000/],
    ['zero quote', a => { a.quotes.trees.value = 0; }, /quotes\.trees\.value: must be greater than 0/],
    ['quote without its quantity', a => { delete a.quantities.trees; }, /quotes\.trees needs quantities\.trees above 0/],
    ['quote for zero trees', a => { a.quantities.trees = 0; }, /quotes\.trees needs quantities\.trees above 0/],
    ['project quote without wells', a => { delete a.quantities.wells; }, /quotes\.project_capex needs quantities\.wells above 0/],
    ['quote without a money year', a => { delete a.quotes.trees.money_year; }, /quotes\.trees\.money_year: field required/],
    ['quote without a currency', a => { delete a.quotes.trees.currency; }, /quotes\.trees\.currency: field required/],
    ['currency symbol', a => { a.quotes.trees.currency = '$'; }, /quotes\.trees\.currency: must match the pattern/],
    ['money year before the indices', a => { a.quotes.trees.money_year = 1997; }, /quotes\.trees\.money_year: must be at least 1998/],
    ['money year after the indices', a => { a.quotes.trees.money_year = 2027; }, /quotes\.trees\.money_year: must be at most 2026/],
    ['operating cost without its scope', a => { a.quotes.opex_per_boe = { value: 14, currency: 'USD', money_year: 2026 }; }, /quotes\.opex_per_boe\.cost_scope: field required/],
    ['text quote', a => { a.quotes.trees.value = 'about 80'; }, /quotes\.trees\.value: must be a number/],
    ['blank region', a => { a.region = ' '; }, /region: must match the pattern/],
    ['quote over a vanishing quantity', a => { a.quantities.surf_km = Number.MIN_VALUE; }, /numeric range/],
  ],
  overflowFields: ['water_depth_m'],
};
