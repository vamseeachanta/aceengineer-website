'use strict';

// Property spec for drilling_riser_top_tension; the format is in _helpers.js.
const { uniform, pick } = require('./_helpers');

module.exports = {
  // Invented drilling risers whose weight exceeds the buoyancy, so that the slip-ring tension is positive.
  cases: r => ({
    riser_type: 'drilling',
    flooded_weight_kn: uniform(r, 5000, 25000),
    buoyancy_kn: uniform(r, 0, 4000),
    bore_m: uniform(r, 0.4, 0.55),
    mud_kg_m3: uniform(r, 1030, 2200),
    mud_column_m: uniform(r, 500, 3000),
    seawater_kg_m3: 1025,
    sea_column_m: uniform(r, 400, 500),
    tensioners: pick(r, [4, 6, 8, 12]),
    efficiency: uniform(r, 0.8, 1),
    fleet_factor: uniform(r, 1, 1.1),
  }),
  // More weight or mud raises the tension; more buoyancy or a better efficiency lowers it.
  dirs: {
    flooded_weight_kn: ['+top_tension_one_lost_kn', '+slip_ring_tension_min_kn'],
    mud_kg_m3: ['+top_tension_one_lost_kn'],
    buoyancy_kn: ['-top_tension_one_lost_kn'],
    efficiency: ['-top_tension_one_lost_kn'],
    fleet_factor: ['+top_tension_one_lost_kn'],
    tensioners: ['-tensioner_factor_one_lost'],
  },
};
