'use strict';

// Property spec for slack_tank_free_surface; the format is in _helpers.js.
const { uniform, logUniform, pick } = require('./_helpers');

module.exports = {
  // Invented ships: 500 t to 200,000 t, one slack tank 2 m to 40 m by 2 m to 30 m, 1 to 4 compartments.
  cases: r => ({
    tanks: [{
      length_m: uniform(r, 2, 40),
      breadth_m: uniform(r, 2, 30),
      liquid_density_t_m3: uniform(r, 0.7, 1.3),
      fill_state: 'slack',
      compartments: pick(r, [1, 2, 3, 4]),
    }],
    displacement_t: logUniform(r, 500, 200000),
    solid_gm_m: uniform(r, 0.2, 5),
  }),
  // A larger displacement or solid GM cannot lower the effective GM; nested tank fields are not varied.
  // The loss is the free-surface moment over the displacement.
  scale: [{ by: { displacement_t: 2 }, expect: { total_gm_loss_m: 0.5 } }],
  dirs: {
    displacement_t: ['-total_gm_loss_m', '+effective_gm_m'],
    solid_gm_m: ['+effective_gm_m'],
  },
};
