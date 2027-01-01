'use strict';

// Refused inputs and overflow fields for towline_load (read by tests/js/mcp-server.test.js).
const { SENTINEL } = require('./_sentinel');

module.exports = {
  badInputs: [
    ['missing bollard pull', a => { delete a.continuous_bollard_pull_t; }, /continuous_bollard_pull_t: field required/],
    ['missing towing area', a => { delete a.towing_area; }, /towing_area: field required/],
    ['unknown towing area', a => { a.towing_area = 'sheltered'; }, /towing_area: must be one of/],
    ['class society', a => { a.society = 'DNV'; }, /unknown field/],
    ['zero bollard pull', a => { a.continuous_bollard_pull_t = 0; }, /continuous_bollard_pull_t: must be at least 0.1/],
    ['bollard pull above the limit', a => { a.continuous_bollard_pull_t = SENTINEL; }, /continuous_bollard_pull_t: must be at most 1000/],
    ['text breaking load', a => { a.selected_mbl_t = 'about 200'; }, /selected_mbl_t: must be a number/],
    ['null breaking load', a => { a.selected_mbl_t = null; }, /selected_mbl_t: must not be null/],
  ],
  overflowFields: ['continuous_bollard_pull_t'],
};
