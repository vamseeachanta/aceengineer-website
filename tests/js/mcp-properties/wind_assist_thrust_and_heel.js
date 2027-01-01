'use strict';

// Property spec for wind_assist_thrust_and_heel; the format is in _helpers.js.
const { uniform, pick } = require('./_helpers');

module.exports = {
  // Invented rigs and tables: 2 to 4 rows, settings increasing, apparent or true wind at the rig.
  cases: r => {
    const n = pick(r, [2, 3, 4]);
    let setting = uniform(r, 0, 2);
    const table = Array.from({ length: n }, () => {
      setting += uniform(r, 0.5, 2);
      return { setting, cl: uniform(r, 0, 10), cd: uniform(r, 0, 5) };
    });
    return {
      rig_type: pick(r, ['rotor_sail', 'wing_sail']), area_m2: uniform(r, 50, 800), count: pick(r, [1, 2, 4]),
      heel_lever_m: uniform(r, 5, 40), table, table_source: 'random table', table_locator: 'property test',
      ship_speed_mps: uniform(r, 0, 10), wind_reference: pick(r, ['apparent', 'true_at_rig']),
      wind_speed_mps: uniform(r, 1, 25), wind_angle_deg: uniform(r, 0, 360),
    };
  },
  // Every force is q A C: doubling the area per unit doubles each force and moment; the lever scales the moment only.
  scale: [
    { by: { area_m2: 2 }, expect: { total_area_m2: 2, 'best_thrust.thrust_n': 2, 'worst_heel.heel_moment_nm': 2,
      'worst_heel.side_force_n': 2 } },
    { by: { heel_lever_m: 2 }, expect: { 'worst_heel.heel_moment_nm': 2, 'best_thrust.thrust_n': 1 } },
  ],
  dirs: {},
};
