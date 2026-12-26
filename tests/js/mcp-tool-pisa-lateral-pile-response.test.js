/**
 * pisa_lateral_pile_response: tests specific to this tool. Shared checks run in mcp-server.test.js.
 *
 * Expected values are independent of the tool: digitalmodel run_lateral_pile_case at main 1f304e13d0c3 with
 * soil.pisa_components = 'distributed_load' (tests/parity/mcp-parity/pisa_lateral_pile_response.json), and the
 * Cowden conic of pisa_py evaluated by hand at the ultimate point (p = p_u for v >= v_u).
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');

describe('pisa_lateral_pile_response', () => {
  const tool = TOOLS.find(t => t.name === 'pisa_lateral_pile_response');
  const { call } = server();
  const run = args => call('pisa_lateral_pile_response', args);
  const ok = args => run(args).structuredContent;
  const rel = (actual, expected, tol) => expect(Math.abs(actual - expected)).toBeLessThanOrEqual(tol * Math.abs(expected));

  test('the Cowden clay example gives the digitalmodel head response', () => {
    const { result } = ok(tool.example);
    rel(result.head_displacement_m, 0.0014387250594931917, 1e-9);
    rel(result.max_moment_kn_m, 9784.940364555843, 1e-9);
    expect(result.max_moment_depth_m).toBeCloseTo(10.666666666666666, 12);
    expect(result.iterations).toBe(44);
  });

  test('the two-layer Dunkirk sand case gives the digitalmodel head response', () => {
    const sand = {
      ...tool.example, soil_method: 'pisa_dunkirk_sand_py',
      layers: [
        { top_m: 0, bottom_m: 10, gamma_kn_m3: 9, relative_density: 0.6, g0_kpa: 40000 },
        { top_m: 10, bottom_m: 32, gamma_kn_m3: 10, relative_density: 0.8, g0_kpa: 80000 },
      ],
    };
    rel(ok(sand).result.head_displacement_m, 0.0016704618251411518, 1e-9);
    rel(ok(sand).result.max_moment_kn_m, 12165.867443948542, 1e-9);
  });

  test('a stiffer soil (higher G0) deflects less, a larger load more', () => {
    const base = ok(tool.example).result.head_displacement_m;
    const stiffer = { ...tool.example, layers: tool.example.layers.map(l => ({ ...l, g0_kpa: 100000 })) };
    expect(ok(stiffer).result.head_displacement_m).toBeLessThan(base);
    expect(ok({ ...tool.example, head_shear_kn: 4000 }).result.head_displacement_m).toBeGreaterThan(base);
  });

  test('the validity range says the moment and base springs are not applied', () => {
    const text = ok(tool.example).validity_range.join(' ');
    expect(text).toMatch(/distributed moment, base shear and base moment springs are not applied/);
  });

  test('a Cowden calibration outside its conic range is refused, not replaced', () => {
    // k = 10.6 - 1.650 z/D falls below p_u/v_u near z/D = 6.4 (pisa_py refuses it); a 1 m pile 30 m long reaches z/D = 30.
    const deep = { ...tool.example, diameter_m: 1, ei_kn_m2: 2e6, head_shear_kn: 50, embedded_length_m: 30,
      layers: [{ top_m: 0, bottom_m: 30, su_kpa: 80, g0_kpa: 50000 }] };
    const reply = run(deep);
    expect(reply.isError).toBe(true);
    expect(JSON.stringify(reply)).toMatch(/not established/);
  });

  test('a toe node a rounding step below the last layer is refused by name, as digitalmodel', () => {
    const reply = run({ ...tool.example, embedded_length_m: 30.03,
      layers: [{ top_m: 0, bottom_m: 12, su_kpa: 80, g0_kpa: 50000 }, { top_m: 12, bottom_m: 30.03, su_kpa: 120, g0_kpa: 50000 }] });
    expect(reply.isError).toBe(true);
    expect(JSON.stringify(reply)).toMatch(/layers do not cover depth 30\.03 m/);
  });
});
