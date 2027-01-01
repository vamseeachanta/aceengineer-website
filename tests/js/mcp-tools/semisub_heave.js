'use strict';

// Refused inputs and overflow fields for semisub_heave (read by tests/js/mcp-server.test.js).
const { SENTINEL } = require('./_sentinel');

module.exports = {
  badInputs: [
    ['missing added mass', a => { delete a.added_mass_t; }, /added_mass_t: field required/],
    ['zero mass', a => { a.mass_t = 0; }, /mass_t: must be greater than 0/],
    ['zero damping: omit it instead', a => { a.damping_kn_s_m = 0; }, /damping_kn_s_m: must be greater than 0/],
    ['added mass without a submerged member', a => { a.members = a.members.slice(4); }, /added_mass_t: no member is fully submerged/],
    ['mass in kg above range', a => { a.mass_t = 30700800; }, /mass_t: must be at most 500000/],
    ['pontoon coefficient is not offered', a => { a.pontoon_added_mass_coefficient = 1; }, /unknown field/],
    ['no members', a => { a.members = []; }, /members: must have at least 1 items/],
    ['coordinate above range', a => { a.members[0].x_m = SENTINEL; }, /members\.0\.x_m: must be at most 500/],
    ['diameter and length together', a => { a.members[0].diameter_m = 12; }, /members\.0: give diameter_m .* or length_m and width_m/],
    ['length without width', a => { delete a.members[0].width_m; }, /members\.0: give diameter_m/],
    ['member bottom above still water', a => { a.members[4].z_bottom_m = 2; }, /members\.4: z_bottom_m must be below still water/],
    ['member below the seabed', a => { a.water_depth_m = 15; }, /members\.0: z_bottom_m lies below the seabed/],
    ['no waterplane', a => { a.members = a.members.slice(0, 4); }, /no member pierces the water surface/],
    ['text mass', a => { a.mass_t = 'about 30700.8'; }, /mass_t: must be a number/],
  ],
  overflowFields: ['mass_t'],
};
