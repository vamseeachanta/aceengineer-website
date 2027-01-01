'use strict';

const REL_TOL = 1e-9;

// Closure errors are differences of nearly equal loads or rotations. Scale the
// allowed difference by the inputs, never by either solver's remaining error.
function residualTolerances(tool, args) {
  if (tool === 'pisa_lateral_pile_response') {
    // Compare Python equilibrium residuals in the golden cases with the same absolute limits as parity.
    const { residual_kn, force_balance_kn, moment_balance_kn_m } = require('./cases/pisa_lateral_pile_response.json').outputs;
    return { residual_kn, force_balance_kn, moment_balance_kn_m };
  }
  if (tool === 'lateral_pile_response') {
    const shear = Math.abs(args.head_shear_kn);
    const moment = Math.abs(args.head_moment_kn_m ?? 0);
    const length = args.embedded_length_m;
    // Use the embedded length as the lever arm, including pure shear and pure moment.
    const forceTol = 1e-9 * Math.max(shear, moment / length);
    return {
      residual_kn: { rel: 0, abs: forceTol },
      force_balance_kn: { rel: 0, abs: forceTol },
      moment_balance_kn_m: { rel: 0, abs: 1e-9 * Math.max(moment, shear * length) },
    };
  }
  if (tool === 'stress_joint_profile') {
    // The Python adapter omits the iteration error. Its analytical target is zero.
    return { residual_deg: { rel: 0, abs: 1e-9 * Math.abs(args.theta_deg), target: 0 } };
  }
  return {};
}

function withinGoldenTolerance(actual, expected, where, residuals) {
  const field = where.replace(/^result\./, '');
  const limit = residuals[field]?.abs ?? REL_TOL * Math.abs(expected);
  return Math.abs(actual - expected) <= limit;
}

module.exports = { REL_TOL, residualTolerances, withinGoldenTolerance };
