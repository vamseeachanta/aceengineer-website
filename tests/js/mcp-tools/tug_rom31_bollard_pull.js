'use strict';

// Refused inputs and overflow fields for tug_rom31_bollard_pull (read by tests/js/mcp-server.test.js).

module.exports = {
  badInputs: [
    ['zero brake power', a => { a.brake_power_kw = 0; }, /brake_power_kw: must be greater than 0/],
    ['an unknown propeller row', a => { a.propeller = 'rotor'; }, /propeller: must be one of/],
    ['no propeller', a => { delete a.propeller; }, /propeller: field required/],
    ['power as text', a => { a.brake_power_kw = 'about 1000'; }, /brake_power_kw: must be a number/],
    ['a speed is not an input', a => { a.speed_kn = 4; }, /unknown field/],
  ],
  overflowFields: ['brake_power_kw'],
};
