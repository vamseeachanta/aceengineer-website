'use strict';

// Property spec for padeye_check; the format is in _helpers.js.
const { uniform, logUniform } = require('./_helpers');

module.exports = {
  // Invented padeyes: pins of 20 mm to 200 mm, holes 2 % to 8 % larger, a main plate of radius 1.6 to 2.5 pin
  // diameters and a pair of cheek plates of smaller radius; loads of 10 kN to 5 MN.
  cases: r => {
    const pin = logUniform(r, 20, 200);
    const hole = pin * uniform(r, 1.02, 1.08);
    const radius = pin * uniform(r, 1.6, 2.5);
    return {
      load_n: logUniform(r, 1e4, 5e6),
      pin_mm: pin,
      hole_mm: hole,
      plates: [
        { radius_mm: radius, thickness_mm: logUniform(r, 10, 100), count: 1 },
        { radius_mm: radius * uniform(r, 0.7, 0.95), thickness_mm: logUniform(r, 5, 50), count: 2 },
      ],
    };
  },
  // More load raises the bearing stress; a larger pin lowers it; a larger hole cuts both ligament areas.
  dirs: {
    load_n: ['+bearing_stress_mpa'],
    pin_mm: ['-bearing_stress_mpa'],
    hole_mm: ['-pullout_shear_area_mm2', '-net_tension_area_mm2'],
  },
  // Bearing stress is linear in the load; the areas do not depend on it.
  scale: [
    { by: { load_n: 2 }, expect: { bearing_stress_mpa: 2, pullout_shear_area_mm2: 1, net_tension_area_mm2: 1 } },
  ],
};
