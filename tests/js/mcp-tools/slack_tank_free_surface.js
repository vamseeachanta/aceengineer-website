'use strict';

// Refused inputs and overflow fields for slack_tank_free_surface (read by tests/js/mcp-server.test.js).

module.exports = {
  badInputs: [
    ['no tanks', a => { a.tanks = []; }, /tanks: must have at least 1 items/],
    ['a tank without a fill state', a => { delete a.tanks[0].fill_state; }, /fill_state: field required/],
    ['a fill state the method does not know', a => { a.tanks[0].fill_state = 'half'; }, /fill_state/],
    ['a liquid density in kg/m3', a => { a.tanks[0].liquid_density_t_m3 = 850; }, /liquid_density_t_m3: must be at most 3/],
    ['zero compartments', a => { a.tanks[0].compartments = 0; }, /compartments: must be at least 1/],
    ['a zero breadth', a => { a.tanks[0].breadth_m = 0; }, /breadth_m: must be greater than 0/],
    ['no solid GM and no KM', a => { delete a.solid_gm_m; }, /solid_gm_m: give solid_gm_m, or both km_m and kg_m/],
    ['a displaced volume without water density', a => { delete a.water_density_t_m3; }, /water_density_t_m3: displaced_volume_m3 needs/],
    ['a field the engine does not take', a => { a.roll_deg = 5; }, /unknown field/],
    ['a heel without the tank height', a => { a.heel_deg = 10; }, /height_m: tank 1: height_m is required with heel_deg/],
    ['a heel of 90 deg', a => { a.heel_deg = 90; }, /heel_deg: must be less than 90/],
    ['a slack tank filled to its top', a => { Object.assign(a.tanks[0], { height_m: 5, fill_height_m: 5 }); a.heel_deg = 10; },
      /fill_height_m: tank 1: fill_height_m must be below height_m/],
  ],
  overflowFields: ['solid_gm_m', 'displaced_volume_m3'],
  // No code clause is applied: a textbook relation (USNA EN400 §4.8.3), named in references. The 2008 IS Code
  // Part B, 3.1 sets when the correction is made, not the formula; it is stated in the limits, not cited.
  uncited: true,
};
