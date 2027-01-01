/**
 * lateral_pile_response: tests specific to this tool. Shared checks run in mcp-server.test.js.
 *
 * Expected values are independent of the tool. The sand case is compared with the Matlock and Reese
 * closed form for a long free-head pile on a soil modulus rising linearly with depth (E = k z):
 * y0 = 2.435 H T^3 / EI, T = (EI / k)^(1/5); digitalmodel tests/geotechnical/test_lateral_pile_sand_7317.py
 * uses the same coefficient (2.435). At 10 kN the tanh spring stays on its initial slope k z.
 * The soft-clay values are those of digitalmodel run_lateral_pile_case at main a815437f
 * (tests/geotechnical/test_lateral_pile_cases_7317.py base case).
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');

describe('lateral_pile_response', () => {
  const tool = TOOLS.find(t => t.name === 'lateral_pile_response');
  const { call } = server();
  const run = args => call('lateral_pile_response', args);
  const ok = args => run(args).structuredContent;
  const rel = (actual, expected, tol) => expect(Math.abs(actual - expected)).toBeLessThanOrEqual(tol * Math.abs(expected));
  const sand = {
    embedded_length_m: 30, diameter_m: 1, ei_kn_m2: 1e6, head_shear_kn: 10, soil_method: 'api_sand',
    layers: [{ top_m: 0, bottom_m: 30, gamma_kn_m3: 10, c1: 3, c2: 3.5, c3: 50, k_kn_m3: 1e4 }],
  };

  test('the soft-clay example gives the digitalmodel head response', () => {
    const { result } = ok(tool.example);
    rel(result.head_displacement_m, 0.005521512137519518, 1e-9);
    rel(result.max_moment_kn_m, 276.2803928966495, 1e-9);
    expect(result.max_moment_depth_m).toBe(5.25);
    expect(Math.abs(result.force_balance_kn)).toBeLessThan(1e-4);
  });

  test('a lightly loaded sand pile agrees with the linear-modulus closed form', () => {
    const { result } = ok(sand);
    const t = (1e6 / 1e4) ** 0.2;
    rel(result.head_displacement_m, (2.435 * 10 * t ** 3) / 1e6, 0.005);
  });

  test('a stronger clay deflects less, a larger load more', () => {
    const base = ok(tool.example).result.head_displacement_m;
    const stronger = { ...tool.example, layers: [{ ...tool.example.layers[0], su_kpa: 40 }] };
    expect(ok(stronger).result.head_displacement_m).toBeLessThan(base);
    expect(ok({ ...tool.example, head_shear_kn: 200 }).result.head_displacement_m).toBeGreaterThan(base);
  });

  test('a node on a layer interface takes the deeper clay layer, as digitalmodel assemble_py_family', () => {
    const layered = {
      ...tool.example,
      layers: [{ ...tool.example.layers[0], bottom_m: 5.25 }, { ...tool.example.layers[0], top_m: 5.25, su_kpa: 40 }],
    };
    rel(ok(layered).result.head_displacement_m, 0.004939900995831142, 1e-9);
  });

  test('a layer field of the other method is refused', () => {
    const envelope = run({ ...tool.example, layers: [{ ...tool.example.layers[0], c1: 3 }] });
    expect(envelope.isError).toBe(true);
    expect(envelope.content[0].text).toMatch(/c1 is not an input of matlock_1970_soft_clay/);
  });

  test('layers that leave the pile toe uncovered are refused', () => {
    const envelope = run({ ...tool.example, layers: [{ ...tool.example.layers[0], bottom_m: 20 }] });
    expect(envelope.isError).toBe(true);
    expect(envelope.content[0].text).toMatch(/cover the embedded length/);
  });
  // #553 after-merge read, CHANGES 1: digitalmodel sets the head-node moment to zero, so an applied head moment
  // larger than the interior peak is missing from max_moment_kn_m. The value stays the engine's (port rule); a
  // warning states the mudline moment |M0|. Free body just below the mudline: M(0) = M0.
  const clay = { su_kpa: 60, gamma_kn_m3: 7, eps50: 0.01, j: 0.5 };
  const big = {
    embedded_length_m: 120, diameter_m: 3, ei_kn_m2: 5e8, head_shear_kn: 3000, head_moment_kn_m: 20000,
    soil_method: 'matlock_1970_soft_clay', layers: [{ top_m: 0, bottom_m: 120, ...clay }],
  };
  const layeredMoment = {
    ...tool.example, head_moment_kn_m: 500,
    layers: [{ ...tool.example.layers[0], bottom_m: 5.25 }, { ...tool.example.layers[0], top_m: 5.25, su_kpa: 40, gamma_kn_m3: 7 }],
  };
  const headWarning = content => content.warnings.find(w => /excludes the applied head moment/.test(w));

  test.each([
    ['golden case 2, H 100 kN, M 500 kN m', layeredMoment, 500, 474.8095448211549, 0.25],
    ['L 120 m, D 3 m, H 3000 kN, M 20000 kN m', big, 20000, 17055.9, 1],
    ['the same pile, H 1000 kN', { ...big, head_shear_kn: 1000 }, 20000, 18965.0, 1],
  ])('a governing head moment is named in a warning: %s', (_, args, m0, peak, depth) => {
    const content = ok(args);
    // The reported value is digitalmodel's interior peak, unchanged (parity).
    rel(content.result.max_moment_kn_m, peak, 1e-5);
    expect(content.result.max_moment_depth_m).toBe(depth);
    const warning = headWarning(content);
    expect(warning).toBeDefined();
    expect(warning).toContain(`${m0} kN m at the mudline (0 m)`);
  });

  test('a head moment with no shear governs too (H 0, M 2000 kN m)', () => {
    const content = ok({ ...big, head_shear_kn: 0, head_moment_kn_m: -2000 });
    expect(content.result.max_moment_kn_m).toBeLessThan(2000);
    expect(headWarning(content)).toContain('2000 kN m at the mudline (0 m)');
  });

  test('no head-moment warning when the head moment is zero, omitted or below the interior peak', () => {
    expect(headWarning(ok(tool.example))).toBeUndefined();
    expect(headWarning(ok({ ...tool.example, head_moment_kn_m: 0 }))).toBeUndefined();
    const small = ok({ ...tool.example, head_moment_kn_m: -50 });
    expect(small.result.max_moment_kn_m).toBeGreaterThan(50);
    expect(headWarning(small)).toBeUndefined();
  });

  test('an omitted head moment gives the same result as 0 and as an integer-valued 0.0', () => {
    const omitted = ok(tool.example).result;
    expect(ok({ ...tool.example, head_moment_kn_m: 0 }).result).toEqual(omitted);
    expect(ok({ ...tool.example, head_moment_kn_m: -0 }).result).toEqual(omitted);
  });

  // Accepted domain: every number is a finite JSON number within its schema and crossCheck bounds; text, booleans,
  // null, NaN, infinities, objects, arrays and date strings are refused by the shared schema validation (validate.js).
  const unusual = [NaN, Infinity, -Infinity, null, true, false, 'about 500', '1e3 kN', '2026-12-26', 'P1D', '1+2j', {}, []];
  test.each(['embedded_length_m', 'diameter_m', 'ei_kn_m2', 'head_shear_kn', 'head_moment_kn_m'])(
    'unusual values of %s are refused', field => {
      for (const value of unusual) expect(run({ ...tool.example, [field]: value }).isError).toBe(true);
    },
  );
  test.each(['top_m', 'bottom_m', 'su_kpa', 'gamma_kn_m3', 'eps50', 'j'])('unusual values of layer %s are refused', field => {
    for (const value of unusual) {
      expect(run({ ...tool.example, layers: [{ ...tool.example.layers[0], [field]: value }] }).isError).toBe(true);
    }
  });

  test.each(['c1', 'c2', 'c3', 'k_kn_m3', 'gamma_kn_m3'])('unusual values of sand layer %s are refused', field => {
    for (const value of unusual) expect(run({ ...sand, layers: [{ ...sand.layers[0], [field]: value }] }).isError).toBe(true);
  });
  test('unusual values of soil_method and layers are refused', () => {
    for (const value of [...unusual, 'Matlock', 'api sand']) expect(run({ ...tool.example, soil_method: value }).isError).toBe(true);
    for (const value of [NaN, null, true, '[]', [], [null], [1], {}]) expect(run({ ...tool.example, layers: value }).isError).toBe(true);
  });

  test('a head load just above its limit is refused with the value as given, not rounded to the limit', () => {
    const text = run({ ...tool.example, head_shear_kn: 100000.001 }).content[0].text;
    expect(text).toMatch(/head_shear_kn: must be between -100000 and 100000 \[kN\]; received 100000\.001/);
  });

  test('the Matlock (1970) reference carries the OTC 1204 title, and the grid is described as built', () => {
    const content = tool.compute(tool.example);
    expect(content.references[0]).toMatch(/^Matlock H\. \(1970\), Correlation for design of laterally loaded piles in soft clay, OTC 1204/);
    expect(content.assumptions.join(' ')).toMatch(/at 0 m and at 100 displacements from 1e-5 m/);
  });
});
