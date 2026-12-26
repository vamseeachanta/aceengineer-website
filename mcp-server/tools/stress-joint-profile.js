'use strict';

// Moment and rotation below a riser flexible joint with a tapered stress joint, linear (secant) joint stiffness.
// Port of digitalmodel.riser.flex_joint_profile.stress_joint_profile (digitalmodel#7829, #7885) with its building
// blocks in digitalmodel.riser.flex_joint_fatigue, in the same order of arithmetic. SI inside (m, N, Pa, rad).
//
// Accepted input domain: the arguments pass validate.js against inputSchema first (finite JSON numbers inside the
// bounds; booleans, null, text, objects and lists of the wrong size are refused there), then crossCheck below.
const { RefusedInput } = require('./common');
const { atMost } = require('../limits');

// flex_joint_profile.DEFAULT_COUNTS: 80, 121 and 104 steps of h1, h2 and h3 (306 nodes).
const COUNTS = [80, 121, 104];
// flex_joint_profile._CLOSURE_TOL: 1e-9 deg in rad. The closure is also held to 1e-10 of theta, so that a small
// imposed rotation cannot be met by the first guess (after-merge read of #598, point 2).
const CLOSURE_TOL = 1e-9 * Math.PI / 180;
const CLOSURE_REL = 1e-10;
const DEFAULT_STEPS = [0.025, 0.04, 0.06];
const DEG = Math.PI / 180;
const KNM_DEG = 1000 / DEG; // N m/rad per kN m/deg

const positive = (max, description) => ({ type: 'number', exclusiveMinimum: 0, maximum: max, description });

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['od_m', 'wt_m', 'wt_top_m', 'l1_m', 'l_m', 'taper_k_per_m', 'e_gpa', 'tension_kn', 'k_fj_knm_deg', 'theta_deg'],
  properties: {
    od_m: positive(2, '[m]'),
    wt_m: positive(0.2, '[m]'),
    wt_top_m: positive(0.3, 'Wall over l1_m [m]'),
    l1_m: positive(50, '[m]'),
    l_m: positive(100, '[m]'),
    taper_k_per_m: { type: 'number', minimum: 0, maximum: 1, description: 'Parabolic taper coefficient, 0 = linear [1/m]' },
    e_gpa: positive(1000, '[GPa]'),
    tension_kn: positive(1e5, '[kN]'),
    k_fj_knm_deg: positive(1e9, '[kN.m/deg]'),
    theta_deg: positive(30, 'Total top rotation [deg]'),
    steps_m: {
      type: 'array', minItems: 3, maxItems: 3, items: positive(1, '[m]'),
      description: 'Step lengths h1, h2, h3 [m], default 0.025, 0.04, 0.06',
    },
  },
};

// flex_joint_fatigue.stress_joint_taper_limit.
const taperLimit = a => (a.wt_top_m - a.wt_m) / (a.l_m - a.l1_m) ** 2;

function crossCheck(a) {
  if (!(a.l_m > a.l1_m)) return 'l_m: must exceed l1_m';
  if (!(a.wt_m < a.od_m / 2)) return 'wt_m: must be below half of od_m';
  if (!(a.wt_top_m >= a.wt_m)) return 'wt_top_m: must be at least wt_m';
  if (!(a.wt_top_m < a.od_m / 2 + a.wt_m)) return 'wt_top_m: the stress-joint OD (bore + 2 wt_top_m) must stay plausible';
  const limit = taperLimit(a);
  if (!atMost(a.taper_k_per_m, limit)) {
    return `taper_k_per_m: must be at most (wt_top_m - wt_m)/(l_m - l1_m)^2 = ${Number(limit.toPrecision(6))} 1/m, `
      + `received ${a.taper_k_per_m}`;
  }
  return null;
}

// flex_joint_profile.march_grid.
function marchGrid(L1, L, steps) {
  const z = [0];
  steps.forEach((h, j) => {
    const tol = 1e-9 * h;
    for (let s = 0; s < COUNTS[j]; s += 1) {
      const zi = z[z.length - 1];
      let nxt = zi + h;
      for (const mark of [L1, L]) {
        if (zi < mark - tol && nxt > mark - tol) {
          nxt = mark;
          break;
        }
      }
      z.push(nxt);
    }
  });
  return z;
}

// flex_joint_fatigue.stress_joint_wall_thickness.
function wall(z, a) {
  if (z < a.l1_m) return a.wt_top_m;
  if (z < a.l_m) {
    const span = a.l_m - a.l1_m;
    const u = z - a.l1_m;
    return a.taper_k_per_m * u ** 2 + (a.wt_m - a.wt_top_m - a.taper_k_per_m * span ** 2) / span * u + a.wt_top_m;
  }
  return a.wt_m;
}

