'use strict';

// Property spec for compressor_stage_power; the format is in _helpers.js.
const { uniform } = require('./_helpers');

module.exports = {
  // Invented single stages: sweet gas sg 0.58-0.9, suction 50-1500 psia at 40-120 degF, ratio 1.2-4.
  cases: r => {
    const p1 = uniform(r, 50, 1500);
    return {
      rate_mmscfd: uniform(r, 1, 200),
      suction_t_f: uniform(r, 40, 120),
      suction_p_psia: p1,
      discharge_p_psia: p1 * uniform(r, 1.2, 4),
      gas_sg: uniform(r, 0.58, 0.9),
      k_ratio: uniform(r, 1.2, 1.32),
      reciprocating_efficiency: uniform(r, 0.7, 0.9),
    };
  },
  // A higher discharge pressure raises the power and the discharge temperature of both machines.
  dirs: {
    discharge_p_psia: ['+cen_brake_hp', '+rec_brake_hp', '+cen_t2_f', '+rec_t2_f'],
    reciprocating_efficiency: ['-rec_brake_hp'],
  },
};
