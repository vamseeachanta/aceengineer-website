'use strict';

// Property spec for riser_top_tension; the format is in _helpers.js.
const { uniform, pick } = require('./_helpers');

module.exports = {
  // Invented risers with little buoyancy, so that no draw has net uplift at the slip ring.
  cases: r => ({
    riser_type: 'drilling',
    weight_kn: uniform(r, 1000, 8000),
    buoyancy_kn: uniform(r, 0, 800),
    bore_area_m2: uniform(r, 0.1, 0.25),
    mud_kn_m3: uniform(r, 10.5, 22),
    mud_column_m: uniform(r, 500, 3000),
    water_kn_m3: 10.05,
    water_column_m: uniform(r, 100, 480),
    tensioners: pick(r, [4, 6, 8, 16]),
    n_lost: pick(r, [0, 1, 2]),
    efficiency: uniform(r, 0.8, 1),
    fleet_factor: uniform(r, 1, 1.1),
  }),
  // More weight, more mud or more units lost never lowers the tension; more lift or a better efficiency never raises it.
  dirs: {
    weight_kn: ['+slip_ring_tension_kn', '+minimum_top_tension_kn'],
    mud_kn_m3: ['+minimum_top_tension_kn'],
    n_lost: ['+minimum_top_tension_kn', '+tensioner_system_factor'],
    buoyancy_kn: ['-minimum_top_tension_kn'],
    efficiency: ['-minimum_top_tension_kn'],
    fleet_factor: ['+minimum_top_tension_kn'],
  },
  step: { n_lost: x => x + 1 },
  // The tension is linear in the weights, the lift and the bore area together.
  scale: [{ by: { weight_kn: 2, buoyancy_kn: 2, bore_area_m2: 2 }, expect: { minimum_top_tension_kn: 2, slip_ring_tension_kn: 2 } }],
};
