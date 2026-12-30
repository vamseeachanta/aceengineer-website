'use strict';

const { close, pick, uniform } = require('./_helpers');

module.exports = {
  // Equal outer quarters and an opposite middle half balance both force and moment.
  cases(r) {
    const length = uniform(r, 35, 150);
    const depth = uniform(r, 3, 8);
    const load = pick(r, [-1, 1]) * uniform(r, 1, 15);
    return {
      length_m: length, barge_breadth_m: 14, barge_depth_m: depth,
      section_elements: [
        { name: 'bottom', area_m2: uniform(r, 0.1, 0.3), z_m: 0 },
        { name: 'deck', area_m2: uniform(r, 0.1, 0.3), z_m: depth },
      ],
      strips: [
        { x_end_m: length / 4, weight_t_per_m: 20 + load, buoyancy_t_per_m: 20 },
        { x_end_m: length * 0.75, weight_t_per_m: 20 - load, buoyancy_t_per_m: 20 },
        { x_end_m: length, weight_t_per_m: 20 + load, buoyancy_t_per_m: 20 },
      ],
      allowable_stress_mpa: uniform(r, 5, 50), rule_edition: 'Synthetic test, revision B',
    };
  },
  dirs: { allowable_stress_mpa: ['-utilisation'] },
  scale: [{ by: { allowable_stress_mpa: 2 }, expect: { utilisation: 0.5, deck_stress_mpa: 1, bottom_stress_mpa: 1 } }],
  paths: [a => ({
    args: { ...a, strips: a.strips.map(s => ({
      ...s, weight_t_per_m: s.buoyancy_t_per_m, buoyancy_t_per_m: s.weight_t_per_m,
    })) },
    check: (before, after) => close(before.max_bending_moment_t_m, -after.max_bending_moment_t_m)
      && close(before.max_shear_t, -after.max_shear_t) && close(before.utilisation, after.utilisation),
  })],
};
