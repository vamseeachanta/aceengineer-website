'use strict';

// Refused inputs and overflow fields for host_concept_screen (read by tests/js/mcp-server.test.js).
const { SENTINEL } = require('./_sentinel');

module.exports = {
  badInputs: [
    ['missing well count', a => { delete a.well_count; }, /well_count: field required/],
    ['fractional well count', a => { a.well_count = 8.5; }, /well_count: must be a whole number/],
    ['unknown fluid', a => { a.fluid_type = 'water'; }, /fluid_type: must be one of "oil", "gas", "condensate"/],
    ['zero depth', a => { a.water_depth_m = 0; }, /water_depth_m: must be greater than 0/],
    ['depth above range', a => { a.water_depth_m = SENTINEL; }, /water_depth_m: must be at most 4000/],
    ['all weights zero', a => { a.weights = { schedule: 0, rig_days: 0, intervention: 0 }; }, /at least one of schedule, rig_days and intervention/],
    ['a CAPEX weight is not offered', a => { a.weights = { capex: 0.35 }; }, /unknown field/],
    ['a host named twice', a => { a.candidates = ['TLP', 'TLP']; }, /candidates: name each host once/],
    ['an unknown host', a => { a.candidates = ['Jacket']; }, /must be one of/],
    ['negative distance', a => { a.distance_to_infra_km = -1; }, /distance_to_infra_km: must be at least 0/],
    ['text depth', a => { a.water_depth_m = '1500 m'; }, /water_depth_m: must be a number/],
  ],
  overflowFields: ['production_capacity_bopd'],
  // A rule-based ranking from the engine's generic defaults has no code clause to cite.
  uncited: true,
};
