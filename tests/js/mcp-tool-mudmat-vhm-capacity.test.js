/**
 * mudmat_vhm_capacity: tests specific to this tool. Shared checks run in mcp-server.test.js.
 *
 * Expected values are independent of the tool: the hand checks of digitalmodel tests/geotechnical
 * test_mudmat_vhm_7319.py (uniform su, one- and two-way eccentricity) and test_mudmat_skirt_sliding_7319.py
 * (skirt side resistance), and the groundhog 0.15.0 value of test_mudmat_groundhog_benchmark_7319.py
 * (6 m x 10 m surface base, su = 5 + 1.5 z kPa, H = 0: 2133.19 kN; a second implementation, not a validation).
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');

const CLAY5 = { width_b_m: 5, length_l_m: 5, embedment_depth_m: 0, submerged_unit_weight_kn_m3: 6, undrained_shear_strength_kpa: 20 };
const LINEAR = { width_b_m: 6, length_l_m: 10, embedment_depth_m: 0, undrained_shear_strength_kpa: 5, su_gradient_kpa_per_m: 1.5 };

describe('mudmat_vhm_capacity', () => {
  const tool = TOOLS.find(t => t.name === 'mudmat_vhm_capacity');
  const { call } = server();
  const run = args => call('mudmat_vhm_capacity', args);
  const ok = args => run(args).structuredContent;
  const rel = (actual, expected, tol) => expect(Math.abs(actual - expected)).toBeLessThanOrEqual(tol * Math.abs(expected));

  test('is listed', () => {
    expect(tool).toBeDefined();
  });

  test('uniform clay, central load: V_ult = A su Nc sc', () => {
    const { result } = ok({ ...CLAY5, vertical_load_kn: 1000 });
    rel(result.bearing_utilisation, 1000 / (25 * 20 * (2 + Math.PI) * 1.2), 1e-12);
    expect(result.sliding_utilisation).toBe(0);
    expect(result.governing_check).toBe('bearing');
  });

  test('two-way eccentricity: B\' = 4.0 m, L\' = 4.5 m', () => {
    const { result } = ok({ ...CLAY5, vertical_load_kn: 1000, moment_knm: 500, moment_other_axis_knm: 250 });
    rel(result.bearing_utilisation, 1000 / (18 * 20 * (2 + Math.PI) * (1 + (0.2 * 4) / 4.5)), 1e-12);
    rel(result.eccentricity_ratio_b, 0.1, 1e-12);
    rel(result.eccentricity_ratio_l, 0.05, 1e-12);
  });

  test('su rising with depth agrees with the groundhog spot value', () => {
    const { result } = ok({ ...LINEAR, vertical_load_kn: 1000 });
    expect(Math.abs(result.vertical_capacity_kn - 2133.19)).toBeLessThanOrEqual(0.01);
  });

  test('skirts add K_ru su A_h to sliding: 480 + 240 kN', () => {
    const base = { width_b_m: 4, length_l_m: 6, embedment_depth_m: 0.5, submerged_unit_weight_kn_m3: 6,
      undrained_shear_strength_kpa: 20, vertical_load_kn: 1500, horizontal_load_kn: 600 };
    rel(ok(base).result.sliding_utilisation, 600 / 480, 1e-9);
    const skirted = ok({ ...base, skirt_side_resistance: true }).result;
    rel(skirted.sliding_utilisation, 600 / 720, 1e-9);
    rel(skirted.skirt_resistance_kn, 240, 1e-12);
  });

  test('caller factors: gamma_b V / V_ult(V, gamma_s H, M) and gamma_s H / H_slide (digitalmodel #8096), with their source', () => {
    const factors = { bearing: 2, sliding: 1.5, source: 'caller example, not a code value' };
    const plain = ok({ ...LINEAR, vertical_load_kn: 800, horizontal_load_kn: 120 }).result;
    const { result } = ok({ ...LINEAR, vertical_load_kn: 800, horizontal_load_kn: 120, resistance_factors: factors });
    rel(plain.sliding_utilisation, 0.4, 1e-12);
    rel(result.sliding_utilisation_factored, 0.6, 1e-12);
    // The factored bearing is taken on the capacity under the factored H = 1.5 x 120 = 180 kN.
    const atFactoredH = ok({ ...LINEAR, vertical_load_kn: 800, horizontal_load_kn: 180 }).result;
    rel(result.bearing_utilisation_factored, 2 * atFactoredH.bearing_utilisation, 1e-12);
    expect(result.bearing_utilisation_factored).toBeGreaterThan(2 * plain.bearing_utilisation);
    expect(result.resistance_factor_source).toBe(factors.source);
    expect(['pass', 'fail']).toContain(result.factored_pass_fail);
    expect(plain.factored_pass_fail).toBeUndefined();
  });

  test('an eccentricity outside the base overturns: no utilisation, a fail with factors', () => {
    const args = { ...CLAY5, width_b_m: 4, length_l_m: 6, vertical_load_kn: 100, moment_other_axis_knm: 350 };
    const { result } = ok(args);
    expect(result.governing_check).toBe('overturning: L - 2e <= 0');
    expect(result.bearing_utilisation).toBeNull();
    const factored = ok({ ...args, resistance_factors: { bearing: 1.5, sliding: 1.5, source: 'x' } }).result;
    expect(factored.factored_pass_fail).toBe('fail');
  });

  // #555 after-merge read, CHANGES 1: every "= expression = number kN" hand check stated in the golden
  // fixture's review_basis must equal its own expression at the decimals it states.
  test('the hand checks stated in the golden fixture equal their own expressions', () => {
    const { review_basis: basis } = require('./fixtures/mcp-golden/mudmat_vhm_capacity.json');
    const checks = [...basis.matchAll(/=\s*([0-9.\s+\-x/()pi]+?)\s*=\s*(\d+\.\d+)\s*kN/g)];
    expect(checks.length).toBeGreaterThanOrEqual(2);
    for (const [, expression, stated] of checks) {
      const js = expression.replace(/\bx\b/g, '*').replace(/\bpi\b/g, String(Math.PI));
      expect(js).toMatch(/^[0-9.\s+\-*/()]+$/);
      const value = Function(`"use strict"; return (${js});`)();
      const decimals = stated.split('.')[1].length;
      expect(`${expression} = ${value.toFixed(decimals)}`).toBe(`${expression} = ${stated}`);
    }
  });

  // #555 after-merge read, CHANGES 2: the factor forms (sq = 1 + (B'/L') tan φ) are digitalmodel's;
  // they were not checked against Brinch Hansen (1970), so the reply must not attribute them as fact.
  test('the uniform-soil method attributes its factors to digitalmodel, not to Brinch Hansen as fact', () => {
    const { method } = ok({ ...CLAY5, vertical_load_kn: 1000 });
    expect(method.description).not.toMatch(/\(Brinch Hansen 1970\)/);
    expect(method.description).toMatch(/as implemented by digitalmodel mudmat_bearing_capacity, attributed there to Brinch Hansen 1970; not checked against the bulletin/);
  });

  test.each([
    ['both a clay strength and a friction angle', { ...LINEAR, friction_angle_deg: 30, vertical_load_kn: 100 }, /give exactly one of undrained_shear_strength_kpa/],
    ['a gradient outside the F fit range', { ...LINEAR, undrained_shear_strength_kpa: 1, su_gradient_kpa_per_m: 30, vertical_load_kn: 100 },
      /not established/],
    ['skirts on a surface base', { ...CLAY5, skirt_side_resistance: true, vertical_load_kn: 100 }, /skirt_side_resistance/],
    ['a factor below 1', { ...CLAY5, vertical_load_kn: 100, resistance_factors: { bearing: 0.9, sliding: 1, source: 'x' } }, /bearing/],
  ])('%s is refused', (_, args, message) => {
    const reply = run(args);
    expect(reply.isError).toBe(true);
    expect(reply.content[0].text).toMatch(message);
  });

  // Torsion (digitalmodel #8105): undrained base-interface H-T sliding, Dunne (2016) Sec. 3.1, Eqs. (1)-(5).
  test('pure torsion on a square base: T_max = su B^3 (sqrt 2 + ln(1 + sqrt 2)) / 6', () => {
    const r = ok({ ...CLAY5, vertical_load_kn: 800, torsion_knm: 100 }).result;
    const tMax = 20 * 125 * (Math.SQRT2 + Math.log(1 + Math.SQRT2)) / 6;
    expect(Math.abs(tMax - 956.49)).toBeLessThan(0.01);
    rel(r.torsion_sliding_utilisation, 100 / tMax, 1e-9);
  });

  test('Dunne (2016) corner load on L/B = 2: T = 0.48 B^2 L su along B, so H_c = 0.96 B^2 su', () => {
    // H = 100 kN at the corner, T/H = L/2 = 5 m; 0.48 is the paper's value to two decimals.
    const base = { ...CLAY5, length_l_m: 10, vertical_load_kn: 800 };
    const r = ok({ ...base, horizontal_load_kn: 100, torsion_knm: 500 }).result;
    rel(r.torsion_sliding_utilisation, 100 / (0.96 * 25 * 20), 0.011);
    const plain = ok({ ...base, horizontal_load_kn: 100, torsion_knm: 0 }).result;
    rel(plain.torsion_sliding_utilisation, plain.sliding_utilisation, 1e-12);
  });

  test('torsion above the sliding limit governs and fails the factored status; drained torsion is refused', () => {
    const r = ok({ ...CLAY5, vertical_load_kn: 800, horizontal_load_kn: 300, torsion_knm: 900,
      resistance_factors: { bearing: 1, sliding: 1, source: 'test factors' } }).result;
    rel(r.sliding_utilisation, 0.6, 1e-12);
    expect(r.torsion_sliding_utilisation).toBeGreaterThan(1);
    expect(r.governing_check).toBe('sliding with torsion');
    expect(r.factored_pass_fail).toBe('fail');
    expect(ok({ ...CLAY5, vertical_load_kn: 800 }).result.torsion_sliding_utilisation).toBeUndefined();
    const sand = { width_b_m: 5, length_l_m: 5, embedment_depth_m: 0, submerged_unit_weight_kn_m3: 9, friction_angle_deg: 30 };
    const refused = run({ ...sand, vertical_load_kn: 800, torsion_knm: 10 });
    expect(refused.isError).toBe(true);
    expect(refused.content[0].text).toMatch(/drained torsion is not established/);
  });
});
