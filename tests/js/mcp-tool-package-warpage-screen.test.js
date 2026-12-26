/**
 * package_warpage_screen: tests specific to this tool. Shared checks run in mcp-server.test.js.
 *
 * Comparators are written by hand from Timoshenko's bi-metal formula (J. Opt. Soc. Am. 11(3), 1925, pp. 233-255)
 * and the circular-arc sagitta, as in tests/thermal/test_package_thermal_8060.py of digitalmodel. No expected value
 * is read from the tool.
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');

// Two equal layers (E and t equal): 1/rho = 1.5 (alpha2 - alpha1) dT / h = 1.5 x 14e-6 x (-200) / 1e-3 = -4.2 1/m.
const CASE = {
  die_dims_mm: [10, 10],
  substrate_dims_mm: [40, 30],
  stack_layers: [
    { cte_ppm_per_k: 3, modulus_gpa: 100, thickness_mm: 0.5 },
    { cte_ppm_per_k: 17, modulus_gpa: 100, thickness_mm: 0.5 },
  ],
  reflow_delta_t_c: -200,
};
const sagittaUm = (kappa, spanMm) => {
  const r = 1 / Math.abs(kappa);
  const half = spanMm * 1e-3 / 2;
  return (r - Math.sqrt(r * r - half * half)) * 1e6;
};

// Timoshenko (1925): 1/rho = 6 (1+m)^2 da dT / (h [3 (1+m)^2 + (1+mn)(m^2 + 1/(mn))]), m = t1/t2, n = E1/E2.
const timoshenko = (t1, t2, e1, e2, da, dt) => {
  const m = t1 / t2;
  const n = e1 / e2;
  const h = (t1 + t2) * 1e-3;
  return 6 * (1 + m) ** 2 * da * dt / (h * (3 * (1 + m) ** 2 + (1 + m * n) * (m * m + 1 / (m * n))));
};

describe('package_warpage_screen', () => {
  const tool = TOOLS.find(t => t.name === 'package_warpage_screen');
  const { call } = server();
  const ok = args => call('package_warpage_screen', args).structuredContent;

  test('the tool is listed, ports the digitalmodel screen and its example is the two equal layers heated 200 K', () => {
    expect(tool).toBeDefined();
    expect(tool.example).toEqual({ ...CASE, reflow_delta_t_c: 200 });
    expect(tool.portedFrom).toEqual(['digitalmodel.thermal.package_thermal.package_warpage_screen']);
  });

  test('equal stack_layers: curvature -4.2 1/m, bottom layer convex, mid-plane strain the mean free strain -2e-3', () => {
    const r = ok(CASE).result;
    expect(r.curvature_1_m).toBeCloseTo(-4.2, 12);
    expect(r.radius_m).toBeCloseTo(1 / 4.2, 12);
    expect(r.convex_side).toBe('bottom layer');
    expect(r.mid_plane_strain).toBeCloseTo(-2e-3, 15);
    expect(r.total_thickness_mm).toBeCloseTo(1, 14);
    expect(r.cte_mismatch_strain).toBeCloseTo(14e-6 * 200, 15);
    expect(r.warpage.die.diagonal_mm).toBeCloseTo(Math.hypot(10, 10), 12);
    expect(r.warpage.die.warpage_um).toBeCloseTo(sagittaUm(-4.2, Math.hypot(10, 10)), 7);
    expect(r.warpage.substrate.diagonal_mm).toBeCloseTo(50, 12);
    expect(r.warpage.substrate.warpage_um).toBeCloseTo(sagittaUm(-4.2, 50), 7);
    expect(r.limit.status).toBe('not established');
  });

  test('heating instead of cooling flips the sign: curvature +4.2 1/m, top layer convex, same warpage', () => {
    const r = ok({ ...CASE, reflow_delta_t_c: 200 }).result;
    expect(r.curvature_1_m).toBeCloseTo(4.2, 12);
    expect(r.convex_side).toBe('top layer');
    expect(r.warpage.substrate.warpage_um).toBeCloseTo(sagittaUm(4.2, 50), 7);
  });

  test.each([[0.3, 0.9, 70, 20], [1.2, 0.4, 25, 180]])('two layers t1 %s, t2 %s mm, E1 %s, E2 %s GPa match Timoshenko', (t1, t2, e1, e2) => {
    const r = ok({ ...CASE, stack_layers: [
      { cte_ppm_per_k: 3, modulus_gpa: e1, thickness_mm: t1 },
      { cte_ppm_per_k: 17, modulus_gpa: e2, thickness_mm: t2 },
    ] }).result;
    const expected = timoshenko(t1, t2, e1, e2, 14e-6, -200);
    expect(Math.abs(r.curvature_1_m / expected - 1)).toBeLessThan(1e-9);
  });

  test('a caller limit is compared with the substrate-diagonal warpage', () => {
    const r = ok({ ...CASE, warpage_limit_um: 100 }).result;
    const governing = sagittaUm(-4.2, 50);
    expect(governing).toBeGreaterThan(100);
    expect(r.limit.status).toBe('exceeds limit');
    expect(r.limit.limit_um).toBe(100);
    expect(r.limit.governing_warpage_um).toBeCloseTo(governing, 7);
    expect(ok({ ...CASE, warpage_limit_um: 5000 }).result.limit.status).toBe('within limit');
  });

  test('a uniform CTE stack does not bend and its radius is null (infinite)', () => {
    const r = ok({ ...CASE, stack_layers: CASE.stack_layers.map(x => ({ ...x, cte_ppm_per_k: 10 })) }).result;
    expect(r.curvature_1_m).toBe(0);
    expect(r.radius_m).toBeNull();
    expect(r.convex_side).toBe('flat');
    expect(r.warpage.substrate.warpage_um).toBe(0);
  });

  test('the JESD22-B112 limits and a die smaller than its substrate are reported as not established', () => {
    const out = ok(CASE);
    expect(out.result.not_established.join(' ')).toMatch(/JESD22-B112/);
    expect(out.warnings.join(' ')).toMatch(/every layer covers the substrate/);
  });
});
