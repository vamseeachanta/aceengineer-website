'use strict';

// Property spec for sn_fatigue_life; the format is in _helpers.js.
const { uniform, logUniform, pick, notBelow, close } = require('./_helpers');

module.exports = {
  cases: r => ({
    detail_class: pick(r, ['B1', 'C', 'D', 'E', 'F', 'F1', 'F3', 'G', 'W1']), environment: pick(r, ['air', 'seawater_cp', 'free_corrosion']),
    thickness_mm: uniform(r, 10, 80), stress_histogram: [{ stress_range_mpa: logUniform(r, 5, 300), cycles: logUniform(r, 1e2, 1e8) }, { stress_range_mpa: logUniform(r, 5, 300), cycles: logUniform(r, 1e2, 1e8) }],
    histogram_period_years: 1, design_life_years: uniform(r, 5, 50), allowable_damage: uniform(r, 0.1, 1),
  }),
  dirs: {
    thickness_mm: ['+miner_damage_over_design_life', 'v-pass_fail'],
    design_life_years: ['+miner_damage_over_design_life', 'v-pass_fail'],
    allowable_damage: ['+fatigue_life_years', 'v+pass_fail'],
    histogram_period_years: ['-miner_damage_over_design_life', 'v+pass_fail'],
  },
  scale: [{ by: { design_life_years: 2 }, expect: { miner_damage_over_design_life: 2, fatigue_life_years: 1 } }],
  paths: [
    args => ({ args: { ...args, stress_histogram: args.stress_histogram.map(b => ({ ...b, stress_range_mpa: b.stress_range_mpa * 1.2 })) }, check: (a, b) => notBelow(b.miner_damage_over_design_life, a.miner_damage_over_design_life) }),
    args => ({ args: { ...args, stress_histogram: args.stress_histogram.map(b => ({ ...b, cycles: b.cycles * 2 })) }, check: (a, b) => close(b.miner_damage_over_design_life, 2 * a.miner_damage_over_design_life) }),
  ],
};
