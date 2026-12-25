/**
 * spudcan_stiff_over_soft_zheng_2016: tests specific to this tool. Shared checks run in mcp-server.test.js.
 *
 * Expected values are hand arithmetic of the Zheng et al. (2016) fit as restated with L/D = 0 in
 * Lee et al. (2022) Eqs. 2-3 and J. Mar. Sci. Eng. 2025, 13, 1344, Eqs. 2-3, the same lines digitalmodel pins in
 * tests/geotechnical/test_spudcan_zheng_2016_7713.py (#7713, #7845):
 *   q_peak / s_ub = 6.35 + 5 [(s_ub/s_ut)^-1 (t/D)^0.75 (1 + kD/s_ub)^0.5]^0.77
 *   d_peak / D    = 1.3 (s_ub/s_ut)^1.5 (t/D) (1 + kD/s_ub)^0.5
 * The example inputs are those of Lee et al. (2022) Table 2, test T1 (D = 12 m, t/D = 1, 36 over 14 kPa, k = 0).
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');

const hand = (r, t, g) => {
  const x = (1 / r) * t ** 0.75 * Math.sqrt(1 + g);
  return [6.35 + 5 * x ** 0.77, 1.3 * r ** 1.5 * t * Math.sqrt(1 + g)];
};
const T1 = { diameter_m: 12, crust_thickness_m: 12, su_crust_kpa: 36, su_soft_kpa: 14 };

describe('spudcan_stiff_over_soft_zheng_2016', () => {
  const tool = TOOLS.find(t => t.name === 'spudcan_stiff_over_soft_zheng_2016');
  const { call } = server();
  const run = args => call('spudcan_stiff_over_soft_zheng_2016', args);
  const ok = args => run(args).structuredContent;
  const rel = (actual, expected, tol = 1e-12) => expect(Math.abs(actual - expected)).toBeLessThanOrEqual(tol * Math.abs(expected));

  test('the tool is listed, ports the digitalmodel screen, and its example is the Lee et al. (2022) T1 geometry', () => {
    expect(tool).toBeDefined();
    expect(tool.portedFrom).toEqual(['digitalmodel.geotechnical.spudcan_zheng_2016.zheng_2016_peak_screen']);
    expect(tool.example).toEqual(T1);
  });

  test('T1 geometry: peak and depth equal the hand arithmetic of the restated fit', () => {
    const { result: r } = ok(T1);
    const [q, d] = hand(14 / 36, 1, 0);
    rel(r.q_peak_over_su_soft, q);
    rel(r.q_peak_over_su_soft, 16.696759213819853, 1e-9);
    rel(r.q_peak_kpa, 14 * q);
    rel(r.q_peak_fit_kpa, 14 * q);
    rel(r.d_peak_m, 12 * d);
    rel(r.d_peak_over_d, d);
    rel(r.peak_force_kn, 14 * q * (Math.PI / 4) * 144);
    expect(r.peak_in_crust).toBe(true);
    expect(r.in_calibration_range).toBe(true);
    expect(r.lower_bound_status).toBe('not applied: q_u0_kpa not supplied');
    expect(r.q_u0_kpa).toBeNull();
  });

  test('a soft-clay gradient: s_ub/s_ut 0.25, t/D 1, kD/s_ub 3 gives q_peak/s_ub 31.144', () => {
    // D = 10 m, t = 10 m, s_ut = 40 kPa, s_ub = 10 kPa, k = 3 kPa/m: kD/s_ub = 3.
    const { result: r } = ok({ diameter_m: 10, crust_thickness_m: 10, su_crust_kpa: 40, su_soft_kpa: 10, soft_gradient_kpa_m: 3 });
    const [q, d] = hand(0.25, 1, 3);
    rel(r.q_peak_over_su_soft, q);
    expect(r.q_peak_over_su_soft).toBeCloseTo(31.144, 3);
    rel(r.d_peak_over_d, d);
    rel(r.gradient_ratio, 3);
  });

  test('a supplied q_u0 above the fit governs as the lower bound (Lee et al. 2022 Eq. 3)', () => {
    const { result: r } = ok({ ...T1, q_u0_kpa: 400 });
    expect(r.q_peak_kpa).toBe(400);
    expect(r.lower_bound_status).toBe('governs');
    const low = ok({ ...T1, q_u0_kpa: 100 }).result;
    expect(low.lower_bound_status).toBe('does not govern');
    rel(low.q_peak_kpa, low.q_peak_fit_kpa);
  });

  test('outside the calibration range the tool warns and says so', () => {
    const envelope = ok({ diameter_m: 10, crust_thickness_m: 1, su_crust_kpa: 120, su_soft_kpa: 10 });
    expect(envelope.result.in_calibration_range).toBe(false);
    expect(envelope.warnings.join(' ')).toMatch(/s_ub\/s_ut = 0\.08333 is outside the calibration range 0\.25-0\.8/);
    expect(envelope.warnings.join(' ')).toMatch(/t\/D = 0\.1 is outside the calibration range 0\.25-2\.5/);
  });

  test('the gaps are named: net or gross basis and the ISO 19905-1 form', () => {
    const envelope = ok(T1);
    expect(envelope.result.not_established.join(' ')).toMatch(/net or gross basis of q_peak/);
    expect(envelope.result.not_established.join(' ')).toMatch(/ISO 19905-1:2016/);
    expect(envelope.method.references.join(' ')).toMatch(/Lee et al\. \(2022\), Ocean Engineering 266, 112657/);
  });

  test('soft clay as strong as the crust is refused', () => {
    const reply = run({ ...T1, su_soft_kpa: 36 });
    expect(reply.isError).toBe(true);
    expect(reply.content[0].text).toMatch(/su_soft_kpa: must be weaker than su_crust_kpa/);
  });
});
