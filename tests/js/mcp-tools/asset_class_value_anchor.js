'use strict';

// Refused inputs and overflow fields for asset_class_value_anchor (read by tests/js/mcp-server.test.js).
const { SENTINEL } = require('./_sentinel');

module.exports = {
  badInputs: [
    ['a bond input for equities', a => { a.inputs.modified_duration = 7; }, /modified_duration is not an input of method equity_cape/],
    ['a missing equity input', a => { delete a.inputs.cape; }, /method equity_cape \(equities\) needs cape/],
    ['a scenario override of another method', a => { a.scenarios[0].overrides = { tbill_yield: 0.03 }; }, /scenarios\.base\.overrides: tbill_yield is not an input/],
    ['a rate in percent', a => { a.inputs.dividend_yield = 1.5; }, /inputs\.dividend_yield: must be at most 1 1\/yr/],
    ['an input as text with a unit', a => { a.inputs.cape = '30 x'; }, /inputs\.cape: must be a number/],
    ['no scenario basis', a => { delete a.scenarios[2].basis; }, /basis: field required/],
    ['a blank scenario basis', a => { a.scenarios[1].basis = '  '; }, /scenarios\.higher_inflation\.basis: state the basis/],
    ['a scenario given twice', a => { a.scenarios[2] = { ...a.scenarios[1] }; }, /policy_normalised not given/],
    ['two scenarios only', a => { a.scenarios.pop(); }, /scenarios: must have at least 3 items/],
    ['an unknown asset class', a => { a.asset_class = 'crypto'; }, /asset_class: must be one of/],
    ['horizon above range', a => { a.horizon_years = SENTINEL; }, /horizon_years: must be at most 50/],
  ],
  overflowFields: ['horizon_years'],
  // The methods are named works without clause locators; the tool says so in its references.
  uncited: true,
};