// flex_joint_fatigue.tube_second_moment.
const secondMoment = (bore, t) => Math.PI / 64 * ((bore + 2 * t) ** 4 - bore ** 4);

// flex_joint_profile._march with flex_joint_fatigue.tensioned_pipe_step.
function march(phiN, z, ei, T, kInf) {
  const n = z.length;
  const m = new Array(n).fill(0);
  const phi = new Array(n).fill(0);
  m[n - 1] = kInf * phiN;
  phi[n - 1] = phiN;
  for (let i = n - 2; i >= 0; i -= 1) {
    const dz = z[i + 1] - z[i];
    const eiM = (ei[i + 1] + ei[i]) / 2;
    const phiPred = phi[i + 1] + m[i + 1] / eiM * dz;
    m[i] = m[i + 1] + T * Math.sin((phi[i + 1] + phiPred) / 2) * dz;
    phi[i] = phi[i + 1] + (m[i + 1] + m[i]) / 2 / eiM * dz;
  }
  return [m, phi];
}

function compute(a) {
  const steps = a.steps_m || DEFAULT_STEPS;
  const E = a.e_gpa * 1e9;
  const T = a.tension_kn * 1000;
  const kFj = a.k_fj_knm_deg * KNM_DEG;
  const theta = a.theta_deg * DEG;
  const bore = a.od_m - 2 * a.wt_m;
  const z = marchGrid(a.l1_m, a.l_m, steps);
  const ei = z.map(zi => E * secondMoment(bore, wall(zi, a)));
  const zN = z[z.length - 1];
  const eiN = ei[ei.length - 1];
  const kInf = Math.sqrt(eiN * T);
  const warnings = [];
  if (zN < 2 * Math.sqrt(eiN / T)) {
    warnings.push(`far end z_N = ${zN.toFixed(3)} m is under 2 sqrt(EI/T) = ${(2 * Math.sqrt(eiN / T)).toFixed(3)} m; `
      + 'the semi-infinite far-end condition is poor');
  }
  if (!z.includes(a.l_m)) throw new RefusedInput('steps_m: the grid ends before l_m; use longer steps');

  const residual = phiN => {
    const [m, phi] = march(phiN, z, ei, T, kInf);
    return phi[0] + m[0] / kFj - theta;
  };
  // The physical profile: with z down from the joint, M and phi are positive and fall with z, so every rotation lies
  // in [0, theta] (phi_0 < theta because M_0 > 0). On that set the residual rises with phiN, so its root is unique.
  // Beyond it sin(phi) wraps and the secant can close on a nonphysical root (point 1 of the after-merge read).
  const physical = phiN => {
    const [m, phi] = march(phiN, z, ei, T, kInf);
    return phi.every(p => p >= 0 && p <= theta) && m.every(v => v >= 0);
  };
  const tol = Math.min(CLOSURE_TOL, CLOSURE_REL * theta);
  let x0 = 1e-3 * theta;
  let x1 = 1e-2 * theta;
  let f0 = residual(x0);
  let f1 = residual(x1);
  for (let it = 0; it < 100; it += 1) {
    if (Math.abs(f1) < tol || f1 === f0) break;
    const x2 = x1 - f1 * (x1 - x0) / (f1 - f0);
    x0 = x1;
    x1 = x2;
    f0 = f1;
    f1 = residual(x1);
  }
  if (!(Math.abs(f1) < tol && physical(x1))) {
    // Bracket the physical root: phiN = 0 gives residual -theta; phiN = theta gives phi_0 >= theta, so it is either
    // nonphysical or has a positive residual. Bisect on "physical with a negative residual" to the last bit.
    let lo = 0;
    let hi = theta;
    for (let it = 0; it < 2200; it += 1) {
      const mid = lo + (hi - lo) / 2;
      if (mid <= lo || mid >= hi) break;
      if (physical(mid) && residual(mid) < 0) lo = mid;
      else hi = mid;
    }
    const fLo = residual(lo);
    const fHi = physical(hi) ? residual(hi) : Infinity;
    [x1, f1] = Math.abs(fHi) < Math.abs(fLo) ? [hi, fHi] : [lo, fLo];
  }
  if (!(Math.abs(f1) < tol && physical(x1))) {
    throw new RefusedInput(`far-end rotation did not converge on a physical profile (residual ${f1.toExponential(3)} rad)`);
  }
  const [m, phi] = march(x1, z, ei, T, kInf);
  const iL = z.indexOf(a.l_m);
  const result = {
    k_sj_knm_deg: m[0] / phi[0] / KNM_DEG,
    k_inf_knm_deg: kInf / KNM_DEG,
    theta_fj_deg: (theta - phi[0]) / DEG,
    phi_0_deg: phi[0] / DEG,
    m_0_knm: m[0] / 1000,
    m_l_knm: m[iL] / 1000,
    phi_l_deg: phi[iL] / DEG,
    v_0_kn: T * Math.sin(phi[0]) / 1000,
    phi_n_deg: x1 / DEG,
    z_n_m: zN,
    nodes: z.length,
    residual_deg: Math.abs(f1) / DEG,
  };
  warnings.push('A non-linear joint (secant stiffness against rotation) is not handled here; give the secant stiffness at '
    + 'the design rotation.');
  return {
    result,
    method: 'Shooting solve along a tensioned pipe of varying section: 306 nodes down from the joint centre (80, 121 and 104 '
      + 'steps of h1, h2, h3, ending on l1 and l), wall from the taper t = k u^2 + (t - t_top - k (L - L1)^2)/(L - L1) u + t_top, '
      + 'far end M = sqrt(E I T) phi (semi-infinite tensioned beam), predictor-corrector march of dM/dz = -T sin(phi) and '
      + 'dphi/dz = -M/(E I) (z down from the joint, M and phi positive and falling with z) up to the top, and a secant '
      + 'solve on the far-end rotation so that phi_0 + M_0/k_fj = theta to 1e-9 deg or 1e-10 theta, whichever is '
      + 'smaller, on the physical profile (every rotation in 0 to theta, every moment positive), bisected between '
      + 'phi_N = 0 and theta where the secant leaves it. K_sj = M_0/phi_0 and theta_fj = theta - phi_0.',
    references: [
      'Semi-infinite beam under axial tension, K = sqrt(E I T): beam-column theory (for example Timoshenko, Strength of '
        + 'Materials); edition and section not established',
      'digitalmodel riser.flex_joint_profile (#7829): workbook port, golden cases reproduced to 1e-6',
    ],
    assumptions: [
      'Constant bore od_m - 2 wt_m along the stress joint; steel section only.',
      'Linear (secant) joint stiffness; static rotation share between the joint and the pipe.',
      `Step lengths ${steps.join(', ')} m; the far end z_N = ${zN.toFixed(3)} m is set by them.`,
    ],
    validity_range: [
      'Effective tension positive and constant along the profile; no weight, current or pressure along the pipe.',
      'Stress-joint stresses, von Mises and fatigue checks are not given here.',
    ],
    warnings,
  };
}

