/**
 * pile_axial_load_displacement: tests specific to this tool. Shared checks run in mcp-server.test.js.
 *
 * Expected values are independent of the tool: digitalmodel at a815437f, tests/geotechnical/test_pile_load_displacement_7316.py
 * pins the worked example (D 1.5 m, L 20 m in dense sand, EA 1.0e7 kN, working load 9241.7 kN: tip 4895.47 kN,
 * shaft 4346.236 kN fully mobilised, head settlement 0.024944 m). The 1 m slices and their tmax are those of
 * digitalmodel pile_load_transfer.case_load_transfer for that case (0.46 sigma'v with gamma' 10 kN/m3, i.e. 4.6 kPa/m x
 * mid-depth of each slice, with the last slice taken at the tip sigma'v of 20 m: 92.0 kPa, not a cap);
 * q A = 8000 kPa x pi 0.75^2 = 14137.167 kN.
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');
const { RefusedInput } = require('../../mcp-server/tools/common');

const TMAX = [2.3000000000000003, 6.9, 11.5, 16.1, 20.7, 25.3, 29.900000000000002, 34.5, 39.1, 43.7, 48.300000000000004,
  52.900000000000006, 57.5, 62.1, 66.7, 71.3, 75.9, 80.5, 85.10000000000001, 92.0];
const PINNED = {
  ea_kn: 1.0e7,
  diameter_m: 1.5,
  tip_area_m2: Math.PI * 0.75 ** 2,
  end_bearing_kpa: 8000,
  layers: TMAX.map(t => ({ thickness_m: 1, soil_type: 'sand', tmax_kpa: t })),
  head_load_kn: 0.5 * 18483.403297762867,
};

describe('pile_axial_load_displacement', () => {
  const tool = TOOLS.find(t => t.name === 'pile_axial_load_displacement');
  const { call } = server();
  const run = args => call('pile_axial_load_displacement', args);
  const ok = args => run(args).structuredContent;
  const rel = (actual, expected, tol) => expect(Math.abs(actual - expected)).toBeLessThanOrEqual(tol * Math.abs(expected));

  test('tools/list keeps the entry under 1,300 characters and states the units', () => {
    const reply = server().post({ jsonrpc: '2.0', id: 1, method: 'tools/list' });
    const listed = reply.json.result.tools.find(t => t.name === 'pile_axial_load_displacement');
    expect(JSON.stringify(listed).length + 1).toBeLessThan(1300);
    expect(listed.description).toMatch(/assumed 2GEO §8[.]4/i);
    expect(listed.inputSchema.properties.ea_kn.title).toContain('[kN]');
  });

  test('the digitalmodel worked example in dense sand is reproduced', () => {
    const { at_head_load: at } = ok(PINNED).result;
    expect(at.status).toBe('established');
    rel(at.head_load_kn, 9241.7016, 1e-6);
    rel(at.tip_kn, 4895.47, 1e-5);
    rel(at.shaft_kn, 4346.2363566088, 1e-9);
    rel(at.head_displacement_m, 0.024944, 1e-4);
  });

  test('every point is in equilibrium and the curve ends at the static capacity of a stiff pile', () => {
    const { points, peak_head_load_kn: peak } = ok({ ...PINNED, ea_kn: 1e9 }).result;
    expect(points).toHaveLength(40);
    for (const p of points) rel(p.head_load_kn, p.shaft_kn + p.tip_kn, 1e-12);
    // At 0.1 D the tip carries q A and the sand shaft is fully mobilised: 14137.167 + 4346.236 kN.
    rel(peak, 14137.166941154068 + 4346.2363566088, 1e-9);
  });

  test('sand is identified as the legacy linear spring through 2.54 mm', () => {
    const { method, result } = ok({
      ea_kn: 1.5e6, diameter_m: 0.254, tip_area_m2: 0.05, end_bearing_kpa: 6000,
      layers: [{ thickness_m: 10, soil_type: 'sand', tmax_kpa: 60 }], head_load_kn: 80,
    });
    for (const text of [tool.description, tool.catalog.page.basis, method.description, method.references.join(' ')]) {
      expect(text).toMatch(/legacy linear sand/i);
    }
    expect(method.description).toMatch(/2.54 mm/);
    expect(result.at_head_load.head_displacement_m * 1000).toBeCloseTo(0.482375, 6);
  });

  const softening = {
    ea_kn: 8e6, diameter_m: 1, tip_area_m2: 0.785, end_bearing_kpa: 2000,
    layers: [{ thickness_m: 20, soil_type: 'clay', tmax_kpa: 50, residual_ratio: 0.7 }],
    head_load_kn: 3630,
  };

  test('the first clay peak lies between samples even when the final load is higher', () => {
    const { result, warnings } = ok(softening);
    const at = result.at_head_load;
    // On the first crossing the tip carries 638.034 kN and the shaft carries 2991.966 kN.
    expect(at.tip_kn).toBeCloseTo(638.034, 3);
    expect(at.shaft_kn).toBeCloseTo(2991.966, 3);
    expect(at.head_displacement_m * 1000).toBeCloseTo(14.2665, 4);
    expect(warnings.join(' ')).toMatch(/soften/);
  });

  test.each([
    [10449, 7.772358, 20.237572],
    [10450, 9.057472, 21.948642],
  ])('two clay peaks in one bracket: first crossing of %s kN', (load, tipMm, headMm) => {
    // Solve each linear midpoint equation directly, then bracket the roots at
    // 7.77–7.99 mm and 8.38–9.081197 mm. Only the second peak reaches 10450 kN.
    const { at_head_load: at } = ok({
      ea_kn: 18e6, diameter_m: 1, tip_area_m2: 0.785, end_bearing_kpa: 1200,
      layers: [
        { thickness_m: 20, soil_type: 'clay', tmax_kpa: 120, residual_ratio: 0.8 },
        { thickness_m: 18, soil_type: 'clay', tmax_kpa: 10, residual_ratio: 0.8 },
        { thickness_m: 10, soil_type: 'clay', tmax_kpa: 100, residual_ratio: 0.9 },
      ],
      head_load_kn: load,
    }).result;
    expect(at.status).toBe('established');
    expect(at.head_load_kn).toBeCloseTo(load, 6);
    expect(at.tip_displacement_m * 1000).toBeCloseTo(tipMm, 6);
    expect(at.head_displacement_m * 1000).toBeCloseTo(headMm, 6);
  });

  test('the mixed example softens at a tip spring knot between rising samples', () => {
    // Linear midpoint solution: 5363.903 kN at 15.6 mm tip, then 5359.508 at 17.101232 mm.
    const { result, warnings } = ok({ ...tool.example, head_load_kn: 5362 });
    expect(result.at_head_load.head_displacement_m * 1000).toBeCloseTo(22.207076, 6);
    expect(warnings.join(' ')).toMatch(/soften/);
  });

  test('a load above every grid point can still be below the refined clay peak', () => {
    const { result } = ok({ ...softening, end_bearing_kpa: 1600, head_load_kn: 3500 });
    // Direct piecewise-linear solution of each midpoint equation at 0.001 mm tip increments.
    expect(Math.max(...result.points.map(p => p.head_load_kn))).toBeLessThan(3500);
    expect(result.peak_head_load_kn).toBeCloseTo(3518.53, 2);
    rel(result.at_head_load.head_load_kn, 3500, 1e-9);
    expect(result.at_head_load.status).toBe('established');
    expect(result.at_head_load.head_displacement_m * 1000).toBeCloseTo(13.607, 3);
  });

  test('a free length adds P L / EA to the head', () => {
    const base = ok(PINNED).result.at_head_load;
    const raised = ok({ ...PINNED, free_length_m: 50 }).result.at_head_load;
    rel(raised.mudline_displacement_m, base.head_displacement_m, 1e-9);
    rel(raised.head_displacement_m - base.head_displacement_m, PINNED.head_load_kn * 50 / 1e7, 1e-6);
  });

  test('a load above the peak is not established', () => {
    const envelope = ok({ ...PINNED, head_load_kn: 40000 });
    expect(envelope.result.at_head_load.status).toBe('not established');
    expect(envelope.result.at_head_load.head_displacement_m).toBeNull();
    expect(envelope.result.at_head_load).not.toHaveProperty('unresolved');
    expect(envelope.warnings.join(' ')).toMatch(/above the peak.*not established/);
  });

  test('clay softens after the peak and says so', () => {
    const clay = { ...PINNED, layers: [{ thickness_m: 20, soil_type: 'clay', tmax_kpa: 50, residual_ratio: 0.7 }], head_load_kn: undefined };
    delete clay.head_load_kn;
    const envelope = ok({ ...clay, ea_kn: 1e9, end_bearing_kpa: 100 });
    const { points, peak_head_load_kn: peak } = envelope.result;
    expect(points[points.length - 1].head_load_kn).toBeLessThan(peak);
    expect(envelope.warnings.join(' ')).toMatch(/residual ratio/);
  });

  test.each([
    ['clay without a residual ratio', { layers: [{ thickness_m: 10, soil_type: 'clay', tmax_kpa: 20 }] }, /residual_ratio: clay needs/],
    ['a residual ratio on sand', { layers: [{ thickness_m: 10, soil_type: 'sand', tmax_kpa: 20, residual_ratio: 0.8 }] }, /clay only/],
    ['a pile longer than 150 m', { layers: Array.from({ length: 2 }, () => ({ thickness_m: 80, soil_type: 'sand', tmax_kpa: 20 })) }, /at most 150 m/],
  ])('%s is refused', (_, change, message) => {
    const reply = run({ ...PINNED, ...change });
    expect(reply.isError).toBe(true);
    expect(reply.content[0].text).toMatch(message);
  });

  // A compressible pile (review of #549, point 1): lambda = sqrt(k pi D / EA) with k = 100 / 0.00254 kPa/m,
  // D 1 m and EA 1e5 kN is sqrt(39370.08 x 3.14159 / 1e5) = 1.11214 /m, so lambda x 0.5 m = 0.556.
  const SOFT = {
    ea_kn: 1e5, diameter_m: 1, tip_area_m2: 0.785, end_bearing_kpa: 5000,
    layers: [{ thickness_m: 40, soil_type: 'sand', tmax_kpa: 100 }],
  };

  test('a head load carried with the tip almost at rest is established at the closed form', () => {
    // The first traced point carries about 12,219 kN. For 3,769.9 kN (12 m x pi x 1 m x 100 kPa),
    // u_y / cosh(lambda Le) = 5.6e-17 m is an upper bound on tip movement ignoring end bearing.
    // With tip stiffness K = 0.25 q A / (0.002 D), divide by 1 + K tanh(lambda Le) / (EA lambda)
    // to get about 1.03e-17 m. An absolute bisection floor of 1e-15 m cannot resolve it.
    // Closed form (elastic below, plastic above): lambda = 1.11214 /m; the plastic zone Lp solves
    // p tmax Lp + EA lambda u_y tanh(lambda (L - Lp)) = P, giving Lp = 11.1008 m and N_y = 282.483 kN;
    // w = u_y + (N_y Lp + 0.5 p tmax Lp^2) / EA = 0.00254 + (3135.78 + 19356.55) / 1e5 = 0.227463 m.
    const envelope = ok({ ...SOFT, head_load_kn: 3769.9 });
    const at = envelope.result.at_head_load;
    expect(at.status).toBe('established');
    rel(at.head_load_kn, 3769.9, 1e-9);
    rel(at.head_displacement_m, 0.227463, 1e-4);
    expect(at.tip_displacement_m).toBeLessThan(1e-15);
    expect(envelope.warnings.join(' ')).not.toMatch(/not established/);
  });

  test('a tiny head load on a long compressible pile is established', () => {
    // Second reader, round 2: D 1.2 m, EA 1.5e7 kN, 150 m of sand at 60 kPa (lambda L = 11.56).
    // The PR refused every load from 2.2 to 8,225.5 kN on this pile; main gave 5,000 kN.
    const LONG = { ...SOFT, ea_kn: 1.5e7, diameter_m: 1.2, tip_area_m2: 1.131, end_bearing_kpa: 3000,
      layers: [{ thickness_m: 100, soil_type: 'sand', tmax_kpa: 60 }, { thickness_m: 50, soil_type: 'sand', tmax_kpa: 60 }] };
    for (const load of [1, 2.2, 100, 5000, 8225.5]) {
      const at = ok({ ...LONG, head_load_kn: load }).result.at_head_load;
      expect(at.status).toBe('established');
      rel(at.head_load_kn, load, 1e-9);
    }
  });

  test('a load whose tip displacement is below the bisection resolution is not established', () => {
    // EA = k pi D / lambda^2 = 39370.08 x pi / 4 = 30,921.19 kN gives lambda = 2 /m: 150 m of 0.05 m elements = 3,000.
    // At 3,000 kN the plastic zone is (3000 - EA lambda u_y) / (pi 100) = (3000 - 157.08) / 314.16 = 9.05 m, so the
    // elastic length is 140.95 m and lambda Le = 281.9. The free-tip bound is 1.9e-125 m and the estimate
    // including tip stiffness as above is 2.1e-126 m.
    // 200 halvings of the 1e-4 m bracket reach 1e-4 x 2^-200 = 6.2e-65 m.
    const at = ok({ ...SOFT, ea_kn: 100 / 0.00254 * Math.PI / 4, head_load_kn: 3000,
      layers: [{ thickness_m: 100, soil_type: 'sand', tmax_kpa: 100 }, { thickness_m: 50, soil_type: 'sand', tmax_kpa: 100 }] });
    expect(at.result.element_count).toBe(3000);
    expect(at.result.at_head_load.status).toBe('not established');
    expect(at.result.at_head_load.head_displacement_m).toBeNull();
    expect(at.result.at_head_load).not.toHaveProperty('unresolved');
    expect(at.warnings.join(' ')).toMatch(/below what 200 halvings of the bracket resolve/);
    expect(at.warnings.join(' ')).not.toMatch(/above the peak/);
  });

  test('an established head load is the load asked for', () => {
    const { points, peak_head_load_kn: peak } = ok(SOFT).result;
    const target = 0.5 * (points[0].head_load_kn + peak);
    const at = ok({ ...SOFT, head_load_kn: target }).result.at_head_load;
    expect(at.status).toBe('established');
    rel(at.head_load_kn, target, 1e-9);
  });

  test('elements are sized from lambda on a compressible pile', () => {
    // 0.1 / 1.112136 ≈ 0.089917 m, and 40 / 0.089917 ≈ 444.85, so 445 elements (main: 80 of 0.5 m).
    expect(ok(SOFT).result.element_count).toBe(445);
    // Realistic piles keep the 0.5 m elements: the example has 25 m / 0.5 m = 50.
    expect(ok(tool.example).result.element_count).toBe(50);
  });

  test('EA given in MN instead of kN on a long stiff-sand pile is refused', () => {
    // lambda = sqrt(500 / 0.00254 x pi 5 / 1e4) = 17.584 /m: 100 m needs 17,585 elements of 0.1 / lambda, over 3,000.
    const reply = run({
      ea_kn: 1e4, diameter_m: 5, tip_area_m2: 19.6, end_bearing_kpa: 20000,
      layers: [{ thickness_m: 100, soil_type: 'sand', tmax_kpa: 500 }], head_load_kn: 1e5,
    });
    expect(reply.isError).toBe(true);
    expect(reply.content[0].text).toMatch(/ea_kn: the pile is too compressible[\s\S]*in kN \(not MN\)/);
  });

  test('the clause locators are stated as assumed', () => {
    const envelope = ok(tool.example);
    expect(tool.listDescription).toMatch(/assumed 2GEO §8\.4 t-z, Q-z \(clay, tip\)/i);
    expect(tool.description).toMatch(/Clay t-z, tip Q-z \(API RP 2GEO §8\.4 assumed, not checked\)/);
    for (const description of [tool.listDescription, tool.description]) {
      expect(description).toMatch(/legacy linear sand/i);
      expect(description).toMatch(/axial compression/i);
    }
    const [clayAndTip, sand] = envelope.method.references;
    expect(clayAndTip).toMatch(/API RP 2GEO Sec\. 8\.4.*assumed, not checked.*clay t-z and tip Q-z only/);
    expect(sand).toMatch(/digitalmodel.*legacy linear sand/);
    expect(envelope.method.citations[0].note).toMatch(/Clay t-z and tip Q-z only.*assumed, not checked.*6\.7\.2 and 6\.7\.3.*assumed, not checked/);
    expect(tool.catalog.page.basis).toMatch(/assumed, not checked.*clay t-z and tip Q-z only/);
    const refused = run({ ...PINNED, layers: [{ thickness_m: 10, soil_type: 'clay', tmax_kpa: 20 }] });
    expect(refused.content[0].text).toMatch(/Sec\. 8\.4 assumed, not checked/);
  });

  test.each([
    ['null', null, /must not be null/],
    ['true', true, /must be a number/],
    ['the text "true"', 'true', /must be a number/],
    ['"NaN"', 'NaN', /must be a number/],
    ['"1x"', '1x', /must be a number/],
    ['a list', [1e5], /must be a number/],
    ['an object', { value: 1e5 }, /must be a number/],
    ['a date', '2026-12-25', /must be a number/],
    ['a time', '12:00:00', /must be a number/],
  ])('ea_kn as %s is refused before the element sizing, on both paths', (_, value, message) => {
    const reply = run({ ...SOFT, ea_kn: value });
    expect(reply.isError).toBe(true);
    expect(reply.content[0].text).toMatch(message);
    expect(() => tool.compute({ ...SOFT, ea_kn: value })).toThrow(RefusedInput);
  });

  test('plain-number text is read as the number by the server (#925) and refused on the direct call', () => {
    // The server reads "1e5" and " 100000 " as 1e5 before validation, so the result equals the numeric call.
    const numeric = ok({ ...SOFT, head_load_kn: 3769.9 }).result;
    for (const text of ['1e5', ' 100000 ']) {
      const reply = run({ ...SOFT, ea_kn: text, head_load_kn: '3769.9' });
      expect(reply.isError).toBeFalsy();
      expect(reply.structuredContent.result).toEqual(numeric);
      expect(JSON.stringify(reply._meta || reply.structuredContent._meta || {})).toMatch(/ea_kn/);
      expect(() => tool.compute({ ...SOFT, ea_kn: text })).toThrow(RefusedInput);
      expect(() => tool.compute({ ...SOFT, head_load_kn: '3769.9' })).toThrow(RefusedInput);
    }
  });

  test('direct calls and JSON-RPC refuse malformed fields before sizing or bisection', () => {
    // JSON has no NumPy scalar types. Check non-finite numbers directly as well as their JSON null.
    // '1e3' is plain-number text: refused on the direct call only, since the server reads it as 1000 (#925).
    const bad = [true, false, 'true', null, NaN, Infinity, -Infinity, 'NaN', 'Infinity', '1x', '1,000', 'P1D',
      '12:00:00', '2026-12-25T00:00:00Z', { real: 1, imag: 2 }, { data: 1, mask: true }, [1]];
    const args = { ...tool.example, free_length_m: 0 };
    for (const value of bad) {
      const inputs = [
        ...Object.keys(args).map(key => ({ ...args, [key]: value })),
        ...Object.keys(args.layers[0]).map(key => ({ ...args, layers: [{ ...args.layers[0], [key]: value }] })),
        { ...args, layers: [value] },
      ];
      for (const input of inputs) {
        expect(() => tool.compute(input)).toThrow(RefusedInput);
        expect(run(input).isError).toBe(true);
      }
    }
    for (const key of ['ea_kn', 'diameter_m', 'head_load_kn']) {
      expect(() => tool.compute({ ...args, [key]: '1e3' })).toThrow(RefusedInput);
    }
  });

  test('a missing tmax_kpa in every layer is refused', () => {
    const layers = tool.example.layers.map(({ tmax_kpa, ...layer }) => layer);
    const args = { ...tool.example, layers };
    expect(() => tool.compute(args)).toThrow(/layers\.0\.tmax_kpa: field required/);
    expect(run(args).content[0].text).toMatch(/layers\.2\.tmax_kpa: field required/);
  });

  test('a 2,991-element clay pile answers well inside the 10 s function limit', () => {
    // Second reader, s3 note: #847's peak search and the 3,000-element limit took 7 to 12 s per call on the
    // merge (vercel.json maxDuration 10 s for api/mcp.js). lambda = sqrt(k pi D / EA) with the clay initial
    // slope gives 2,991 elements over 150 m here. The typed-array peak search gives identical results.
    // 190,000 kN lies between the first traced point (187,278 kN) and the peak (192,421 kN).
    const args = { ea_kn: 74124, diameter_m: 1, tip_area_m2: 0.785, end_bearing_kpa: 5000, head_load_kn: 190000,
      layers: Array.from({ length: 3 }, () => ({ thickness_m: 50, soil_type: 'clay', tmax_kpa: 500, residual_ratio: 0.8 })) };
    const start = process.hrtime.bigint();
    const envelope = ok(args);
    const seconds = Number(process.hrtime.bigint() - start) / 1e9;
    expect(envelope.result.element_count).toBe(2991);
    expect(envelope.result.at_head_load.status).toBe('established');
    expect(seconds).toBeLessThan(6);
  }, 60000);

  test('the example answers and the result approves no design', () => {
    expect(ok(tool.example).validity_range.join(' ')).toMatch(/approves no design/);
  });
});
