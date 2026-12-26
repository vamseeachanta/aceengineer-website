'use strict';

// Property spec for tug_rom31_bollard_pull; the format is in _helpers.js.
const { uniform } = require('./_helpers');

module.exports = {
  // Invented harbour tugs inside one 5.4.4 band (2100 to 3331 CV, 1545 to 2450 kW), so the K_PF row is fixed even at 1.2 times the power.
  cases: r => ({ brake_power_kw: uniform(r, 1545, 2450), propeller: 'schottel' }),
  // More brake power gives more pull at a fixed K_PF.
  dirs: {
    brake_power_kw: ['+bollard_pull_t_min', '+bollard_pull_t_mid', '+bollard_pull_t_max', '+toolkit_bollard_pull_t'],
  },
  // Within a band the pull is proportional to the brake power; K_PF and the ratio to the toolkit do not change.
  scale: [
    { by: { brake_power_kw: 1.2 }, expect: { bollard_pull_t_mid: 1.2, kpf_mid: 1, toolkit_ratio_to_rom_mid: 1 } },
  ],
};
