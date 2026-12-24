'use strict';

// Refused inputs and overflow fields for extreme_wave_height (read by tests/js/mcp-server.test.js).
const { SENTINEL } = require('./_sentinel');

module.exports = {
  badInputs: [
    ['nine years', a => { a.annual_maxima_m = a.annual_maxima_m.slice(0, 9); }, /annual_maxima_m: must have at least 10 items/],
    ['missing return periods', a => { delete a.return_periods_years; }, /return_periods_years: field required/],
    ['constant maxima', a => { a.annual_maxima_m = a.annual_maxima_m.map(() => 7); }, /the yearly maxima must vary/],
    ['zero height', a => { a.annual_maxima_m[0] = 0; }, /annual_maxima_m\.0: must be greater than 0/],
    ['height in feet above range', a => { a.annual_maxima_m[3] = SENTINEL; }, /annual_maxima_m\.3: must be at most 40/],
    ['return period of one year', a => { a.return_periods_years = [1]; }, /return_periods_years\.0: must be greater than 1/],
    ['eleven return periods', a => { a.return_periods_years = [2, 5, 10, 20, 25, 50, 100, 200, 500, 1000, 2000]; }, /must have at most 10 items/],
    ['a single number for the maxima', a => { a.annual_maxima_m = 7; }, /annual_maxima_m: must be array, received 7 m/],
  ],
  overflowFields: [],
};
