'use strict';

// Refused inputs and overflow fields for hull_resistance_holtrop (read by tests/js/mcp-server.test.js).
const { SENTINEL } = require('./_sentinel');

module.exports = {
  badInputs: [
    ['no speeds', a => { a.speeds_knots = []; }, /speeds_knots: must have at least 1 items/],
    ['no forward draught: an input, never assumed', a => { delete a.draft_forward_m; }, /draft_forward_m: field required/],
    ['a zero speed', a => { a.speeds_knots = [0]; }, /speeds_knots\.0: must be greater than 0/],
    ['a speed in m/s times 10', a => { a.speeds_knots = [SENTINEL]; }, /speeds_knots\.0: must be at most 60/],
    ['displacement in tonnes on a small hull', a => { a.displacement_volume_m3 = 70000; }, /block coefficient/],
    ['a waterplane coefficient of 1', a => { a.waterplane_coefficient = 1; }, /waterplane_coefficient: must be less than 1/],
    ['a bulb above 0.6 of the forward draught', a => { a.bulb_centre_height_m = 6.5; }, /bulb_centre_height_m: exceeds 0\.6/],
    ['a transom larger than the midship section', a => { a.transom_area_m2 = 400; }, /transom_area_m2: exceeds the midship area/],
    ['two areas and one factor', a => { a.appendage_areas_m2 = [50, 10]; }, /appendage_form_factors: must match/],
    ['length as text', a => { a.length_waterline_m = 'about 205'; }, /length_waterline_m: must be a number/],
    ['a shallow-water depth is not offered', a => { a.water_depth_m = 30; }, /unknown field/],
  ],
  overflowFields: ['length_waterline_m', 'beam_m'],
};
