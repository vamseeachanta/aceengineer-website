'use strict';

// Refused inputs and overflow fields for lng_cargo_economics (read by tests/js/mcp-server.test.js).
const { SENTINEL } = require('./_sentinel');

module.exports = {
  badInputs: [
    ['missing capital cost', a => { delete a.capex_usd; }, /capex_usd: field required/],
    ['missing destination price', a => { delete a.des_price_usd_per_mmbtu; }, /des_price_usd_per_mmbtu: field required/],
    ['a zero Henry Hub price', a => { a.hh_usd_per_mmbtu = 0; }, /hh_usd_per_mmbtu/],
    ['utilisation above 120 %', a => { a.utilisation = 1.5; }, /utilisation/],
    ['a fill above the ship volume', a => { a.fill = 1.1; }, /fill/],
    ['a fuel share of 1', a => { a.fuel_share = 1; }, /fuel_share/],
    ['a term above 60 years', a => { a.term_years = 61; }, /term_years/],
    ['a fractional term', a => { a.term_years = 20.5; }, /term_years/],
    ['a discount rate in percent', a => { a.discount_rate = 8; }, /discount_rate/],
    ['a contracted share above 1', a => { a.contracted_share = SENTINEL; }, /contracted_share/],
    ['a field the tool does not take', a => { a.routes = []; }, /unknown field/],
  ],
  overflowFields: ['capex_usd', 'cargo_m3', 'charter_usd_per_d'],
  // Screening arithmetic with no code clause: the references name the engine.
  uncited: true,
};
