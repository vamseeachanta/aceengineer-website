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

  // After-merge read of #598, point 1. Comparators: independent bisection on the physical branch (second reader).
  test('a soft joint on a small pipe takes the physical root, not a wrapped rotation', () => {
    const { result: r } = ok({ ...BASE, od_m: 0.168, wt_m: 0.01, wt_top_m: 0.0175, k_fj_knm_deg: 0.5, theta_deg: 10 });
    expect(r.theta_fj_deg).toBeCloseTo(9.901692, 5);
    expect(r.phi_0_deg).toBeCloseTo(0.098308, 5);
    expect(r.k_sj_knm_deg / 50.360767 - 1).toBeLessThan(1e-6);
    expect(r.m_0_knm).toBeCloseTo(4.950846, 5);
  });

  test('a 1 m middle step (the schema maximum) keeps the physical taper-end moment', () => {
    const { result: r } = ok({ ...BASE, steps_m: [0.025, 1, 0.06] });
    expect(r.m_l_knm).toBeCloseTo(67.861, 3);
    expect(r.phi_0_deg).toBeGreaterThan(0);
    expect(r.phi_0_deg).toBeLessThan(6);
  });

  // Point 2: the closure scales with the imposed rotation, so the joint share keeps its sign.
  test('a 1e-9 deg rotation closes relative to theta and the joint moment matches its rotation', () => {
    const { result: r } = ok({ ...BASE, theta_deg: 1e-9, k_fj_knm_deg: 500, steps_m: [0.025, 0.04, 0.12] });
    expect(r.theta_fj_deg).toBeGreaterThan(0);
    expect(r.phi_0_deg).toBeLessThan(1e-9);
    expect(Math.abs(r.m_0_knm / (500 * r.theta_fj_deg) - 1)).toBeLessThan(1e-6);
    expect(r.residual_deg).toBeLessThanOrEqual(1e-10 * 1e-9);
  });

  // Point 3: (0.03 - 0.02)/(3 - 1)^2 = 0.0025 exactly; binary arithmetic gives 0.0024999999999999996.
  test('a taper exactly at the monotonic limit is accepted (inclusive atMost)', () => {
    const reply = run({ ...BASE, wt_top_m: 0.03, l1_m: 1, taper_k_per_m: 0.0025 });
    expect(reply.isError).toBeFalsy();
    expect(reply.structuredContent.result.m_0_knm).toBeCloseTo(142.039725, 5);
  });

  // Point 4: z is measured down from the joint; M and phi fall with z.
  test('the method states the equations with the signs of the downward z', () => {
    const { description: method } = ok(BASE).method;
    expect(method).toMatch(/dM\/dz = -T sin\(phi\)/);
    expect(method).toMatch(/dphi\/dz = -M\/\(E I\)/);
  });

  // Accepted input domain: finite JSON numbers inside the schema bounds (validate.js), steps_m a list of three.
  const NOT_NUMBERS = [true, false, null, '', '0.254', '6 deg', 'NaN', '2026-12-26', '12:00:00', 'P1D', {}, [],
    { re: 1, im: 0 }];
  test.each(Object.keys(BASE))('%s refuses booleans, null, text, dates, durations and objects', field => {
    for (const bad of NOT_NUMBERS) {
      const reply = run({ ...BASE, [field]: bad });
      expect([field, bad, reply.isError]).toEqual([field, bad, true]);
      expect(reply.content[0].text).toMatch(new RegExp(`${field}: must`));
    }
  });

  test('each step length refuses the same values, and NaN arrives as null', () => {
    for (const j of [0, 1, 2]) {
      for (const bad of [...NOT_NUMBERS, NaN, Infinity]) {
        const steps = [0.025, 0.04, 0.06];
        steps[j] = bad;
        const reply = run({ ...BASE, steps_m: steps });
        expect([j, bad, reply.isError]).toEqual([j, bad, true]);
      }
    }
  });

  test('steps too short to reach the end of the stress joint are refused', () => {
    const reply = run({ ...BASE, steps_m: [0.005, 0.008, 0.012] });
    expect(reply.isError).toBe(true);
    expect(reply.content[0].text).toMatch(/steps_m: the grid ends before l_m/);
  });
});
