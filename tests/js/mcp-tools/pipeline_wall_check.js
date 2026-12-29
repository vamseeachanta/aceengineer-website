'use strict';

module.exports = {
  badInputs: [
    ['missing contents density', a => { delete a.contents_density_kg_m3; }, /contents_density_kg_m3: field required/],
    ['negative bore', a => { a.outside_diameter_m = 0.3; a.wall_thickness_m = 0.2; }, /must exceed twice wall_thickness_m/],
    ['SMTS below SMYS', a => { a.smts_mpa = 400; }, /smts_mpa must be at least smys_mpa/],
    ['steel density beyond the weight step', a => { a.steel_density_kg_m3 = 20000; }, /step submerged_pipe_weight: steel_density_kg_m3: must be at most 10000/],
  ],
  limitCases: [
    ['burst governs overall', (s, { example: a }) => {
      const fcb = 0.96 * Math.min(a.smys_mpa, a.smts_mpa / 1.15);
      const pb = 4 * fcb * a.wall_thickness_m / ((a.outside_diameter_m - a.wall_thickness_m) * Math.sqrt(3));
      return { ...a, design_pressure_mpa: s * pb / (1.1 * 1.15 * 1.138) };
    }, 'overall', 'PASS', 'FAIL'],
  ],
  unitSlips: [
    [{ coating_density_kg_m3: 9000 }, 'coating_density_kg_m3', 'overall', 'coating density above ordinary range'],
  ],
};
