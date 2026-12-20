'use strict';

// Refused inputs and overflow fields for sea_state_response (read by tests/js/mcp-server.test.js).
const { SENTINEL } = require('./_sentinel');

module.exports = {
  badInputs: [
    ['missing duration', a => { delete a.exposure_hours; }, /exposure_hours: field required/],
    ['JONSWAP without gamma', a => { delete a.gamma; }, /gamma is required for a JONSWAP spectrum/],
    ['gamma with Pierson-Moskowitz', a => { a.spectrum = 'pierson_moskowitz'; }, /gamma applies to a JONSWAP spectrum only/],
    ['gamma above 7', a => { a.gamma = 8; }, /gamma: must be at most 7/],
    ['table too narrow for the spectrum', a => { a.rao = a.rao.filter(r => r.period_s >= 6); }, /which hold 90\.2 % of the spectrum energy; at least 95 % is needed/],
    ['table misses the peak', a => { a.rao = a.rao.filter(r => r.period_s >= 12); }, /misses the spectral peak at Tp = 10 s/],
    ['a period twice', a => { a.rao.push({ period_s: 10, amplitude: 0.7 }); }, /the period 10 s appears twice/],
    ['two rows only', a => { a.rao = a.rao.slice(0, 2); }, /rao: must have at least 3 items/],
    ['exposure of a few cycles (review of #473)', a => { a.exposure_hours = 0.01; }, /holds 3\.5\d* response cycles of 10\.2 s; the largest-response estimate needs at least 10/],
    ['zero RAO everywhere', a => { a.rao = a.rao.map(r => ({ ...r, amplitude: 0 })); }, /every amplitude in the band of the sea state is zero/],
    ['frequency given as period', a => { a.rao[0].period_s = 0.5; }, /rao\.0\.period_s: must be at least 1/],
    ['Hs above range', a => { a.hs_m = SENTINEL; }, /hs_m: must be at most 25/],
    ['unknown spectrum', a => { a.spectrum = 'bretschneider'; }, /spectrum: must be one of/],
    ['text Hs', a => { a.hs_m = '3'; }, /hs_m: must be a number/],
  ],
  overflowFields: ['hs_m'],
  uncited: true,
};
