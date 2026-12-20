'use strict';

// Property spec for riser_min_top_tension; the format is in _helpers.js.
const { uniform, pick } = require('./_helpers');

module.exports = {
  // Invented drilling risers in 300 to 1,900 m of water; the mud level is 10 to 40 m above the sea surface.
  cases: r => {
    const water = uniform(r, 300, 1900);
    const n = pick(r, [4, 6, 8, 12, 16]);
    return {
      riser_type: 'drilling',
      steel_submerged_weight_kn: water * uniform(r, 3, 5),
      buoyancy_uplift_kn: water * uniform(r, 0, 3),
      internal_diameter_m: pick(r, [0.4826, 0.4953, 0.508]),
      mud_density_kg_m3: uniform(r, 1030, 2400),
      mud_column_m: water + uniform(r, 10, 40),
      seawater_column_m: water,
      n_tensioners: n,
      efficiency: uniform(r, 0.8, 1),
      fleet_angle_factor: uniform(r, 1, 1.1),
    };
  },
  // More steel, heavier mud, or a larger fleet angle never lowers the tension; more foam or a higher efficiency never raises it.
  dirs: {
    steel_submerged_weight_kn: ['+slip_ring_tension_kn', '+minimum_top_tension_kn'],
    mud_density_kg_m3: ['+contents_kn', '+minimum_top_tension_kn'],
    buoyancy_uplift_kn: ['-slip_ring_tension_kn', '-minimum_top_tension_kn'],
    fleet_angle_factor: ['+minimum_top_tension_kn', '+top_tension_none_lost_kn'],
    efficiency: ['-minimum_top_tension_kn', '-top_tension_none_lost_kn'],
  },
  step: { efficiency: x => Math.min(1, x * 1.05), fleet_angle_factor: x => Math.min(1.5, x * 1.02) },
  // The rule is linear: doubling both weights and both columns doubles the tension and keeps the tensioner factor.
  scale: [{ by: { steel_submerged_weight_kn: 2, buoyancy_uplift_kn: 2, mud_column_m: 2, seawater_column_m: 2 }, expect: { slip_ring_tension_kn: 2, minimum_top_tension_kn: 2, tensioner_system_factor: 1 } }],
};
