'use strict';

// Pseudo-static plus dynamic rotation of a riser flexible joint with a non-linear (secant) stiffness table.
// Port of digitalmodel.riser.flex_joint_profile.static_dynamic_joint_rotation (digitalmodel#7829, #7929) with
// flex_joint_fatigue.rotation_correction_factor and interpolate_clamped, in the same order of arithmetic. The profile
// runs (the 10 deg pre-run and the final run) reuse the stress_joint_profile port. SI inside (N m/rad, rad).
const { RefusedInput } = require('./common');
const profileTool = require('./stress-joint-profile');

// flex_joint_profile._CLOSURE_TOL: 1e-9 deg in rad; _PRE_RUN_ROTATION: 10 deg.
const CLOSURE_TOL = 1e-9 * Math.PI / 180;
const PRE_RUN_DEG = 10;
const MAX_ITERATIONS = 500;
const DEG = Math.PI / 180;
const KNM_DEG = 1000 / DEG; // N m/rad per kN m/deg

const positive = (max, description) => ({ type: 'number', exclusiveMinimum: 0, maximum: max, description });
const geometry = profileTool.inputSchema.properties;

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['od_m', 'wt_m', 'wt_top_m', 'l1_m', 'l_m', 'taper_k_per_m', 'e_gpa', 'tension_kn', 'k_0_knm_deg',
    'theta_s_deg', 'theta_d_deg', 'table_deg', 'table_knm_deg'],
  properties: {
    od_m: geometry.od_m,
    wt_m: geometry.wt_m,
    wt_top_m: positive(0.3, '[m]'),
    l1_m: geometry.l1_m,
    l_m: geometry.l_m,
    taper_k_per_m: { type: 'number', minimum: 0, maximum: 1, description: '[1/m]' },
    e_gpa: geometry.e_gpa,
    tension_kn: geometry.tension_kn,
    k_0_knm_deg: positive(1e6, '[kN.m/deg]'),
    theta_s_deg: positive(30, '[deg]'),
    theta_d_deg: positive(30, '[deg]'),
    table_deg: { type: 'array', minItems: 2, items: positive(30, '[deg]') },
    table_knm_deg: { type: 'array', items: positive(1e6, '[kN.m/deg]') },
    k_pre_knm_deg: positive(1e6, '[kN.m/deg]'),
  },
};

function crossCheck(a) {
  const geometryError = profileTool.crossCheck(a);
  if (geometryError) return geometryError;
  const rot = a.table_deg;
  if (rot.length !== a.table_knm_deg.length) {
    return 'table_knm_deg: must have one value per table_deg';
  }
  if (rot.some((r, i) => i > 0 && !(r > rot[i - 1]))) return 'table_deg: must be strictly ascending';
  return null;
}

// flex_joint_fatigue.interpolate_clamped.
function interpolateClamped(x, xs, ys) {
  if (x <= xs[0]) return ys[0];
  if (x >= xs[xs.length - 1]) return ys[ys.length - 1];
  let i = 0;
  while (xs[i + 1] <= x) i += 1;
  return ys[i] + (ys[i + 1] - ys[i]) * (x - xs[i]) / (xs[i + 1] - xs[i]);
}

// flex_joint_profile._table_stiffness.
function tableStiffness(theta, rotations, stiffnesses) {
  if (!(rotations[0] <= theta && theta <= rotations[rotations.length - 1])) {
    throw new RefusedInput(`theta_d_deg: the rotation ${Number((theta / DEG).toPrecision(6))} deg is `
      + `outside the joint stiffness table [${Number((rotations[0] / DEG).toPrecision(6))}, `
      + `${Number((rotations[rotations.length - 1] / DEG).toPrecision(6))}] deg`);
  }
  return interpolateClamped(theta, rotations, stiffnesses);
}

// flex_joint_fatigue.rotation_correction_factor: (1 + k_0/K)/(1 + k/K).
const correction = (k0, bigK, k) => (1 + k0 / bigK) / (1 + k / bigK);

const geometryArgs = a => {
  const g = { od_m: a.od_m, wt_m: a.wt_m, wt_top_m: a.wt_top_m, l1_m: a.l1_m, l_m: a.l_m, taper_k_per_m: a.taper_k_per_m,
    e_gpa: a.e_gpa, tension_kn: a.tension_kn };
  return g;
};

