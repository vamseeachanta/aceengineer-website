/**
 * spudcan_stiff_over_soft_zheng_2016: tests specific to this tool. Shared checks run in mcp-server.test.js.
 *
 * Hand calculations use Zheng et al. (2016) Eqs. 3-5. The helper gives the fits before applying either bound.
 * The example inputs are those of Lee et al. (2022) Table 2, test T1 (D = 12 m, t/D = 1, 36 over 14 kPa, k = 0).
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');

const report = require('../../scripts/mcp/report-tools/spudcan_stiff_over_soft_zheng_2016');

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

  test('T1 geometry: peak and depth equal the hand arithmetic of the fit', () => {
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

  test.each([
    [12, 12, 40, 30, 2.5],
    [10, 10, 50, 40, 2],
    [12, 30, 50, 40, 10],
  ])('Zheng Eq. 4 caps the depth for D = %i and t = %i at the interface', (d, t, stiff, soft, k) => {
    const { result: r } = ok({ diameter_m: d, crust_thickness_m: t, su_crust_kpa: stiff, su_soft_kpa: soft, soft_gradient_kpa_m: k });
    expect(r.in_calibration_range).toBe(true);
    expect(r.d_peak_m).toBe(t);
    expect(r.d_peak_over_d).toBe(t / d);
    expect(r.peak_in_crust).toBe(false);
  });

  test('Zheng Eq. 5 normalizes the governing pressure by the soft strength', () => {
    const { result: r } = ok({ diameter_m: 10, crust_thickness_m: 2.5, su_crust_kpa: 60, su_soft_kpa: 15, q_u0_kpa: 225 });
    expect(r.q_peak_fit_kpa).toBeCloseTo(193.189484, 6);
    expect(r.q_peak_over_su_soft).toBe(15);
  });

  test('the report distinguishes the fitted pressure from the governing lower bound', () => {
    const args = { ...T1, q_u0_kpa: 400 };
    const answer = report.answer(args, ok(args).result, n => n.toFixed(3));
    expect(answer).toMatch(/fitted net.*233\.755 kPa/i);
    expect(answer).toMatch(/governing net.*400\.000 kPa/i);
  });

  test('a supplied q_u0 above the fit governs as the lower bound (Lee et al. 2022 Eq. 3)', () => {
    const { result: r } = ok({ ...T1, q_u0_kpa: 400 });
    expect(r.q_peak_kpa).toBe(400);
    rel(r.q_peak_over_su_soft, 400 / 14);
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

  test('Zheng Eqs. 3-5 give net pressure and resistance, with buoyancy added for total reaction', () => {
    const envelope = ok({ diameter_m: 12, crust_thickness_m: 6, su_crust_kpa: 32, su_soft_kpa: 16, soft_gradient_kpa_m: 0.8 });
    expect(envelope.result.peak_force_kn).toBeCloseTo(23880.85, 2);
    expect(envelope.method.description).toMatch(/net pressure/i);
    expect(envelope.method.description).toMatch(/net resistance.*buoyancy/i);
    expect(report.labels.peak_force_kn[0]).toMatch(/net/i);
    expect(envelope.method.references[0]).toMatch(/Zheng.*2016.*Eqs. 3-5/);
    expect(envelope.result.not_established.join(' ')).not.toMatch(/net or gross/);
    expect(envelope.result.not_established.join(' ')).toMatch(/ISO 19905-1:2016/);
    expect(envelope.method.references.join(' ')).toMatch(/Lee et al\. \(2022\), Ocean Engineering 266, 112657/);
  });

  test('soft clay as strong as the crust is refused', () => {
    const reply = run({ ...T1, su_soft_kpa: 36 });
    expect(reply.isError).toBe(true);
    expect(reply.content[0].text).toMatch(/su_soft_kpa: must be weaker than su_crust_kpa/);
  });
});