const unitChecks = [
  {
    field: 'e_gpa', unit: 'GPa', low: 190, high: 220,
    basis: 'steel is about 207 GPa; titanium stress joints are about 110 GPa',
    hint: 'A modulus in MPa must be divided by 1,000.',
  },
];

// Issue #7829 golden case 1, in m, GPa and kN.
const EXAMPLE = { od_m: 0.254, wt_m: 0.02, wt_top_m: 0.035, l1_m: 0.3, l_m: 3, taper_k_per_m: 0, e_gpa: 207,
  tension_kn: 1500, k_fj_knm_deg: 30, theta_deg: 6 };

module.exports = {
  name: 'stress_joint_profile',
  title: 'Flexible-joint and stress-joint moment profile below a riser hang-off',
  description: 'Riser flex joint plus tapered stress joint: rotation share, top moment, stiffness. Shooting solve; linear joint.',
  inputSchema,
  crossCheck,
  compute,
  unitChecks,
  portedFrom: ['digitalmodel.riser.flex_joint_profile.stress_joint_profile'],
  source: 'mcp-server/tools/stress-joint-profile.js',
  links: {},
  example: EXAMPLE,
  catalog: {
    label: { text: 'flex-joint and stress-joint moment profile', intro: 'share a riser top rotation between the flex joint and the stress joint' },
    page: {
      summary: 'Rotation taken by a riser flexible joint and by the tapered stress joint and pipe below it, the moment at the '
        + 'top and at the end of the taper, and the rotational stiffness of the stress joint plus riser, from a shooting solve '
        + 'of the tensioned beam.',
      basis: 'Tensioned beam-column theory, as ported from a design workbook by digitalmodel riser.flex_joint_profile',
      example: 'A 254 mm x 20 mm riser at 1,500 kN tension hangs off a 30 kNm/deg flex joint through a 3 m stress joint '
        + '(35 mm wall over the top 0.3 m). For a 6 deg top rotation, how much does the joint take and what is the top moment?',
    },
  },
};
