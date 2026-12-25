'use strict';

// Property spec for pile_axial_capacity_clay; the format is in _helpers.js.
const { uniform } = require('./_helpers');

module.exports = {
  cases: r => ({ outside_diameter_m: uniform(r, 0.5, 3), embedded_length_m: uniform(r, 10, 100), undrained_shear_strength_kpa: uniform(r, 10, 200), effective_overburden_kpa: uniform(r, 20, 800), wall_thickness_m: 0.025 }),
  // Exception (API alpha method): a larger effective overburden raises alpha and the shaft friction.
  dirs: {
    outside_diameter_m: ['+total_capacity_kn'],
    embedded_length_m: ['+total_capacity_kn', '+end_bearing_kn'],
    undrained_shear_strength_kpa: ['+total_capacity_kn', '+shaft_friction_kn', '+end_bearing_kn'],
  },
  // The tip of an open-ended pile is the lesser of plugged and unplugged resistance, and the unplugged one includes
  // internal shaft friction, so the end bearing rises with length; only the shaft friction scales with it.
  scale: [{ by: { embedded_length_m: 2 }, expect: { shaft_friction_kn: 2 } }],
};
