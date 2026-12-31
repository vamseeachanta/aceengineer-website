'use strict';

// Refused inputs and overflow fields for tug_rom31_speed_thrust (read by tests/js/mcp-server.test.js).

module.exports = {
  badInputs: [
    ['a speed above the figure 100 % speed', a => { a.speed_fraction = 1.01; }, /speed_fraction: must be at most 1/],
    ['an unknown propulsion system', a => { a.propeller = 'rotor'; }, /propeller: must be one of/],
    ['no speed', a => { delete a.speed_fraction; }, /speed_fraction: field required/],
    ['zero bollard pull', a => { a.bollard_pull_t = 0; }, /bollard_pull_t: must be greater than 0/],
    ['the brake power is not an input', a => { a.brake_power_kw = 1000; }, /unknown field/],
  ],
  overflowFields: ['speed_fraction', 'bollard_pull_t'],
};
