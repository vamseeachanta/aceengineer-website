/**
 * ttr_static_screen: tests specific to this tool. Shared checks run in mcp-server.test.js.
 * Comparators use Math only, after tests/subsea/riser/test_ttr_screening.py in digitalmodel.
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');

describe('ttr_static_screen', () => {
  const tool = TOOLS.find(t => t.name === 'ttr_static_screen');
  const { call } = server();
  const run = args => call('ttr_static_screen', args);
  const ok = args => run(args).structuredContent;
  const annulus = (od, wt) => Math.PI / 4 * (od ** 2 - (od - 2 * wt) ** 2);
  // Archimedes on the example section: steel and oil in air less the seawater displaced by the outer diameter.
  const steel = annulus(0.27305, 0.020244) + annulus(0.1143, 0.00688);
  const contents = Math.PI / 4 * (0.27305 - 2 * 0.020244) ** 2 - annulus(0.1143, 0.00688);
  const ws = 9.80665 * (7850 * steel + 800 * contents - 1025 * Math.PI / 4 * 0.27305 ** 2);

  test('the weight and tension chain agree with the hand calculation', () => {
    const { result: r } = ok(tool.example);
    expect(r.submerged_weight_n_per_m).toBeCloseTo(ws, 9);
    expect(r.total_submerged_weight_n).toBeCloseTo(ws * 1500, 6);
    expect(r.top_tension_n).toBeCloseTo(1.4 * ws * 1500, 6);
    expect(r.base_tension_n).toBeCloseTo(0.4 * ws * 1500, 6);
    expect(r.tension_factor_over_minimum).toBeCloseTo(1.4 / 1.3, 12);
  });

  test('the geometric stroke is sqrt(L^2 + X^2) - L', () => {
    const { result: r } = ok(tool.example);
    expect(r.geometric_stroke_m).toBeCloseTo(Math.sqrt(1500 ** 2 + 30 ** 2) - 1500, 9);
    expect(r.geometric_stroke_ratio).toBeCloseTo(r.geometric_stroke_m / 7.5, 12);
  });

  test('a top tension gives the same tension factor as the factor path', () => {
    const { tf, ...bare } = tool.example;
    const r = ok({ ...bare, top_tension_n: 1.2 * ws * 1500 }).result;
    expect(r.tension_factor).toBeCloseTo(1.2, 12);
    expect(ok({ ...bare, top_tension_n: 1.2 * ws * 1500 }).warnings.join(' ')).toMatch(/below the minimum 1\.3/);
  });

  test('a spring of zero stiffness is the pinned end', () => {
    const pinned = ok(tool.example).result;
    const spring = ok({ ...tool.example, base_k_nm_rad: 0 }).result;
    expect(spring.angle_lower_rad).toBeCloseTo(pinned.angle_lower_rad, 12);
    expect(spring.max_bending_moment_nm).toBeCloseTo(pinned.max_bending_moment_nm, 6);
    expect(spring.base_moment_nm).toBe(0);
    expect(spring.wellhead_end).toBe('rotational spring');
  });

  test('a stress-joint spring carries M(0) = k theta(0) and reduces the lower angle', () => {
    const k = 2e8;
    const pinned = ok(tool.example).result;
    const r = ok({ ...tool.example, base_k_nm_rad: k }).result;
    expect(r.base_moment_nm).toBeCloseTo(k * r.angle_lower_rad, 3);
    expect(Math.abs(r.angle_lower_rad)).toBeLessThan(Math.abs(pinned.angle_lower_rad));
    expect(r.not_established.join(' ')).toMatch(/stress-joint taper is not modelled/);
  });

  test('an end angle above 10 deg is flagged as outside the small-angle model', () => {
    const r = ok({ ...tool.example, length_m: 600, inner: [], fluid_kg_m3: 1025, offset_m: 80,
      current_n_m: 120, tf: 1.25 });
    expect(r.result.small_angle_exceeded).toBe(true);
    expect(r.warnings.join(' ')).toMatch(/small-angle limit/);
  });

  test('the result is a screen and approves no design', () => {
    expect(ok(tool.example).validity_range.join(' ')).toMatch(/approves no design/);
  });
});
