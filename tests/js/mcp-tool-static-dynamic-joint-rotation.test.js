/**
 * static_dynamic_joint_rotation: tests specific to this tool. Shared checks run in mcp-server.test.js.
 *
 * Comparators are the non-linear-joint golden cases 4 and 5 of digitalmodel issue #7829 (workbook formulas run with
 * synthetic inputs, reproduced there by an independent plain-Python march), converted from mm, kN, MPa to the tool's
 * m, kN, GPa. The joint table is k_i = round(k_ref (theta_i/0.01)^-alpha, 4) kNm/deg on 14 rotations. The pre-run joint
 * stiffnesses 24 and 77 kNm/deg that reproduce the golden K row were found in digitalmodel #7929 by inverting the 10 deg
 * pre-run (the workbook input is not established). Tolerance: relative 1e-6.
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');

const TABLE_DEG = [0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 3, 4, 6, 8, 10, 12, 15];
const table = (kRef, alpha) => TABLE_DEG.map(th => Math.round(kRef * (th / 0.01) ** -alpha * 1e4) / 1e4);
const GEOM_1 = { od_m: 0.254, wt_m: 0.02, wt_top_m: 0.035, l1_m: 0.3, l_m: 3, taper_k_per_m: 0, e_gpa: 207,
  tension_kn: 1500 };
const GEOM_2 = { od_m: 0.324, wt_m: 0.025, wt_top_m: 0.045, l1_m: 0.5, l_m: 4, taper_k_per_m: 1e-3, e_gpa: 207,
  tension_kn: 2500 };
const CASE_4 = { ...GEOM_1, k_0_knm_deg: 40, theta_s_deg: 5, theta_d_deg: 3, table_deg: TABLE_DEG,
  table_knm_deg: table(100, 0.3) };
const CASE_5 = { ...GEOM_2, k_0_knm_deg: 60, theta_s_deg: 8, theta_d_deg: 2, table_deg: TABLE_DEG,
  table_knm_deg: table(150, 0.25) };
const X4 = { k_riser_knm_deg: 117.414945, k_s_knm_deg: 11.1474, theta_s_mod_deg: 6.122125, m_s_knm: 68.245774,
  theta_d_mod_deg: 3.505215, k_d_knm_deg: 17.31141, m_d_knm: 60.680213, theta_fj_deg: 9.62734, m_fj_knm: 128.925987,
  k_sec_knm_deg: 13.391652, pipe_rotation_deg: 1.098037, theta_total_deg: 10.725377, profile_k_sj_knm_deg: 117.418095,
  profile_m_0_knm: 128.926341, profile_theta_fj_deg: 9.627366 };
const X5 = { k_riser_knm_deg: 243.976105, k_s_knm_deg: 24.1029, theta_s_mod_deg: 9.071239, m_s_knm: 218.643177,
  theta_d_mod_deg: 2.14595, k_d_knm_deg: 39.326022, m_d_knm: 84.391679, theta_fj_deg: 11.217189, m_fj_knm: 303.034855,
  k_sec_knm_deg: 27.015221, pipe_rotation_deg: 1.242068, theta_total_deg: 12.459257, profile_k_sj_knm_deg: 243.992692,
  profile_m_0_knm: 303.036909, profile_theta_fj_deg: 11.217265 };
const CASES = [
  ['case 4, 10 deg pre-run at 24 kNm/deg', { ...CASE_4, k_pre_knm_deg: 24 }, X4],
  ['case 5, 10 deg pre-run at 77 kNm/deg', { ...CASE_5, k_pre_knm_deg: 77 }, X5],
];

describe('static_dynamic_joint_rotation', () => {
  const tool = TOOLS.find(t => t.name === 'static_dynamic_joint_rotation');
  const { call } = server();
  const run = args => call('static_dynamic_joint_rotation', args);
  const ok = args => run(args).structuredContent;

  test('the tool is listed and its example is golden case 4 with the 24 kNm/deg pre-run', () => {
    expect(tool).toBeDefined();
    expect(tool.example).toEqual({ ...CASE_4, k_pre_knm_deg: 24 });
  });

  test.each(CASES)('issue #7829 %s', (_, args, expected) => {
    const { result: r } = ok(args);
    for (const [key, value] of Object.entries(expected)) {
      expect([key, Math.abs(r[key] / value - 1) <= 1e-6]).toEqual([key, true]);
    }
  });

  test('the default pre-run with k_0 is within 1e-4 of the golden K, not 1e-6 (pre-run input not established)', () => {
    const { result: r } = ok(CASE_4);
    expect(Math.abs(r.k_riser_knm_deg / X4.k_riser_knm_deg - 1)).toBeLessThan(1e-4);
    expect(Math.abs(r.k_riser_knm_deg / X4.k_riser_knm_deg - 1)).toBeGreaterThan(1e-6);
  });

  test('the series-spring correction holds: theta_s\' = theta_s (1 + k_0/K)/(1 + k_s/K)', () => {
    const { result: r } = ok(CASES[0][1]);
    const K = r.k_riser_knm_deg;
    expect(r.theta_s_mod_deg).toBeCloseTo(5 * (1 + 40 / K) / (1 + r.k_s_knm_deg / K), 9);
    expect(r.m_fj_knm).toBeCloseTo(r.m_s_knm + r.m_d_knm, 9);
    expect(r.theta_total_deg).toBeCloseTo(r.theta_fj_deg + r.m_fj_knm / K, 9);
  });

  test('the guide and reply limit the table check to dynamic interpolation', () => {
    const { result, validity_range } = ok({ ...tool.example, theta_s_deg: 16 });
    expect(result.theta_s_mod_deg).toBeCloseTo(19.590799, 6);
    expect(result.theta_fj_deg).toBeCloseTo(23.096014, 6);
    expect(result.m_fj_knm).toBeCloseTo(279.066691, 6);
    const page = require('fs').readFileSync(require('path').join(__dirname, '../../docs/mcp/tools/static_dynamic_joint_rotation.md'), 'utf8');
    for (const text of [page, validity_range.join(' ')]) {
      expect(text).toMatch(/dynamic rotation.*outside the table/i);
      expect(text).toMatch(/does not check.*static.*combined.*against the table/i);
    }
  });

  test('a dynamic rotation outside the joint table is refused', () => {
    const reply = run({ ...tool.example, theta_d_deg: 16 });
    expect(reply.isError).toBe(true);
    expect(reply.content[0].text).toMatch(/outside the joint stiffness table/);
  });

});
