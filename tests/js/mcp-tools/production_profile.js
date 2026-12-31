'use strict';

// Refused inputs and overflow fields for production_profile (read by tests/js/mcp-server.test.js).
const { SENTINEL } = require('./_sentinel');

module.exports = {
  badInputs: [
    ['missing recoverable volume', a => { delete a.recoverable_bbl; }, /recoverable_bbl: field required/],
    ['missing economic limit: 0 must be given', a => { delete a.economic_limit_bopd; }, /economic_limit_bopd: field required/],
    ['more oil than recoverable', a => { a.recoverable_bbl = 1e7; }, /the profile produces 13,742,000 bbl in 6 years, more than recoverable_bbl/],
    ['recoverable volume in million barrels', a => { a.recoverable_bbl = 15; }, /multiplied by 1,000,000/],
    ['economic limit at the plateau rate', a => { a.economic_limit_bopd = 10000; }, /economic_limit_bopd must be below plateau_rate_bopd/],
    ['netback without investment', a => { delete a.investment; }, /give netback_per_bbl and investment together/],
    ['b above harmonic', a => { a.b_exponent = 1.5; }, /b_exponent: must be at most 1/],
    ['decline as a percentage above range', a => { a.nominal_decline_di_per_year = 15; }, /nominal_decline_di_per_year: must be at most 10/],
    ['fractional years', a => { a.years = 6.5; }, /years: must be a whole number, received 6.5 yr/],
    ['zero plateau rate', a => { a.plateau_rate_bopd = 0; }, /plateau_rate_bopd: must be greater than 0/],
    ['years above range', a => { a.years = 61; }, /years: must be at most 60/],
    ['ramp above range', a => { a.ramp_years = SENTINEL; }, /ramp_years: must be at most 20/],
    ['text rate', a => { a.plateau_rate_bopd = 'about 10000'; }, /plateau_rate_bopd: must be a number/],
    ['an effective decline field is not offered', a => { a.effective_decline_percent = 50; }, /unknown field/],
  ],
  overflowFields: ['plateau_rate_bopd'],
  // A profile from stated rates and integrals has no code clause to cite.
  uncited: true,
};
