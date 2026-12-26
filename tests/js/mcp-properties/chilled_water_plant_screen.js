'use strict';

// Property spec for chilled_water_plant_screen; the format is in _helpers.js.
const { uniform, pick, notBelow, close } = require('./_helpers');

module.exports = {
  // Invented halls: 200 kW to 20 MW at 6 to 14 degC, Colebrook-White mains on bores large enough to size.
  cases: r => {
    const supply = uniform(r, 5, 9);
    const load = uniform(r, 200, 20000);
    return {
      it_load_kw: load, supply_c: supply, return_c: supply + uniform(r, 3, 6), chiller_capacity_kw: load / uniform(r, 1.2, 6),
      redundancy: pick(r, ['N', 'N+1', '2N']), pump_capacity_m3_s: uniform(r, 0.02, 0.5), velocity_limit_m_s: uniform(r, 1.5, 3),
      candidate_bores_m: [0.1, 0.2, 0.3, 0.5, 0.8, 1.2], fixed_head_m: uniform(r, 5, 30), pump_efficiency: uniform(r, 0.6, 0.85),
      main: { length_m: uniform(r, 50, 800), roughness_m: 4.6e-5, minor_loss_k: uniform(r, 0, 40) },
    };
  },
  paths: [
    // A longer main cannot lower the pump head.
    args => ({ args: { ...args, main: { ...args.main, length_m: args.main.length_m * 1.2 } },
      check: (a, b) => a.pump_head_m === null || notBelow(b.pump_head_m, a.pump_head_m) }),
    // A better pump keeps the head and hydraulic power and lowers the shaft power in proportion.
    args => ({ args: { ...args, pump_efficiency: args.pump_efficiency * 1.1 },
      check: (a, b) => a.pump_head_m === null
        || (close(b.pump_head_m, a.pump_head_m, 1e-12) && close(b.pump_power.shaft_power_w * 1.1, a.pump_power.shaft_power_w, 1e-12)) }),
    // Flow is the load over cp dT: doubling the load doubles the flow.
    args => ({ args: { ...args, it_load_kw: args.it_load_kw * 2 },
      check: (a, b) => close(b.flow.volume_flow_l_s, 2 * a.flow.volume_flow_l_s, 1e-12) }),
    // 2N installs twice the units N needs, and the units needed do not change.
    args => ({ args: { ...args, redundancy: '2N' },
      check: (a, b) => b.chillers.required === a.chillers.required && b.chillers.installed === 2 * b.chillers.required }),
  ],
};
