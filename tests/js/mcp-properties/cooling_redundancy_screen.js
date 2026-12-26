'use strict';

// Property spec for cooling_redundancy_screen; the format is in _helpers.js.
const { uniform, logUniform, pick, notBelow, notAbove, close } = require('./_helpers');

const withSub = (args, change) => ({ ...args, subsystems: args.subsystems.map((s, i) => (i === 0 ? { ...s, ...change(s) } : s)) });

module.exports = {
  // Invented plants: one or two subsystems with failure data, unit counts within the 50-unit bound.
  cases: r => {
    const load = uniform(r, 500, 20000);
    const sub = name => ({
      name, unit_capacity_kw: load / uniform(r, 1.5, 8), configuration: pick(r, ['N', 'N+1', 'N+2', '2N']),
      mtbf_h: logUniform(r, 500, 1e6), mttr_h: logUniform(r, 1, 200),
    });
    const subsystems = r() < 0.5 ? [sub('chillers')] : [sub('chillers'), sub('pumps')];
    return { it_load_kw: load, subsystems, header: pick(r, ['single', 'looped']) };
  },
  paths: [
    // A longer MTBF cannot lower the subsystem or plant availability.
    args => ({
      args: withSub(args, s => ({ mtbf_h: s.mtbf_h * 1.15 })),
      check: (a, b) => notBelow(b.subsystems[0].availability, a.subsystems[0].availability) && notBelow(b.availability, a.availability),
    }),
    // A longer MTTR cannot raise it.
    args => ({
      args: withSub(args, s => ({ mttr_h: s.mttr_h * 1.15 })),
      check: (a, b) => notAbove(b.subsystems[0].availability, a.subsystems[0].availability) && notAbove(b.availability, a.availability),
    }),
    // Load and unit capacity scaled together keep the unit counts and availability; capacities scale.
    args => ({
      args: { ...args, it_load_kw: args.it_load_kw * 2, subsystems: args.subsystems.map(s => ({ ...s, unit_capacity_kw: s.unit_capacity_kw * 2 })) },
      check: (a, b) => b.subsystems.every((s, i) => s.units_installed === a.subsystems[i].units_installed
        && close(s.installed_capacity_kw, 2 * a.subsystems[i].installed_capacity_kw))
        && close(b.availability, a.availability, 1e-12),
    }),
    // In the comparison, N+2 is at least N+1, which is at least N.
    args => ({
      args,
      check: (a, b) => b.subsystems.every(s => {
        const [n, n1, n2] = s.comparison;
        return notBelow(n1.availability, n.availability) && notBelow(n2.availability, n1.availability);
      }),
    }),
  ],
};
