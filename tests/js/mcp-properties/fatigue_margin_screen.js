'use strict';

// Property spec for fatigue_margin_screen; the format is in _helpers.js.
const { uniform, notBelow, notAbove, close } = require('./_helpers');

module.exports = {
  // Invented steels: Sut 300 to 1200 MPa, Sy 0.6 to 0.95 Sut, Se' 0.3 to 0.5 Sut, stresses below the static limits.
  cases: r => {
    const sut = uniform(r, 300, 1200);
    return {
      stress_amplitude_mpa: uniform(r, 0.05, 0.5) * sut,
      mean_stress_mpa: uniform(r, -0.2, 0.4) * sut,
      ultimate_strength_mpa: sut,
      yield_strength_mpa: uniform(r, 0.6, 0.95) * sut,
      endurance_limit_mpa: uniform(r, 0.3, 0.5) * sut,
      surface_and_size_factors: { ka: uniform(r, 0.6, 1), kb: uniform(r, 0.8, 1) },
      cycles: 10 ** uniform(r, 3.5, 7),
    };
  },
  paths: [
    // A larger alternating stress cannot raise any factor of safety.
    args => ({
      args: { ...args, stress_amplitude_mpa: args.stress_amplitude_mpa * 1.1 },
      check: (a, b) => notAbove(b.factor_of_safety.goodman, a.factor_of_safety.goodman)
        && notAbove(b.factor_of_safety.gerber, a.factor_of_safety.gerber)
        && notAbove(b.governing_factor_of_safety, a.governing_factor_of_safety),
    }),
    // A larger endurance limit (within f Sut) cannot lower the Goodman factor or the margin.
    args => ({
      args: { ...args, endurance_limit_mpa: args.endurance_limit_mpa * 1.05 },
      check: (a, b) => notBelow(b.factor_of_safety.goodman, a.factor_of_safety.goodman)
        && notBelow(b.margin_of_safety, a.margin_of_safety),
    }),
    // Scaling every stress and strength together keeps the factors of safety and the margin.
    args => ({
      args: {
        ...args,
        stress_amplitude_mpa: args.stress_amplitude_mpa * 2,
        mean_stress_mpa: args.mean_stress_mpa * 2,
        ultimate_strength_mpa: args.ultimate_strength_mpa * 2,
        yield_strength_mpa: args.yield_strength_mpa * 2,
        endurance_limit_mpa: args.endurance_limit_mpa * 2,
      },
      check: (a, b) => close(b.factor_of_safety.goodman, a.factor_of_safety.goodman, 1e-12)
        && close(b.margin_of_safety, a.margin_of_safety, 1e-9),
    }),
    // Gerber is never below Goodman for a tensile mean.
    args => ({
      args,
      check: (a, b) => b.local_mean_stress_mpa <= 0 || notBelow(b.factor_of_safety.gerber, b.factor_of_safety.goodman),
    }),
    // A tensile mean down to 1e-12 of Sut (round-off of (smax + smin) / 2) keeps Gerber at or above Goodman and within
    // 1e-6 of the zero-mean value Se / sa: the closed form -1 + sqrt(1 + r^2) cancels there (#612 after-merge read).
    ...[1e-12, 1e-9, 1e-7, 1e-5].map(fraction => args => ({
      args: { ...args, mean_stress_mpa: fraction * args.ultimate_strength_mpa },
      check: (a, b) => notBelow(b.factor_of_safety.gerber, b.factor_of_safety.goodman)
        && close(b.factor_of_safety.gerber, b.corrected_endurance_limit_mpa / b.local_stress_amplitude_mpa, 1e-6),
    })),
  ],
};
