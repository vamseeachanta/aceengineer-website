/**
 * suction_caisson_installation: tests specific to this tool. Shared checks run in mcp-server.test.js.
 *
 * Comparators are DNV-RP-E303 (October 2005) Appendix A Eq. (A-1) to (A-3) and Section A2.4 written by hand,
 * as in tests/geotechnical/test_suction_caisson_installation_7318.py of digitalmodel.
 * No expected value is read from the tool or the digitalmodel port.
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');

const CASE = {
  diameter_m: 5, wall_thickness_m: 0.025, penetration_m: 10, su_dss_avg_kpa: 20, su_tip_avg_kpa: 30, alpha: 0.5,
  nc_tip: 7.5, nc_heave: 9, gamma_kn_m3: 6, weight_kn: 500,
};
const PI = Math.PI;

describe('suction_caisson_installation', () => {
  const tool = TOOLS.find(t => t.name === 'suction_caisson_installation');
  const { call } = server();
  const ok = args => call('suction_caisson_installation', args).structuredContent;

  test('the tool is listed, ports the digitalmodel function and its example is the hand case', () => {
    expect(tool).toBeDefined();
    expect(tool.example).toEqual(CASE);
    expect(tool.portedFrom).toEqual(['digitalmodel.geotechnical.suction_caisson_installation.suction_caisson_installation']);
  });

  test('Eq. (A-1) to (A-3) and A2.4 by hand for D 5 m, t 0.025 m, z 10 m', () => {
    const r = ok(CASE).result;
    // A_wall = pi (5 + 4.95) 10; side = 99.5 pi x 0.5 x 20 = 995 pi.
    expect(r.side_shear_kn).toBeCloseTo(995 * PI, 9);
    // A_tip = pi/4 (25 - 24.5025) = 0.124375 pi; tip = 285 x A_tip.
    expect(r.tip_resistance_kn).toBeCloseTo(285 * 0.124375 * PI, 9);
    expect(r.penetration_resistance_kn).toBeCloseTo(1030.446875 * PI, 9);
    // A_in = 6.125625 pi.
    expect(r.required_underpressure_kpa).toBeCloseTo((1030.446875 * PI - 500) / (6.125625 * PI), 9);
    expect(r.allowable_underpressure_kpa).toBeCloseTo(25820 / 99, 9);
    expect(r.within_allowable).toBe(true);
    expect(r.plug_heave_m).toBeCloseTo(1.24375 / 6.125625, 12);
  });

  test('self-weight penetration over the full depth halves the heave', () => {
    const half = ok({ ...CASE, self_weight_depth_m: 10 }).result.plug_heave_m;
    expect(half).toBeCloseTo(0.5 * 1.24375 / 6.125625, 12);
  });

  test('strong wall clay over a weak tip exceeds the allowable underpressure and warns', () => {
    const out = ok({ ...CASE, su_dss_avg_kpa: 60, su_tip_avg_kpa: 5, nc_heave: 6.2, weight_kn: 0 });
    expect(out.result.within_allowable).toBe(false);
    expect(out.warnings.join(' ')).toMatch(/exceeds the allowable underpressure/);
  });
});