function compute(a) {
  const rotations = a.table_deg.map(r => r * DEG);
  const stiffnesses = a.table_knm_deg.map(k => k * KNM_DEG);
  const k0 = a.k_0_knm_deg * KNM_DEG;
  const thetaS = a.theta_s_deg * DEG;
  const thetaD = a.theta_d_deg * DEG;
  const geom = geometryArgs(a);
  const warnings = [];
  const kPre = a.k_pre_knm_deg === undefined ? a.k_0_knm_deg : a.k_pre_knm_deg;
  const pre = profileTool.compute({ ...geom, k_fj_knm_deg: kPre, theta_deg: PRE_RUN_DEG });
  const bigK = pre.result.k_sj_knm_deg * KNM_DEG;
  const kSource = `10 deg pre-run at a joint stiffness of ${kPre} kN.m/deg`;
  if (a.k_pre_knm_deg === undefined) {
    warnings.push('K is from a 10 deg pre-run with k_0; the source workbook\'s pre-run joint stiffness is not '
      + 'established, and K differs from the issue #7829 golden K by about 6e-5 relative with k_0.');
  }
  const kS = stiffnesses[stiffnesses.length - 1];
  const thS = thetaS * correction(k0, bigK, kS);
  let thD = thetaD;
  let converged = false;
  for (let it = 0; it < MAX_ITERATIONS; it += 1) {
    const nxt = thetaD * correction(k0, bigK, tableStiffness(thD, rotations, stiffnesses));
    const done = Math.abs(nxt - thD) < CLOSURE_TOL;
    thD = nxt;
    if (done) {
      converged = true;
      break;
    }
  }
  if (!converged) throw new RefusedInput('theta_d_deg: the dynamic rotation fixed point did not converge');
  const kD = tableStiffness(thD, rotations, stiffnesses);
  const mFj = kS * thS + kD * thD;
  const thFj = thS + thD;
  const kSec = mFj / thFj;
  const pipe = mFj / bigK;
  const total = thFj + pipe;
  const profile = profileTool.compute({ ...geom, k_fj_knm_deg: kSec / KNM_DEG, theta_deg: total / DEG });
  for (const w of profile.warnings) if (/semi-infinite/.test(w)) warnings.push(w);
  const p = profile.result;
  const result = {
    k_riser_knm_deg: bigK / KNM_DEG,
    k_s_knm_deg: kS / KNM_DEG,
    theta_s_mod_deg: thS / DEG,
    m_s_knm: kS * thS / 1000,
    theta_d_mod_deg: thD / DEG,
    k_d_knm_deg: kD / KNM_DEG,
    m_d_knm: kD * thD / 1000,
    theta_fj_deg: thFj / DEG,
    m_fj_knm: mFj / 1000,
    k_sec_knm_deg: kSec / KNM_DEG,
    pipe_rotation_deg: pipe / DEG,
    theta_total_deg: total / DEG,
    profile_k_sj_knm_deg: p.k_sj_knm_deg,
    profile_m_0_knm: p.m_0_knm,
    profile_theta_fj_deg: p.theta_fj_deg,
    profile_m_l_knm: p.m_l_knm,
    profile_phi_0_deg: p.phi_0_deg,
  };
  return {
    result,
    method: 'Series-spring correction of a global analysis run with a constant joint stiffness k_0: K from a 10 deg '
      + 'pre-run of the stress-joint shooting solve, k_s = k(theta_n) the last table value, '
      + 'theta_s\' = theta_s (1 + k_0/K)/(1 + k_s/K), theta_d\' solved as the fixed point '
      + 'theta_d\' = theta_d (1 + k_0/K)/(1 + k(theta_d\')/K) to 1e-9 deg with k linear in the table (refused outside it), '
      + 'M_fj = k_s theta_s\' + k(theta_d\') theta_d\', k_sec = M_fj/theta_fj, total rotation theta_fj + M_fj/K, then '
      + `the profile at (theta, k_sec). K: ${kSource}.`,
    references: [
      'Series-spring correction (1 + k_0/K)/(1 + k/K): attributed by the source workbook to a design manual that is not '
        + 'public; not established',
      'Semi-infinite beam under axial tension, K = sqrt(E I T): beam-column theory (for example Timoshenko, Strength of '
        + 'Materials); edition and section not established',
      'digitalmodel riser.flex_joint_profile (#7829): workbook port, non-linear golden cases 4 and 5 reproduced to 1e-6',
    ],
    assumptions: [
      'The joint table is supplier secant stiffness against rotation amplitude, linear between points.',
      'The pseudo-static stiffness is the large-rotation table value k(theta_n).',
      'Constant bore od_m - 2 wt_m along the stress joint; steel section only.',
    ],
    validity_range: [
      'The tool refuses any dynamic rotation outside the table, including intermediate interpolation steps. '
        + 'It does not check the pseudo-static or combined joint rotation against the table.',
      'Stress-joint stresses, von Mises and fatigue checks are not given here.',
    ],
    warnings,
  };
}

