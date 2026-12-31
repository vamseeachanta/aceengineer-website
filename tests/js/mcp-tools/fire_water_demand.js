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
    ['a ring main of one segment', a => { a.ring_main.segments = [{ length_m: 100 }]; }, /segments: must have at least 2 items/],
    ['a segment with fittings', a => {
      delete a.ring_main.path_a_length_m; delete a.ring_main.path_b_length_m; delete a.ring_main.elevation_change_m;
      a.ring_main.segments = [{ length_m: 100, fittings: {} }, { length_m: 100 }]; a.ring_main.offtakes_m3_h = { 1: 420 };
    }, /unknown field/],
    ['segments with path lengths', a => {
      a.ring_main.segments = [{ length_m: 100 }, { length_m: 100 }]; a.ring_main.offtakes_m3_h = { 1: 420 };
    }, /either segments/],
    ['offtakes with no segments', a => { a.ring_main.offtakes_m3_h = { 1: 420 }; }, /need segments/],
    ['an offtake at no node', a => {
      delete a.ring_main.path_a_length_m; delete a.ring_main.path_b_length_m; delete a.ring_main.elevation_change_m;
      a.ring_main.segments = [{ length_m: 100 }, { length_m: 100 }]; a.ring_main.offtakes_m3_h = { 5: 420 };
    }, /the ring has nodes 0 to 1/],
    ['a pump check with no system', a => { a.pump_systems = []; }, /pump_systems: must have at least 1 item/],
    ['a pump check with no criteria', a => {
      a.pump_systems = [{ name: 'P1', flow_m3_h: 450, head_m: 120, common_mode: { power: 'g1' }, basis: a.rate_basis }];
    }, /redundancy must be given/],
  ],
  overflowFields: ['remote_pressure_required_kpa'],
  // No code clause is applied: rates come with the caller's basis, which the tool echoes in references.
  uncited: true,
};
