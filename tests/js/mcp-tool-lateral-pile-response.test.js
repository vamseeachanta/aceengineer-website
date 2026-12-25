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
});
