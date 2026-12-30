'use strict';

// Property spec for jtube_pull_in; the format is in _helpers.js.
const { TOOLS, uniform, logUniform, notBelow } = require('./_helpers');

module.exports = {
  cases: r => {
    const ex = TOOLS.find(t => t.name === 'jtube_pull_in').example;
    return { ...ex, line: [{ ...ex.line[0], submerged_weight_kn_m: logUniform(r, 0.1, 5) }], friction_coefficient: uniform(r, 0, 0.6), back_tension_kn: uniform(r, 0, 100), radial_clearance_m: uniform(r, 0, 0.2), allowable_bending_stress_mpa: uniform(r, 50, 400) };
  },
  dirs: {
    friction_coefficient: ['+top_tension_kn'],
    back_tension_kn: ['+top_tension_kn'],
    allowable_bending_stress_mpa: ['-bending_utilisation', 'v+bending_pass_fail'],
  },
  paths: [
    args => ({ args: { ...args, line: [{ ...args.line[0], submerged_weight_kn_m: args.line[0].submerged_weight_kn_m * 1.2 }] }, check: (a, b) => notBelow(b.top_tension_kn, a.top_tension_kn) }),
  ],
};
