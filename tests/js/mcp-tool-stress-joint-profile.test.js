/**
 * stress_joint_profile: tests specific to this tool. Shared checks run in mcp-server.test.js.
 *
 * Comparators are the linear-joint golden cases 1 to 3 of digitalmodel issue #7829 (workbook formulas run with
 * synthetic inputs, reproduced by an independent plain-Python march), converted from mm, kN, MPa to the tool's
 * m, kN, GPa. They are independent of this tool. Tolerance: relative 1e-6 (2e-6 on the rotations), as in the issue.
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');

const BASE = { od_m: 0.254, wt_m: 0.02, wt_top_m: 0.035, l1_m: 0.3, l_m: 3, taper_k_per_m: 0, e_gpa: 207,
  tension_kn: 1500, k_fj_knm_deg: 30, theta_deg: 6 };
const CASES = [
  ['case 1', BASE, { z_n_m: 13.08, k_inf_knm_deg: 97.916847, k_sj_knm_deg: 117.417558, theta_fj_deg: 4.778979,
    phi_0_deg: 1.221021, m_0_knm: 143.369357, m_l_knm: 67.980585, phi_l_deg: 0.694284 }],
  ['case 2 (parabolic taper)', { ...BASE, od_m: 0.324, wt_m: 0.025, wt_top_m: 0.045, l1_m: 0.5, l_m: 4, taper_k_per_m: 1e-3,
    tension_kn: 2500, k_fj_knm_deg: 50, theta_deg: 8 },
  { z_n_m: 13.08, k_inf_knm_deg: 204.104257, k_sj_knm_deg: 243.991476, theta_fj_deg: 6.639416, phi_0_deg: 1.360584,
    m_0_knm: 331.970817, m_l_knm: 148.686747, phi_l_deg: 0.728498 }],
  ['case 3 (near-rigid joint)', { ...BASE, wt_m: 0.022, wt_top_m: 0.04, l1_m: 0.4, l_m: 2.5, tension_kn: 2000,
    k_fj_knm_deg: 1e6, theta_deg: 2 },
  { z_n_m: 13.06, k_inf_knm_deg: 117.164143, k_sj_knm_deg: 142.332852, phi_0_deg: 1.999715, m_0_knm: 284.625193,
    m_l_knm: 142.947002, phi_l_deg: 1.220104 }],
];
const ROTATIONS = new Set(['phi_0_deg', 'phi_l_deg']);

describe('stress_joint_profile', () => {
  const tool = TOOLS.find(t => t.name === 'stress_joint_profile');
  const { call } = server();
  const run = args => call('stress_joint_profile', args);
  const ok = args => run(args).structuredContent;

  test('the tool is listed and its example is golden case 1', () => {
    expect(tool).toBeDefined();
    expect(tool.example).toEqual(BASE);
  });

  test.each(CASES)('issue #7829 %s', (_, args, expected) => {
    const { result: r } = ok(args);
    for (const [key, value] of Object.entries(expected)) {
      const tol = ROTATIONS.has(key) ? 2e-6 : 1e-6;
      expect([key, Math.abs(r[key] / value - 1) <= tol]).toEqual([key, true]);
    }
    expect(r.nodes).toBe(306);
  });

  test('case 3 joint rotation is 0.000285 deg (absolute, the value is rounded to 6 decimals)', () => {
    expect(ok(CASES[2][1]).result.theta_fj_deg).toBeCloseTo(0.000285, 6);
  });

  test('the joint share matches theta / (1 + k_fj / K_sj) (series springs)', () => {
    const { result: r } = ok(BASE);
    expect(r.theta_fj_deg).toBeCloseTo(6 / (1 + 30 / r.k_sj_knm_deg), 9);
    expect(r.m_0_knm).toBeCloseTo(30 * r.theta_fj_deg, 9);
  });

  test('a parabolic coefficient above (t_top - t)/(L - L1)^2 is refused', () => {
    const reply = run({ ...BASE, taper_k_per_m: 0.003 });
    expect(reply.isError).toBe(true);
    expect(reply.content[0].text).toMatch(/taper_k_per_m: must be at most/);
  });

  test('a short far end is warned (z_N under 2 sqrt(EI/T))', () => {
    const envelope = ok({ ...BASE, steps_m: [0.01, 0.015, 0.02] });
    expect(envelope.warnings.join(' ')).toMatch(/semi-infinite far-end condition is poor/);
  });

  test('steps too short to reach the end of the stress joint are refused', () => {
    const reply = run({ ...BASE, steps_m: [0.005, 0.008, 0.012] });
    expect(reply.isError).toBe(true);
    expect(reply.content[0].text).toMatch(/steps_m: the grid ends before l_m/);
  });
});
