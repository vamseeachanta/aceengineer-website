'use strict';

// Property spec for thermal_growth; the format is in _helpers.js.
const { uniform, logUniform } = require('./_helpers');

module.exports = {
  cases: r => ({ length_m: logUniform(r, 1, 10000), expansion_coefficient_per_c: uniform(r, 1e-5, 1.7e-5), temperature_change_c: uniform(r, 1, 150) }),
  dirs: { length_m: ['+free_growth_m'], expansion_coefficient_per_c: ['+free_growth_m'], temperature_change_c: ['+free_growth_m'] },
  scale: [
    { by: { length_m: 2 }, expect: { free_growth_m: 2, thermal_strain: 1 } },
    { by: { temperature_change_c: -1 }, expect: { free_growth_m: -1, thermal_strain: -1 } },
  ],
  units: [res => [[res.free_growth_m * 1000, res.free_growth_mm]]],
};
