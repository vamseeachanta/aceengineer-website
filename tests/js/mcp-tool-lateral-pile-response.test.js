/**
 * lateral_pile_response: tests specific to this tool. Shared checks run in mcp-server.test.js.
 *
 * Expected values are independent of the tool. The sand case is compared with the Matlock and Reese
 * closed form for a long free-head pile on a soil modulus rising linearly with depth (E = k z):
 * y0 = 2.435 H T^3 / EI, T = (EI / k)^(1/5); digitalmodel tests/geotechnical/test_lateral_pile_sand_7317.py
 * uses the same coefficient (2.435). At 10 kN the tanh spring stays on its initial slope k z.
 * The soft-clay values are those of digitalmodel run_lateral_pile_case at main 20d7c463 with the extended clay grid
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
    rel(result.head_displacement_m, 0.005521677451326007, 1e-9);
    rel(result.max_moment_kn_m, 276.26657759433766, 1e-9);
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
    rel(ok(layered).result.head_displacement_m, 0.004939869308361048, 1e-9);
  });

  test('a clay layer wholly below the toe gives no springs, so it does not change the response', () => {
    const embedded = { top_m: 0, bottom_m: 5.18, su_kpa: 20, gamma_kn_m3: 6, eps50: 0.02, j: 0.5 };
    const base = {
      embedded_length_m: 5.18, diameter_m: 0.5, ei_kn_m2: 120000, head_shear_kn: 20, head_moment_kn_m: 0,
      soil_method: 'matlock_1970_soft_clay', layers: [embedded],
    };
    const below = { top_m: 5.18, bottom_m: 30, su_kpa: 40, gamma_kn_m3: 6, eps50: 0.01, j: 0.5 };
    const alone = ok(base).result;
    const both = ok({ ...base, layers: [embedded, below] }).result;
    rel(alone.head_displacement_m, 0.003015602, 1e-6);
    expect(both).toEqual(alone);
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
  const clay = { su_kpa: 60, gamma_kn_m3: 7, eps50: 0.01, j: 0.5 };
  // digitalmodel f5ca5540, extended clay grid and 0.00005 kN force tolerance.
  test.each([500, -500])('a stiff 10 m clay pile reaches equilibrium under %s kN', shear => {
    const { result, method } = ok({
      ...tool.example, embedded_length_m: 10, diameter_m: 2, ei_kn_m2: 3.3e7, head_shear_kn: shear,
      layers: [{ ...clay, top_m: 0, bottom_m: 10, su_kpa: 40 }],
    });
    rel(result.head_displacement_m, Math.sign(shear) * 0.0329487171, 1e-6);
    rel(result.max_moment_kn_m, 1083.5096, 1e-6);
    expect(result.residual_kn).toBeLessThanOrEqual(5e-5);
    expect(Math.abs(result.force_balance_kn)).toBeLessThanOrEqual(5e-5);
    expect(Math.abs(result.moment_balance_kn_m)).toBeLessThanOrEqual(5e-4);
    expect(method.description).toContain('0.00005 kN and moment imbalance at most 0.0005 kN m');
  });

  test('a shear above the ultimate resistance of all clay springs is still refused', () => {
    // Even the deep limit 9 su D over the full length gives only 5400 kN.
    expect(run({ ...tool.example, head_shear_kn: 6000 }).isError).toBe(true);
  });

  const big = {
    embedded_length_m: 120, diameter_m: 3, ei_kn_m2: 5e8, head_shear_kn: 3000, head_moment_kn_m: 20000,
    soil_method: 'matlock_1970_soft_clay', layers: [{ top_m: 0, bottom_m: 120, ...clay }],
  };
  const layeredMoment = {
    ...tool.example, head_moment_kn_m: 500,
    layers: [{ ...tool.example.layers[0], bottom_m: 5.25 }, { ...tool.example.layers[0], top_m: 5.25, su_kpa: 40, gamma_kn_m3: 7 }],
  };
  test.each([
    { ...tool.example, head_moment_kn_m: 300 },
    layeredMoment, big, { ...big, head_shear_kn: 1000 },
    { ...big, head_shear_kn: 0, head_moment_kn_m: -2000 },
  ])('the nodal peak includes the head boundary for $head_moment_kn_m kN m and $head_shear_kn kN', args => {
    const { result, warnings } = ok(args);
    expect(result.max_moment_kn_m).toBe(Math.abs(args.head_moment_kn_m));
    expect(result.max_moment_depth_m).toBe(0);
    expect(warnings.join(' ')).not.toMatch(/excludes the applied|use .* as the peak/i);
  });

  test('opposing loads can hide a larger moment between the head and the first interior node', () => {
    const { warnings } = ok({
      ...tool.example, embedded_length_m: 120, head_shear_kn: -3, head_moment_kn_m: 10,
      layers: [{ ...tool.example.layers[0], bottom_m: 120, su_kpa: 50, eps50: 0.01 }],
    });
    expect(warnings.join(' ')).toMatch(/10 kN m.*lower bound.*between/i);
    expect(warnings.join(' ')).not.toMatch(/use .* as the peak/i);
  });

  test('an interior peak can exceed the head moment', () => {
    const { result } = ok({ ...tool.example, head_moment_kn_m: -50 });
    expect(result.max_moment_kn_m).toBeGreaterThan(50);
    expect(result.max_moment_depth_m).toBeGreaterThan(0);
  });

  const crust = (length, bottom) => ({
    ...tool.example, embedded_length_m: length, diameter_m: 0.3, ei_kn_m2: 20000, head_shear_kn: 10,
    layers: [
      { ...tool.example.layers[0], bottom_m: bottom, su_kpa: 40, eps50: 0.01 },
      { ...tool.example.layers[0], top_m: bottom, bottom_m: length, su_kpa: 5 },
    ],
  });

  test('a 0.1 m crust warns about both the layer thickness and the change on refinement', () => {
    const { result, warnings } = ok(crust(60, 0.1));
    rel(result.max_moment_kn_m, 9.17, 0.001);
    expect(warnings.join(' ')).toMatch(/layer.*0.5 m.*spacing/i);
    expect(warnings.join(' ')).toMatch(/mesh sensitivity.*241 nodes.*11\.84/i);
  });

  // digitalmodel f5ca5540, extended clay grid. Both 241-node peaks are within 1%.
  test.each([
    [90, [[0, 40, 20], [40, 40.5, 40], [40.5, 90, 20]], 276.345719],
    [30, [[0, 29.9, 20], [29.9, 40, 40]], 276.232064],
  ])('a thin embedded layer on a %s m pile warns even when refinement agrees', (length, profile, fine) => {
    const { result, warnings } = ok({
      ...tool.example, embedded_length_m: length,
      layers: profile.map(([top_m, bottom_m, su_kpa]) => ({ ...tool.example.layers[0], top_m, bottom_m, su_kpa })),
    });
    rel(result.max_moment_kn_m, fine, 0.01);
    expect(warnings.join(' ')).toMatch(/layer.*spacing/i);
  });

  test('node 3 at 15.2 × 3 / 120 takes the deeper clay even when rounded down', () => {
    const { result, warnings } = ok(crust(15.2, 0.38));
    rel(result.max_moment_kn_m, 8.120, 0.001);
    expect(warnings.join(' ')).toMatch(/mesh/i);
    expect(ok(crust(15.2, 0.380001)).result.max_moment_kn_m).toBeLessThan(7);
  });

  // Independent check with digitalmodel's solve_lateral_pile and two soft_clay_py curves
  // weighted by the length of each clay in the node's interval. At 0.38 m each gets half.
  test.each([
    [0.38, '0.0130063 m', '94.9005 kN m'],
    [0.375, '0.0129867 m', '94.8035 kN m'],
    [0.39, '0.0130456 m', '95.0948 kN m'],
  ])('warns when both meshes miss the clay interface bias at %s m', (z, displacement, peak) => {
    const args = {
      embedded_length_m: 15.2, diameter_m: 0.5, ei_kn_m2: 120000, head_shear_kn: 50, head_moment_kn_m: 0,
      soil_method: 'matlock_1970_soft_clay',
      layers: [
        { top_m: 0, bottom_m: z, su_kpa: 5, gamma_kn_m3: 6, eps50: 0.02, j: 0.5 },
        { top_m: z, bottom_m: 15.2, su_kpa: 15, gamma_kn_m3: 6, eps50: 0.01, j: 0.5 },
      ],
    };
    const { result, warnings } = ok(args);
    if (z === 0.38) {
      // Preserve the reported nodal result. The 501- and 741-node checks put the
      // interface between nodes and give about 13.005 mm and 94.895 kN m.
      rel(result.head_displacement_m, 0.012760958, 1e-6);
      rel(result.max_moment_kn_m, 93.677251, 1e-6);
    }
    expect(warnings.join(' ')).toMatch(/mesh.*clay interface.*1%/i);
    expect(warnings.join(' ')).toContain(displacement);
    expect(warnings.join(' ')).toContain(peak);
  });

  test('halving the 0.5 m spacing exposes the coarse homogeneous sand response', () => {
    const { warnings } = ok({ ...sand, embedded_length_m: 60, diameter_m: 0.3, ei_kn_m2: 20000,
      layers: [{ ...sand.layers[0], bottom_m: 60 }] });
    expect(warnings.join(' ')).toMatch(/mesh.*241.*9.07.*kN m/i);
    expect(ok(sand).warnings.join(' ')).not.toMatch(/mesh/i);
  });

  test('the low-load clay response agrees with direct cube-root evaluation below 10 micrometres', () => {
    const { result, warnings } = ok({ ...tool.example, head_shear_kn: 1 });
    rel(result.head_displacement_m, 0.909e-6, 0.001);
    rel(result.max_moment_kn_m, 0.6447, 0.001);
    // Half a spacing gives a 0.808% estimate on this shorter pile.
    expect(warnings.join(' ')).not.toMatch(/mesh/i);
  });

  test('a second refinement catches a clay peak missed by the first at 70 m and 1 kN', () => {
    const { result, warnings } = ok({
      ...tool.example, embedded_length_m: 70, head_shear_kn: 1,
      layers: [{ ...tool.example.layers[0], bottom_m: 70 }],
    });
    // digitalmodel 20d7c463, extended grid. Both individual steps are below
    // 1%. The 481-node peak differs from the reported 121-node peak by 1.632%.
    rel(result.max_moment_kn_m, 0.636728466, 1e-8);
    expect(result.max_moment_depth_m).toBeCloseTo(70 * 2 / 120, 10);
    expect(warnings.join(' ')).toMatch(/mesh sensitivity exceeds 1%.*481 nodes.*0\.647294 kN m at 1\.3125 m/i);
  });

  // digitalmodel 20d7c463 with the extended clay grid, 121 and 3841 nodes.
  // The last column is one eighth of the absolute second difference at node 2.
  // The 241- and 481-node checks both differ from the reported peak by less than 1%.
  test.each([
    [75, 1, 25, 0.015, 0.5477631648, 0.5545434451, '0.0330102'],
    [68, 5, 60, 0.01, 2.8318480163, 2.8680031323, '0.142429'],
    [68, -5, 60, 0.01, 2.8318480163, 2.8680031323, '0.142429'],
  ])('warns about a poorly resolved peak at %s m and %s kN even when both refinements pass',
    (length, shear, su, eps50, reported, fine, estimate) => {
      const { result, warnings } = ok({
        ...tool.example, embedded_length_m: length, head_shear_kn: shear,
        layers: [{ ...tool.example.layers[0], bottom_m: length, su_kpa: su, eps50 }],
      });
      rel(result.max_moment_kn_m, reported, 1e-9);
      expect(result.max_moment_depth_m).toBeCloseTo(2 * length / 120, 10);
      expect(fine - result.max_moment_kn_m).toBeGreaterThan(0.01 * fine);
      expect(warnings.join(' ')).toMatch(/mesh.*peak.*1%.*refine/i);
      expect(warnings.join(' ')).toContain(`${estimate} kN m`);
    });

  test('a sand layer ending at exactly 10.14 m covers the toe', () => {
    const { result } = ok({ ...sand, embedded_length_m: 10.14, ei_kn_m2: 2e6,
      layers: [{ ...sand.layers[0], bottom_m: 10.14 }] });
    rel(result.head_displacement_m, 0.00030018, 1e-5);
    rel(result.max_moment_kn_m, 21.6771, 1e-5);
  });

  test('moment balance scales the force tolerance by the 30 m embedment', () => {
    const { result, method } = ok({ ...tool.example, head_moment_kn_m: 300 });
    expect(Math.abs(result.moment_balance_kn_m)).toBeLessThanOrEqual(0.0003);
    expect(method.description).toContain('moment imbalance at most 0.0003 kN m');
  });

  test('an omitted head moment gives the same result as 0 and as an integer-valued 0.0', () => {
    const omitted = ok(tool.example).result;
    expect(ok({ ...tool.example, head_moment_kn_m: 0 }).result).toEqual(omitted);
    expect(ok({ ...tool.example, head_moment_kn_m: -0 }).result).toEqual(omitted);
  });

  // Accepted domain: every number is a finite JSON number within its schema and crossCheck bounds; text, booleans,
  // null, NaN, infinities, objects, arrays and date strings are refused by the shared schema validation (validate.js).
  const unusual = [NaN, Infinity, -Infinity, null, true, false, '500', '1e3', '2026-12-26', 'P1D', '1+2j', {}, []];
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
    expect(content.assumptions.join(' ')).toMatch(/220.*clay.*100.*sand/);
  });
});
