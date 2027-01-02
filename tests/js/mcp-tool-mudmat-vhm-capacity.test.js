/**
 * mudmat_vhm_capacity: tests specific to this tool. Shared checks run in mcp-server.test.js.
 *
 * Expected values are independent of the tool: the hand checks of digitalmodel tests/geotechnical
 * test_mudmat_vhm_7319.py (uniform su, one- and two-way eccentricity) and test_mudmat_skirt_sliding_7319.py
 * (skirt side resistance), and the groundhog 0.15.0 value of test_mudmat_groundhog_benchmark_7319.py
 * (6 m x 10 m surface base, su = 5 + 1.5 z kPa, H = 0: 2133.19 kN; a second implementation, not a validation).
 */
const { readFileSync } = require('node:fs');
const { server, TOOLS, ROOT } = require('./mcp-tools/_helpers');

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

  test('at the gradient sliding limit of 84 kN, i_c = 0.5 and s_c = 0', () => {
    const args = { ...LINEAR, width_b_m: 2.8, length_l_m: 6, su_gradient_kpa_per_m: 1, vertical_load_kn: 200,
      horizontal_load_kn: 84, resistance_factors: { bearing: 1, sliding: 1, source: 'example' } };
    const { result } = ok(args);
    expect(result.vertical_capacity_kn).toBeCloseTo(245.271, 3);
    expect(result.sliding_utilisation).toBeCloseTo(1, 12);
    expect(result.factored_pass_fail).toBe('pass');
    expect(ok({ ...args, horizontal_load_kn: 84.001 }).result.vertical_capacity_kn).toBe(0);
  });

  test('the shape fit includes κ B′ / su_base = 1.5 × 4.2 / 0.63 = 10', () => {
    const args = { ...LINEAR, width_b_m: 4.2, length_l_m: 6, undrained_shear_strength_kpa: 0.63, vertical_load_kn: 70 };
    expect(ok(args).result.vertical_capacity_kn).toBeCloseTo(178.495, 3);
    expect(run({ ...args, width_b_m: 4.201 }).content[0].text).toMatch(/fit range .*s_c/);
  });

  test('uniform clay identifies the multiplicative correction used at D/B = 0.5', () => {
    const { result, method } = ok({ ...CLAY5, width_b_m: 4, length_l_m: 4, embedment_depth_m: 2,
      submerged_unit_weight_kn_m3: 8, vertical_load_kn: 1720 });
    rel(result.vertical_capacity_kn, 16 * (20 * (2 + Math.PI) * 1.2 * 1.2 + 16), 1e-12);
    expect(method.description).toMatch(/multiplicative.*sc dc ic.*additive/i);
    expect(tool.catalog.page.summary).toMatch(/multiplicative/i);
  });

  test.each(['guide', 'method', 'reference'])('the %s cites Brinch Hansen’s additive correction for undrained clay', part => {
    const { method } = ok({ ...CLAY5, vertical_load_kn: 1000 });
    const text = {
      guide: readFileSync(`${ROOT}/docs/mcp/tools/mudmat_vhm_capacity.md`, 'utf8'),
      method: method.description,
      reference: method.references.find(ref => ref.includes('Brinch Hansen')),
    }[part];
    expect(text).toContain('DGI Bulletin 28, p. 6, Eq. (7)');
    expect(text).toMatch(/additive corrections for undrained clay/i);
    if (part !== 'method') expect(text).toContain('https://en.geo.dk/media/1431/geodgibulletinno28.pdf#page=6');
  });

  test('the shorter reduced side controls the gradient ratio after a moment reduces L to 3 m', () => {
    const { method, result } = ok({ ...LINEAR, width_b_m: 4, length_l_m: 5, undrained_shear_strength_kpa: 1,
      su_gradient_kpa_per_m: 3, vertical_load_kn: 100, moment_other_axis_knm: 100 });
    expect(result.vertical_capacity_kn).toBeCloseTo(129.047, 3);
    expect(method.description).toContain("B' = min(");
    expect(method.description).toContain("L' = max(");
  });

  test('skirts taking all 100 kN leave zero base load for inclination and gradient sliding', () => {
    const { method, validity_range, result } = ok({ width_b_m: 4, length_l_m: 5, embedment_depth_m: 0.5,
      undrained_shear_strength_kpa: 19, su_gradient_kpa_per_m: 2, vertical_load_kn: 1200, horizontal_load_kn: 100,
      skirt_side_resistance: true });
    expect(result.skirt_resistance_kn).toBe(195);
    expect(result.vertical_capacity_kn).toBeCloseTo(2501.60, 2);
    expect(method.description).toContain('Hbase = max(H - ΔH, 0)');
    expect(method.description).toContain("Hbase / (A' su_base)");
    expect(validity_range.join(' ')).toContain("Hbase within A' su_base");
  });

  test('1050 kPa triggers a unit check even though the sand capacity is 1432 kPa', () => {
    const { warnings, result } = ok({ width_b_m: 6, length_l_m: 6, embedment_depth_m: 0, friction_angle_deg: 40,
      submerged_unit_weight_kn_m3: 10, vertical_load_kn: 37800 });
    expect(result.vertical_capacity_kn / 36).toBeCloseTo(1431.73, 2);
    expect(warnings.join(' ')).toMatch(/1050 kPa.*ordinary range.*1000 kPa/);
    expect(warnings.join(' ')).not.toContain('above what seabed soils carry');
  });

  test('skirts add K_ru su A_h to sliding: 480 + 240 kN', () => {
    const base = { width_b_m: 4, length_l_m: 6, embedment_depth_m: 0.5, submerged_unit_weight_kn_m3: 6,
      undrained_shear_strength_kpa: 20, vertical_load_kn: 1500, horizontal_load_kn: 600 };
    rel(ok(base).result.sliding_utilisation, 600 / 480, 1e-9);
    const skirted = ok({ ...base, skirt_side_resistance: true }).result;
    rel(skirted.sliding_utilisation, 600 / 720, 1e-9);
    rel(skirted.skirt_resistance_kn, 240, 1e-12);
  });

  test('at gradient ratio 10, bearing fails at 15 kN even though sliding passes', () => {
    const { result, method } = ok({ ...LINEAR, width_b_m: 4.2, length_l_m: 6, undrained_shear_strength_kpa: 0.63,
      vertical_load_kn: 70, horizontal_load_kn: 10, resistance_factors: { bearing: 2, sliding: 1.5, source: 'example' } });
    // A' su = 15.876 kN. At zero embedment Kc = 0.5 + (0.5 + s_cv B'/L') sqrt(1 - Hbase / 15.876).
    expect(result.vertical_capacity_kn).toBeCloseTo(146.1785692882, 9);
    expect(result.bearing_utilisation_factored).toBeCloseTo(140 / 115.3598451084, 10);
    expect(result.sliding_utilisation_factored).toBeCloseTo(15 / 15.876, 12);
    expect(result.factored_pass_fail).toBe('fail');
    expect(method.description).toContain('γ_b V / V_ult(V, γ_s H, M)');
  });

  test('on uniform clay the factored horizontal load reduces the inclination factor to 0.75', () => {
    const { result } = ok({ ...CLAY5, width_b_m: 4, vertical_load_kn: 950, horizontal_load_kn: 200,
      resistance_factors: { bearing: 2, sliding: 1.5, source: 'example' } });
    // 300 / (4 × 5 × 20) = 0.75, so ic = (1 + sqrt(1 - 0.75)) / 2.
    rel(result.bearing_utilisation_factored, 1900 / (400 * (2 + Math.PI) * 1.16 * 0.75), 1e-12);
    expect(result.sliding_utilisation_factored).toBe(0.75);
    expect(result.factored_pass_fail).toBe('fail');
  });

  test('only the factored load exceeds sliding resistance, so only factored bearing is null', () => {
    const { result } = ok({ ...LINEAR, vertical_load_kn: 300, horizontal_load_kn: 201,
      resistance_factors: { bearing: 1, sliding: 1.5, source: 'example' } });
    expect(result.vertical_capacity_kn).toBeGreaterThan(0);
    expect(result.bearing_utilisation_factored).toBeNull();
    expect(result.sliding_utilisation_factored).toBeCloseTo(301.5 / 300, 12);
    expect(result.factored_pass_fail).toBe('fail');
  });

  test('caller factors use the capacity at 180 kN and give a status with their source', () => {
    const factors = { bearing: 2, sliding: 1.5, source: 'caller example, not a code value' };
    const plain = ok({ ...LINEAR, vertical_load_kn: 800, horizontal_load_kn: 120 }).result;
    const { result } = ok({ ...LINEAR, vertical_load_kn: 800, horizontal_load_kn: 120, resistance_factors: factors });
    rel(plain.sliding_utilisation, 0.4, 1e-12);
    rel(result.sliding_utilisation_factored, 0.6, 1e-12);
    rel(result.bearing_utilisation_factored, 1600 / 1738.864014161593, 1e-12);
    expect(result.vertical_capacity_kn).toBe(plain.vertical_capacity_kn);
    expect(result.resistance_factor_source).toBe(factors.source);
    expect(result.factored_pass_fail).toBe('pass');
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

  // #555 after-merge read, CHANGES 2: the factor forms are digitalmodel's; the reply must not attribute them as fact.
  // #621 after-merge read, CHANGES 2: digitalmodel #8217 attributes the tangent sq to Vesic (1973). Drained B = 2 m, L = 3 m,
  // D = 2.4 m, φ = 32°, γ' = 8 kN/m3: sq = 1 + (2/3) tan φ = 1.416580 gives 5428.945 kN, the digitalmodel value
  // (Brinch Hansen's sin form, 1.353280, would give less).
  test('the uniform-soil method attributes the tangent sq to Vesic and the rest to digitalmodel, not to Brinch Hansen as fact', () => {
    const { method } = ok({ ...CLAY5, vertical_load_kn: 1000 });
    expect(method.description).not.toMatch(/\(Brinch Hansen 1970\)/);
    expect(method.description).not.toMatch(/as implemented by digitalmodel mudmat_bearing_capacity, attributed there to Brinch Hansen 1970/);
    expect(method.description).toMatch(/sq = 1 \+ \(B'\/L'\) tan φ and sγ = 1 - 0\.4 B'\/L' are Vesic's 1973 forms, Brinch Hansen 1970 writes sq = 1 \+ \(B'\/L'\) sin φ/);
    expect(method.description).toMatch(/digitalmodel marks the source of sc as assumed/);
    expect(method.description).toMatch(/Nc, Nq and Nγ are attributed there to Brinch Hansen 1970, not checked against the bulletin/);
    const drained = ok({ width_b_m: 2, length_l_m: 3, embedment_depth_m: 2.4, submerged_unit_weight_kn_m3: 8,
      friction_angle_deg: 32, vertical_load_kn: 1000 });
    rel(1000 / drained.result.bearing_utilisation, 5428.945152586545, 1e-9);
  });

  test.each([
    ['both a clay strength and a friction angle', { ...LINEAR, friction_angle_deg: 30, vertical_load_kn: 100 }, /give exactly one of undrained_shear_strength_kpa/],
    ['a gradient outside the s_c fit range', { ...LINEAR, undrained_shear_strength_kpa: 1, su_gradient_kpa_per_m: 30, vertical_load_kn: 100 },
      /not established/],
    ['skirts on a surface base', { ...CLAY5, skirt_side_resistance: true, vertical_load_kn: 100 }, /skirt_side_resistance/],
    ['a factor below 1', { ...CLAY5, vertical_load_kn: 100, resistance_factors: { bearing: 0.9, sliding: 1, source: 'x' } }, /bearing/],
  ])('%s is refused', (_, args, message) => {
    const reply = run(args);
    expect(reply.isError).toBe(true);
    expect(reply.content[0].text).toMatch(message);
  });
});

// #621 after-merge read: the accepted input domain. Every number field (resistance_factors.bearing and .sliding too) takes a
// finite JSON number inside its schema range, skirt_side_resistance true or false, resistance_factors.source a text, and
// nothing else. JSON carries no NaN, NumPy, masked, timedelta, datetime or complex value, so each arrives as null, a
// boolean or a text; the server's schema check (mcp-server/validate.js) refuses all of them, naming the field.
const WRONG_TYPES = [true, false, null, '', 'about 12', '2026-12-26', '12:00:00', 'P1D', '1+2j', '1e3 kN', 'NaN', [], [12], {}];
describe('mudmat_vhm_capacity refuses every value outside its input domain', () => {
  const tool = TOOLS.find(t => t.name === 'mudmat_vhm_capacity');
  const factors = { bearing: 2, sliding: 1.5, source: 'caller' };
  const bad = (schema, value) => (schema.type === 'boolean' ? typeof value !== 'boolean'
    : schema.type === 'string' ? typeof value !== 'string' : true);
  const top = Object.entries(tool.inputSchema.properties).filter(([field]) => field !== 'resistance_factors')
    .flatMap(([field, schema]) => WRONG_TYPES.filter(v => bad(schema, v)).map(value => [field, value, { ...tool.example, [field]: value }]));
  const nested = Object.entries(tool.inputSchema.properties.resistance_factors.properties)
    .flatMap(([field, schema]) => WRONG_TYPES.filter(v => bad(schema, v))
      .map(value => [`resistance_factors.${field}`, value, { ...tool.example, resistance_factors: { ...factors, [field]: value } }]));
  const whole = WRONG_TYPES.filter(v => !(v && typeof v === 'object' && !Array.isArray(v)))
    .map(value => ['resistance_factors', value, { ...tool.example, resistance_factors: value }]);
  test.each([...top, ...nested, ...whole])('%s = %j', (field, value, args) => {
    const reply = server().call(tool.name, args);
    expect(reply.isError).toBe(true);
    expect(reply.content[0].text).toContain(field.split('.').pop());
  });
  test('direct calls validate numeric fields before defaults and factor arithmetic', () => {
    for (const value of [...WRONG_TYPES, NaN, Infinity, new Date(0)]) {
      for (const [field, schema] of Object.entries(tool.inputSchema.properties)) {
        if (schema.type === 'number') expect(() => tool.compute({ ...tool.example, [field]: value })).toThrow(field);
      }
      for (const field of ['bearing', 'sliding']) {
        expect(() => tool.compute({ ...tool.example, resistance_factors: { ...factors, [field]: value } })).toThrow(field);
      }
    }
    expect(() => tool.compute({ ...tool.example, resistance_factors: { ...factors, source: null } })).toThrow('source');
    expect(() => tool.compute({ ...tool.example, skirt_side_resistance: 1 })).toThrow('skirt_side_resistance');
  });

  test('a NaN or a missing required field is refused', () => {
    expect(server().call(tool.name, { ...tool.example, vertical_load_kn: NaN }).isError).toBe(true);
    for (const field of tool.inputSchema.required) {
      const { [field]: _gone, ...rest } = tool.example;
      expect([field, server().call(tool.name, rest).isError]).toEqual([field, true]);
    }
  });
});
