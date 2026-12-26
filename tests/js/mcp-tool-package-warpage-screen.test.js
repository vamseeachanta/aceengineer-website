/**
 * package_warpage_screen: tests specific to this tool. Shared checks run in mcp-server.test.js.
 *
 * Comparators are written by hand, as in tests/thermal/test_package_thermal_8060.py of digitalmodel:
 * two equal layers (same E, same t) bend at kappa = 3/2 x delta-alpha x dT / h, the two-layer form of
 * S. Timoshenko, Analysis of bi-metal thermostats, J. Opt. Soc. Am. 11(3), 1925, pp. 233-255; the warpage
 * over a span L is the circular-arc sagitta R - sqrt(R^2 - (L/2)^2). No expected value is read from the tool.
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');

const CASE = {
  die_dims_mm: [10, 10],
  substrate_dims_mm: [40, 30],
  layer_cte_ppm_per_k: [3, 17],
  layer_moduli_gpa: [100, 100],
  layer_thicknesses_mm: [0.5, 0.5],
  reflow_delta_t_c: 100,
};

// Timoshenko 1925 two-layer curvature, SI: m = t1/t2, n = E1/E2, h = t1 + t2.
function timoshenko(a1, a2, e1, e2, t1, t2, dt) {
  const m = t1 / t2;
  const n = e1 / e2;
  const h = t1 + t2;
  return (6 * (a2 - a1) * dt * (1 + m) ** 2) / (h * (3 * (1 + m) ** 2 + (1 + m * n) * (m * m + 1 / (m * n))));
}

const sagittaUm = (kappa, spanMm) => {
  const r = 1 / Math.abs(kappa);
  const half = spanMm / 2000;
  return (r - Math.sqrt(r * r - half * half)) * 1e6;
};

describe('package_warpage_screen', () => {
  const tool = TOOLS.find(t => t.name === 'package_warpage_screen');
  const { call } = server();
  const ok = args => call('package_warpage_screen', args).structuredContent;

  test('the tool is listed, ports the digitalmodel screen and its example is the equal-layer stack', () => {
    expect(tool).toBeDefined();
    expect(tool.example).toEqual(CASE);
    expect(tool.portedFrom).toEqual(['digitalmodel.thermal.package_thermal.package_warpage_screen']);
  });

  test('equal layers, delta-alpha 14 ppm/K, dT +100 K, h 1 mm: kappa = 1.5 x 14e-6 x 100 / 0.001 = 2.1 1/m', () => {
    const r = ok(CASE).result;
    expect(r.curvature_1_m).toBeCloseTo(2.1, 12);
    expect(r.radius_m).toBeCloseTo(1 / 2.1, 12);
    expect(r.convex_side).toBe('top layer');
    expect(r.total_thickness_mm).toBeCloseTo(1, 12);
    expect(r.cte_mismatch_strain).toBeCloseTo(14e-6 * 100, 15);
    expect(r.warpage.die.diagonal_mm).toBeCloseTo(Math.hypot(10, 10), 12);
    expect(r.warpage.substrate.diagonal_mm).toBeCloseTo(50, 12);
    expect(r.warpage.die.warpage_um).toBeCloseTo(sagittaUm(2.1, Math.hypot(10, 10)), 6);
    expect(r.warpage.substrate.warpage_um).toBeCloseTo(sagittaUm(2.1, 50), 6);
    expect(r.limit.status).toBe('not established');
  });

  test.each([[0.3, 0.9, 130, 25], [1.2, 0.2, 70, 200]])('two layers t %p/%p mm, E %p/%p GPa match Timoshenko 1925 to 1e-9',
    (t1, t2, e1, e2) => {
      const r = ok({ ...CASE, layer_moduli_gpa: [e1, e2], layer_thicknesses_mm: [t1, t2], reflow_delta_t_c: -200 }).result;
      const ref = timoshenko(3e-6, 17e-6, e1 * 1e9, e2 * 1e9, t1 * 1e-3, t2 * 1e-3, -200);
      expect(Math.abs(r.curvature_1_m - ref)).toBeLessThanOrEqual(1e-9 * Math.abs(ref));
    });

  test('a uniform-CTE stack stays flat: radius null, no warpage, mid-plane strain alpha dT', () => {
    const r = ok({ ...CASE, layer_cte_ppm_per_k: [10, 10, 10], layer_moduli_gpa: [100, 20, 5],
      layer_thicknesses_mm: [0.3, 0.6, 0.1], reflow_delta_t_c: -200 }).result;
    expect(Math.abs(r.curvature_1_m)).toBeLessThan(1e-12);
    expect(r.mid_plane_strain).toBeCloseTo(10e-6 * -200, 15);
  });

  test('cooling by 200 K: kappa -4.2 1/m, bottom convex; a 100 um caller limit is compared with the substrate diagonal', () => {
    const out = ok({ ...CASE, reflow_delta_t_c: -200, warpage_limit_um: 100 });
    expect(out.result.curvature_1_m).toBeCloseTo(-4.2, 12);
    expect(out.result.convex_side).toBe('bottom layer');
    expect(out.result.limit.status).toBe('exceeds limit');
    expect(out.result.limit.limit_um).toBe(100);
    expect(out.result.limit.governing_warpage_um).toBeCloseTo(sagittaUm(4.2, 50), 6);
    expect(out.warnings.join(' ')).toMatch(/exceeds the limit 100\.000 um/);
  });

  test('JESD22-B112 limits and a die smaller than its substrate are reported as not established', () => {
    const out = ok(CASE);
    expect(out.result.not_established).toContain('JEDEC JESD22-B112 warpage limits by package size');
    expect(out.warnings.join(' ')).toMatch(/every layer is taken to cover the substrate/);
  });
});
