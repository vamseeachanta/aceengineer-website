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

  test.each([[[10, 10]], [[15, 15]], [[3, 10, 3]], [[1, -2, 1]]])('balanced thermal moments for CTE %j give a flat stack', ctes => {
    const stack_layers = ctes.map(cte_ppm_per_k => ({ ...CASE.stack_layers[0], cte_ppm_per_k }));
    const r = ok({ ...tool.example, stack_layers }).result;
    expect(r.curvature_1_m).toBe(0);
    expect(r.radius_m).toBeNull();
    expect(r.convex_side).toBe('flat');
    expect(r.warpage.die.warpage_um).toBe(0);
    expect(r.warpage.substrate.warpage_um).toBe(0);
  });

  const symmetric = {
    ...CASE, die_dims_mm: [16, 4], substrate_dims_mm: [20, 20], die_layers: 1,
    stack_layers: [...CASE.stack_layers, CASE.stack_layers[0]],
  };

  test('the diagonal exits the flat stack at the short die edge before bending over 8 sqrt(2) mm', () => {
    const r = ok({ ...symmetric, warpage_limit_um: 100 }).result;
    expect(r.warpage.substrate.warpage_um).toBeCloseTo(sagittaUm(-4.2, 16 * Math.SQRT2), 7);
    expect(r.limit.status).toBe('exceeds limit');
  });

  test('an overhanging die is refused even without die_layers', () => {
    const out = call(tool.name, {
      ...CASE, die_dims_mm: [16, 16], substrate_dims_mm: [10, 10], stack_layers: [...CASE.stack_layers].reverse(),
    });
    expect(out.isError).toBe(true);
    expect(out.content[0].text).toMatch(/die_dims_mm.*fit/);
  });

  test('the caller supplies the acceptance limit and B112 only describes measurement', () => {
    const out = ok(symmetric);
    expect(out.result.limit.status).toBe('not established');
    expect(out.result.limit.gap).toMatch(/applicable.*warpage_limit_um/);
    expect(JSON.stringify([out.result, out.method.citations])).not.toMatch(/B112/);
    const report = require('../../scripts/mcp/report-tools/package_warpage_screen');
    expect(report.plot({}).still).not.toMatch(/B112/);
    // B112 is a measurement method with no maximum warpage: no text may say it holds acceptance limits.
    const entry = require('../../mcp-server/catalogue.json').tools.find(t => t.name === tool.name);
    for (const text of [tool.evidence.known_limits.join(' '), JSON.stringify(entry)]) {
      expect(text).not.toMatch(/B112 warpage limits|B112 limit/);
    }
    expect(tool.evidence.known_limits.join(' ')).toMatch(/acceptance limits are not held.*warpage_limit_um/);
  });

  test.each([200, -200])('a 50 mm span at the arc diameter is refused at %s K', reflow_delta_t_c => {
    // |kappa| = 1.5 x 14e-6 x 200 / 0.000105 = 40 1/m.
    const stack_layers = CASE.stack_layers.map(x => ({ ...x, thickness_mm: 0.0525 }));
    const args = { ...CASE, stack_layers, reflow_delta_t_c };
    expect(call(tool.name, args).content[0].text).toMatch(/Input refused.*arc diameter/);
    expect(call(tool.name, { ...args, substrate_dims_mm: [39.999, 30] }).isError).toBe(false);
    // A symmetric stack is flat under the die. The remaining 50 mm follows the lower pair.
    const stepped = { ...args, stack_layers: [...stack_layers, stack_layers[0]], die_layers: 1,
      die_dims_mm: [6, 8], substrate_dims_mm: [36, 48] };
    expect(call(tool.name, stepped).content[0].text).toMatch(/Input refused.*sine of the slope/);
  });

  test('a die smaller than its substrate is reported as needing die_layers', () => {
    const out = ok(CASE);
    expect(out.result.not_established.join(' ')).toMatch(/die smaller than substrate/);
    expect(out.warnings.join(' ')).toMatch(/assumes every layer covers the substrate.*die_layers.*beyond the die footprint/);
    expect(out.warnings.join(' ')).not.toMatch(/bends the substrate only/);
  });

  // The 40 x 30 diagonal crosses the centred square over 50 x 10/40 = 12.5 mm.
  // sin(phi) = 4.2 x 0.00625. Arc rise 82.0454 um plus 18.75 mm of tangent adds up to 574.4025 um.
  test('die_layers 1: the single-layer substrate runs straight beyond the die edge', () => {
    const out = ok({ ...CASE, die_layers: 1 });
    const r = out.result;
    expect(r.warpage.substrate.warpage_um).toBeCloseTo(574.402548, 6);
    expect(r.warpage.die.warpage_um).toBeCloseTo(105.02, 2);
    expect(r.die_footprint).toEqual({ die_layers: 1, curvature_outside_die_1_m: 0 });
    expect(r.not_established.join(' ')).not.toMatch(/die smaller/);
    expect(r.not_established.join(' ')).toMatch(/shear build-up zone at the die edge/);
    expect(out.warnings.join(' ')).not.toMatch(/every layer covers the substrate/);
    expect(ok(CASE).result.die_footprint).toBeNull();
  });

  // The substrate diagonals cross 12 sqrt(2) and 10 sqrt(2) mm of die. The die bow uses its own diagonal.
  test.each([
    [[15, 12], 45, [[16, 25, 0.6], [22, 10, 0.3], [2.6, 130, 0.75], [17, 120, 0.5]], -220, 2, 620, 629.302650, 42.566987],
    [[20, 10], 60, [[12, 25, 0.4], [17, 20, 0.4], [3, 130, 0.7]], -200, 1, 500, 766.005, 111.305802],
  ])('a rectangular die %j on a %s mm square exceeds the caller limit', (die, side, layers, dt, n, limit, bow, dieBow) => {
    const stack_layers = layers.map(([cte_ppm_per_k, modulus_gpa, thickness_mm]) => ({ cte_ppm_per_k, modulus_gpa, thickness_mm }));
    const r = ok({ die_dims_mm: die, substrate_dims_mm: [side, side], stack_layers, reflow_delta_t_c: dt,
      die_layers: n, warpage_limit_um: limit }).result;
    expect(r.warpage.substrate.warpage_um).toBeCloseTo(bow, 3);
    expect(r.warpage.die.warpage_um).toBeCloseTo(dieBow, 5);
    expect(r.limit.status).toBe('exceeds limit');
  });

  test('die_layers with a die as wide as the substrate gives the full arc', () => {
    const full = { ...CASE, die_dims_mm: [30, 40] };
    expect(ok({ ...full, die_layers: 1 }).result.warpage.substrate.warpage_um)
      .toBeCloseTo(ok(full).result.warpage.substrate.warpage_um, 9);
  });

  // Two lower layers keep their own curvature beyond the die: midpoint rule on dy/dx = tan(phi), as in digitalmodel
  // test_two_layer_substrate_matches_a_numerical_integration.
  test.each([[[17, 12, 3]], [[12, 17, 3]], [[3, 17, 16]]])('die_layers 1 over a two-layer substrate, CTE %j, matches a numerical integration', cte => {
    const e = [25, 20, 130]; const t = [0.4, 0.4, 0.7];
    const layers = cte.map((c, i) => ({ cte_ppm_per_k: c, modulus_gpa: e[i], thickness_mm: t[i] }));
    const args = { die_dims_mm: [20, 20], substrate_dims_mm: [60, 60], stack_layers: layers, reflow_delta_t_c: -200 };
    const r = ok({ ...args, die_layers: 1 }).result;
    const kIn = ok(args).result.curvature_1_m;
    const kOut = ok({ ...args, stack_layers: layers.slice(0, 2) }).result.curvature_1_m;
    expect(r.die_footprint.curvature_outside_die_1_m).toBe(kOut);
    const n = 40000; const half = 0.03 * Math.SQRT2; const edge = 0.01 * Math.SQRT2;
    let y = 0; let lo = 0; let hi = 0;
    for (let i = 0; i < n; i += 1) {
      const x = (i + 0.5) * half / n;
      const s = kIn * Math.min(x, edge) + kOut * Math.max(x - edge, 0);
      y += s / Math.sqrt(1 - s * s) * half / n;
      lo = Math.min(lo, y); hi = Math.max(hi, y);
    }
    expect(Math.abs(r.warpage.substrate.warpage_um / ((hi - lo) * 1e6) - 1)).toBeLessThan(1e-6);
  });

  test('a wide substrate is not refused for the arc it does not follow when die_layers is given', () => {
    const wide = { ...CASE, substrate_dims_mm: [350, 350] };
    expect(call('package_warpage_screen', wide).isError).toBe(true);
    expect(ok({ ...wide, die_layers: 1 }).result.warpage.substrate.warpage_um).toBeGreaterThan(0);
  });

  // Follow-up to #665, point 1. Two equal 0.0939 mm layers, CTE 3 and 13 ppm/K, cooled 200 K: 1/rho = 1.5 x 10e-6 x 200
  // / 0.1878e-3 = 15.97444 1/m, R = 62.6 mm. Over the 10 mm diagonal of a 6 x 8 mm die (= substrate) the sagitta is
  // 62.6 - sqrt(62.6^2 - 5^2) = 62.6 - sqrt(3893.76) = 62.6 - 62.4 = 0.2 mm = 200 um exactly, so a 200 um limit holds.
  const EXACT = {
    die_dims_mm: [6, 8], substrate_dims_mm: [6, 8], reflow_delta_t_c: -200, warpage_limit_um: 200,
    stack_layers: [
      { cte_ppm_per_k: 3, modulus_gpa: 100, thickness_mm: 0.0939 },
      { cte_ppm_per_k: 13, modulus_gpa: 100, thickness_mm: 0.0939 },
    ],
  };
  test.each([[undefined], [1]])('a substrate warpage of exactly the 200 um limit is within it (die_layers %s)', n => {
    const r = ok(n === undefined ? EXACT : { ...EXACT, die_layers: n }).result;
    expect(r.radius_m).toBeCloseTo(0.0626, 12);
    expect(Math.abs(r.limit.governing_warpage_um / 200 - 1)).toBeLessThan(1e-9);
    expect(r.limit.status).toBe('within limit');
  });

  test('a substrate warpage beyond the limit by more than rounding still exceeds it', () => {
    expect(ok({ ...EXACT, die_layers: 1, warpage_limit_um: 199.9999 }).result.limit.status).toBe('exceeds limit');
  });

  // Follow-up to #665, note: a die equal to its substrate up to binary rounding fits (0.1 + 0.2 = 0.30000000000000004).
  test('a die as wide as its substrate up to rounding fits', () => {
    const r = call('package_warpage_screen', { ...CASE, die_dims_mm: [0.1 + 0.2, 0.4], substrate_dims_mm: [0.3, 0.4], die_layers: 1 });
    expect(r.isError).toBe(false);
  });

  // Follow-up to #665, point 2. 350 x 350 mm substrate under the 10 x 10 mm die, heated 200 K, die_layers 1:
  // kappa 4.2 1/m exceeds 2 / 494.975 mm = 4.040610 1/m, yet sin phi = 4.2 x 7.0711e-3 = 0.029698 < 1 at the die edge
  // and stays there beyond it (one layer, kappa_out 0). Arc 105.023 um + 0.029711 x 240.416 mm = 7143.151 um,
  // 7248.174 um in all. The stated range must be the stepped condition, not 2 / span.
  test('the validity range states the stepped slope condition with die_layers and 2 / span only without', () => {
    const wide = { ...CASE, reflow_delta_t_c: 200, substrate_dims_mm: [350, 350] };
    const out = ok({ ...wide, die_layers: 1 });
    expect(out.result.curvature_1_m).toBeGreaterThan(2 / (Math.hypot(350, 350) * 1e-3));
    expect(out.result.warpage.substrate.warpage_um).toBeCloseTo(7248.174, 3);
    const range = out.validity_range.join(' ');
    expect(range).toMatch(/sine of the slope/);
    expect(range).not.toMatch(/curvature below 2 \/ (span|substrate)/i);
    expect(ok(CASE).validity_range.join(' ')).toMatch(/Curvature below 2 \/ substrate diagonal/);
  });

  // Follow-up to #665, point 3: with die_layers the substrate value is not an arc sagitta (574.403 um, not 1316.138 um).
  test('the references and the report label name the stepped method, not the arc sagitta, with die_layers', () => {
    const stepped = ok({ ...CASE, die_layers: 1 });
    expect(stepped.result.warpage.substrate.warpage_um).toBeCloseTo(574.403, 3);
    expect(stepped.method.references.join(' ')).toMatch(/peak-to-valley deflection of the stepped curvature/);
    expect(stepped.method.references).not.toContain('warpage as the circular-arc sagitta over the diagonal');
    expect(ok(CASE).method.references).toContain('warpage as the circular-arc sagitta over the diagonal');
    const report = require('../../scripts/mcp/report-tools/package_warpage_screen');
    expect(report.labels.warpage_um[0]).toBe('Warpage');
  });

  // Accepted input domain (the shared schema validator, mcp-server/validate.js): every number finite and JSON-typed
  // (no booleans, null, NaN, Infinity, text such as dates or "0.5"), die_layers a whole number 1 to layers - 1, every
  // layer property present.
  test.each([
    ['NaN thickness (JSON null)', a => { a.stack_layers[0].thickness_mm = NaN; }, /stack_layers\.0\.thickness_mm: must not be null/],
    ['Infinity limit (JSON null)', a => { a.warpage_limit_um = Infinity; }, /warpage_limit_um: must not be null/],
    ['a boolean modulus', a => { a.stack_layers[1].modulus_gpa = true; }, /stack_layers\.1\.modulus_gpa: must be a number/],
    ['a boolean die_layers', a => { a.die_layers = true; }, /die_layers: must be a whole number/],
    ['die_layers as text', a => { a.die_layers = 'about 1'; }, /die_layers: must be a whole number/],
    ['a date as dT', a => { a.reflow_delta_t_c = '2026-12-26'; }, /reflow_delta_t_c: must be a number/],
    ['a time as a die dimension', a => { a.die_dims_mm = ['10:00', 10]; }, /die_dims_mm\.0: must be a number/],
    ['a missing CTE column', a => { a.stack_layers.forEach(x => { delete x.cte_ppm_per_k; }); }, /stack_layers\.0\.cte_ppm_per_k: field required/],
    ['a null limit', a => { a.warpage_limit_um = null; }, /warpage_limit_um: must not be null/],
  ])('%s is refused', (label, change, message) => {
    const args = JSON.parse(JSON.stringify({ ...CASE, die_layers: 1, warpage_limit_um: 100 }));
    change(args);
    const res = call('package_warpage_screen', args);
    expect(res.isError).toBe(true);
    expect(res.content[0].text).toMatch(message);
  });

  test.each([[[10, 10], 0], [[10, 10], 2], [[10, 10], 1.5], [[35, 35], 1]])('die %j with die_layers %s is refused', (die, n) => {
    const res = call('package_warpage_screen', { ...CASE, die_dims_mm: die, die_layers: n });
    expect(res.isError).toBe(true);
  });
});
