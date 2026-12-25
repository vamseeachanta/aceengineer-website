'use strict';

// Property spec for tank_sloshing_period; the format is in _helpers.js.
const { uniform } = require('./_helpers');

module.exports = {
  cases: r => { const d = uniform(r, 2, 80); return { tank_diameter_m: d, liquid_height_m: d * uniform(r, 0.05, 2) }; },
  dirs: { tank_diameter_m: ['+convective_period_s'], liquid_height_m: ['-convective_period_s'] },
};
