'use strict';

// Refused inputs and overflow fields for campaign_weather_downtime (read by tests/js/mcp-server.test.js).
const { SENTINEL } = require('./_sentinel');

module.exports = {
  badInputs: [
    ['missing record', a => { delete a.hs_m; }, /hs_m: field required/],
    ['missing activities', a => { delete a.activities; }, /activities: field required/],
    ['a negative wave height', a => { a.hs_m = [1, -1]; }, /hs_m/],
    ['a value above range', a => { a.hs_m = [1, SENTINEL]; }, /hs_m/],
    ['a first hour that is not on the hour', a => { a.first_hour_utc = '2026-01-01T00:30Z'; }, /first_hour_utc/],
    ['zero activity hours', a => { a.activities = [{ name: 'lift', hours: 0, hs_limit_m: 2 }]; }, /hours/],
    ['fractional activity hours', a => { a.activities = [{ name: 'lift', hours: 1.5, hs_limit_m: 2 }]; }, /hours/],
    ['two activities with one name', a => { a.activities = [a.activities[0], a.activities[0]]; }, /distinct names/],
    ['a wind limit without a wind record', a => { a.activities = [{ name: 'lift', hours: 6, hs_limit_m: 2, wind_limit_m_s: 15 }]; }, /wind_m_s/],
    ['a period record of another length', a => { a.tp_s = [8, 8]; }, /tp_s must have one value per hour/],
    ['a record with no UTC midnight', a => { a.first_hour_utc = '2026-01-01T01:00Z'; a.hs_m = [1, 1, 1]; }, /no UTC midnight/],
    ['a field the tool does not take', a => { a.resamples = 1000; }, /unknown field/],
  ],
  overflowFields: ['day_rate'],
  // A historical replay applies no code clause or limit: the limits are the user's (references name the engine).
  uncited: true,
};
