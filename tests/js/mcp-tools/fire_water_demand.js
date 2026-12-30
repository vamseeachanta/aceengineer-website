'use strict';

// Refused inputs and overflow fields for fire_water_demand (read by tests/js/mcp-server.test.js).
const { SENTINEL } = require('./_sentinel');

module.exports = {
  badInputs: [
    ['missing zones', a => { delete a.deluge_zones; }, /deluge_zones: field required/],
    ['no zone', a => { a.deluge_zones = []; }, /deluge_zones/],
    ['zero area', a => { a.deluge_zones[0].area_m2 = 0; }, /area_m2: must be greater than 0/],
    ['missing rate basis', a => { delete a.rate_basis; }, /rate_basis: field required/],
    ['blank clause', a => { a.rate_basis.clause = '  '; }, /rate_basis needs non-empty standard, edition and clause/],
    ['hydrants with no flow', a => { a.hydrant_count = 2; }, /hydrant_flow_m3_h must be positive when hydrant_count is positive/],
    ['hydrant flow with no basis', a => { a.hydrant_count = 1; a.hydrant_flow_m3_h = 60; }, /hydrant_basis needs non-empty/],
    ['a fraction of a hydrant', a => { a.hydrant_count = 1.5; }, /hydrant_count/],
    ['rate above range', a => { a.deluge_zones[0].application_rate_lpm_m2 = SENTINEL; }, /application_rate_lpm_m2: must be at most 1000/],
    ['a ring main with segments', a => { a.ring_main.segments = []; }, /unknown field/],
    ['a pump check', a => { a.pump_systems = []; }, /unknown field/],
  ],
  overflowFields: ['remote_pressure_required_kpa'],
  // No code clause is applied: rates come with the caller's basis, which the tool echoes in references.
  uncited: true,
};