const unitChecks = profileTool.unitChecks;

// Issue #7829 golden case 4 (geometry of case 1), with the pre-run joint stiffness that reproduces its K.
const TABLE_DEG = [0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 3, 4, 6, 8, 10, 12, 15];
const EXAMPLE = { od_m: 0.254, wt_m: 0.02, wt_top_m: 0.035, l1_m: 0.3, l_m: 3, taper_k_per_m: 0, e_gpa: 207,
  tension_kn: 1500, k_0_knm_deg: 40, theta_s_deg: 5, theta_d_deg: 3, table_deg: TABLE_DEG,
  table_knm_deg: TABLE_DEG.map(th => Math.round(100 * (th / 0.01) ** -0.3 * 1e4) / 1e4),
  k_pre_knm_deg: 24 };

module.exports = {
  name: 'static_dynamic_joint_rotation',
  listTitle: 'Flex joint rotation',
  title: 'Non-linear riser flex joint: pseudo-static and dynamic rotation and moment',
  description: 'Flex joint stiffness table: corrected rotations; series-spring correction, pre-run.',
  inputSchema,
  crossCheck,
  compute,
  unitChecks,
  portedFrom: ['digitalmodel.riser.flex_joint_profile.static_dynamic_joint_rotation'],
  source: 'mcp-server/tools/static-dynamic-joint-rotation.js',
  links: {},
  example: EXAMPLE,
  evidence: {
    checked_against: {
      check_kind: 'independent code',
      comparator: 'The synthetic workbook cases 4 and 5 of digitalmodel issue #7829, reproduced by digitalmodel '
        + 'riser.flex_joint_profile to 1e-6 relative in its golden-case tests with the pre-run joint stiffness '
        + 'inverted from the golden K (24 and 77 kN.m/deg), and digitalmodel parity at 69cf8e37 (4 cases). The tool example is case 4.',
    },
    known_limits: [
      'No published flex-joint case or supplier calculation is compared; the workbook cases are synthetic.',
      'The series-spring correction (1 + k_0/K)/(1 + k/K) is attributed by the workbook to a design manual that is not public; its source is not established.',
      'The workbook\'s pre-run joint stiffness is not established: with k_0 as the pre-run stiffness, K differs from the golden K by about 6e-5 relative.',
      'The joint table is interpolated linearly between points; the pseudo-static and combined rotations are not checked against the table range.',
      'Constant bore, steel section only; stress-joint stresses, von Mises and fatigue are not given.',
    ],
  },
  catalog: {
    label: { text: 'non-linear flex-joint rotation', intro: 'correct joint rotations for a stiffness table' },
    page: {
      summary: 'Pseudo-static and dynamic rotation of a riser flexible joint whose stiffness falls with rotation, corrected '
        + 'from a global analysis run with a constant joint stiffness, with the joint moment, the secant stiffness and the '
        + 'moment profile of the stress joint below it.',
      basis: 'Series-spring correction and tensioned beam-column theory, as ported from a design workbook by digitalmodel '
        + 'riser.flex_joint_profile',
      example: 'A global analysis with a constant 40 kNm/deg flex joint gave 5 deg pseudo-static and 3 deg dynamic rotation. '
        + 'With the supplier stiffness table, what are the corrected rotations and the joint moment?',
    },
  },
};
