/**
 * pisa_lateral_pile_response: tests specific to this tool. Shared checks run in mcp-server.test.js.
 *
 * Expected values are independent of the tool: digitalmodel run_lateral_pile_case at main c9bdeb43d9eb with
 * distributed load only, and a separate solution of the unsampled Cowden conic on the same beam grid.
 */
const fs = require('node:fs');
const path = require('node:path');
const { NUMERICS } = require('../../mcp-server/lateral-pile-beam');
const { RefusedInput } = require('../../mcp-server/tools/common');
const { renderReport } = require('../../scripts/mcp-report');
const { server, TOOLS } = require('./mcp-tools/_helpers');

describe('pisa_lateral_pile_response', () => {
  const tool = TOOLS.find(t => t.name === 'pisa_lateral_pile_response');
  const { call } = server();
  const run = args => call('pisa_lateral_pile_response', args);
  const ok = args => run(args).structuredContent;
  const rel = (actual, expected, tol) => expect(Math.abs(actual - expected)).toBeLessThanOrEqual(tol * Math.abs(expected));

  test('a shear H at height e needs M = -H e, including in the page and report', () => {
    const load = head_moment_kn_m => ok({ ...tool.example, head_moment_kn_m });
    const overturning = load(-60000);
    for (const text of [tool.inputSchema.properties.head_moment_kn_m.description, tool.catalog.page.summary,
      overturning.method.description, renderReport(JSON.stringify(overturning))]) {
      expect(text).toContain('M = -H e');
    }
    expect(overturning.result.head_displacement_m).toBeGreaterThan(ok(tool.example).result.head_displacement_m);
    expect(load(60000).result.head_displacement_m).toBeLessThan(0);
  });

  test('the Cowden example agrees with direct conic evaluation at the published precision', () => {
    const { result } = ok(tool.example);
    // Bisection of the implicit conic for p/p_u in [0, 1] and Newton equilibrium on 121 nodes.
    expect(1000 * result.head_displacement_m).toBeCloseTo(1.182228, 4);
    expect(result.max_moment_kn_m).toBeCloseTo(9169.605, 1);
  });

  test('the applied Bothkennar moment governs at the mudline', () => {
    const reply = ok({ ...tool.example, soil_method: 'pisa_bothkennar_clay_py', head_moment_kn_m: 20000 });
    expect(reply.result).toMatchObject({ max_moment_kn_m: 20000, max_moment_depth_m: 0 });
    expect(reply.warnings.join(' ')).not.toMatch(/excludes the applied/);
  });

  test('the Cowden clay example gives the digitalmodel head response', () => {
    const { result } = ok(tool.example);
    rel(result.head_displacement_m, 0.0011822624473468556, 1e-9);
    rel(result.max_moment_kn_m, 9169.643753692402, 1e-9);
    expect(result.max_moment_depth_m).toBeCloseTo(9.866666666666667, 12);
    expect(result.iterations).toBe(44);
  });

  test('the method and worked example distinguish force and moment tolerances', () => {
    const { method, result } = ok(tool.example);
    const page = fs.readFileSync(path.join(__dirname, '../../docs/mcp/tools/pisa_lateral_pile_response.md'), 'utf8');
    const tolerance = NUMERICS.force_tolerance_kn;
    for (const text of [method.description, page]) {
      expect(text).toContain(`nodal residual and absolute force imbalance must each be at most ${tolerance.toExponential()} kN`);
      expect(text).toContain(`absolute moment imbalance must be at most ${tolerance.toExponential()} kN × L`);
    }
    expect(Math.abs(result.moment_balance_kn_m)).toBeGreaterThan(tolerance);
    expect(Math.abs(result.moment_balance_kn_m)).toBeLessThanOrEqual(tolerance * tool.example.embedded_length_m);
  });

  const softBand = (top_m, bottom_m) => ({
    ...tool.example,
    layers: [
      { ...tool.example.layers[0], bottom_m: top_m },
      { top_m, bottom_m, su_kpa: 10, g0_kpa: 3000 },
      { ...tool.example.layers[0], top_m: bottom_m, bottom_m: 32 },
    ],
  });

  test('a soft layer must own a spring, with an interface node assigned to the upper layer', () => {
    // Nodes at 32/120 and 64/120 m straddle the soft layer. Node 15 is at exactly 4 m.
    for (const args of [softBand(0.3, 0.5), softBand(4, 4.1)]) {
      const reply = run(args);
      expect(reply.isError).toBe(true);
      expect(reply.content[0].text).toMatch(/layers\[1\].*no spring node/);
    }
    // The layer owns the 4 m node, but giving it the full node width overstates its support length.
    const thin = run(softBand(3.9, 4));
    expect(thin.isError).toBe(true);
    expect(thin.content[0].text).toMatch(/interface.*finer/i);
  });

  test.each([
    [0.3, 2.9, /head_displacement_m/], // Nine nodes carry 2.40 m of a 2.60 m layer.
    [0.3, 2.7, /head_displacement_m/], // The thickness is right, but both interfaces are displaced by 0.10 m.
    [6.3, 8.7, /max_moment_kn_m/], // Displacement passes, but the peak differs by more than 0.1%.
    [14.9, 16.9, /moves the peak/], // Both magnitudes pass, but a different node governs.
  ])('refuses a response sensitive to the interfaces at %s and %s m', (top, bottom, reason) => {
    const args = softBand(top, bottom);
    const reply = run(args);
    expect(reply.isError).toBe(true);
    expect(reply.structuredContent).toBeUndefined();
    expect(reply.content[0].text).toMatch(/interface.*finer/i);
    expect(() => tool.compute(args)).toThrow(reason);
  });

  test('accepts the same nine springs when both interfaces fall halfway between nodes', () => {
    // The cell edges for nodes 2 through 10 are 1.5 and 10.5 grid spacings.
    const reply = ok(softBand(0.4, 2.8));
    const page = fs.readFileSync(path.join(__dirname, '../../docs/mcp/tools/pisa_lateral_pile_response.md'), 'utf8');
    for (const text of [reply.method.description, page]) {
      expect(text).toContain('0.1% of the split values');
      expect(text).toContain('leave the peak node unchanged');
    }
    expect(reply.result.max_moment_kn_m).toBeGreaterThan(0);
  });

  test('the interface check also covers sand with a contrast in stiffness', () => {
    const sand = { gamma_kn_m3: 9, relative_density: 0.6, g0_kpa: 40000 };
    const reply = run({ ...tool.example, soil_method: 'pisa_dunkirk_sand_py', layers: [
      { ...sand, top_m: 0, bottom_m: 3.2 },
      { ...sand, top_m: 3.2, bottom_m: 32, g0_kpa: 3000 },
    ] });
    expect(reply.isError).toBe(true);
    expect(reply.content[0].text).toMatch(/interface.*finer/i);
  });

  test('the zero mudline spring cannot represent a shallow Dunkirk sand layer', () => {
    const sand = { gamma_kn_m3: 9, relative_density: 0.6, g0_kpa: 40000 };
    const reply = run({ ...tool.example, soil_method: 'pisa_dunkirk_sand_py', layers: [
      { ...sand, top_m: 0, bottom_m: 0.2 },
      { ...sand, top_m: 0.2, bottom_m: 32, relative_density: 0.8 },
    ] });
    expect(reply.isError).toBe(true);
    expect(reply.content[0].text).toMatch(/layers\[0\].*no spring node/);
  });

  test('direct calculation refuses non-numeric values before JavaScript can coerce them', () => {
    const invalid = [true, false, null, NaN, Infinity, '2000', 'bad', '2026-01-01', '12:00', new Date(0), 'P1D', { re: 1, im: 2 }];
    const sand = { top_m: 0, bottom_m: 32, gamma_kn_m3: 9, relative_density: 0.6, g0_kpa: 40000 };
    for (const value of invalid) {
      for (const key of ['head_shear_kn', 'head_moment_kn_m', 'embedded_length_m', 'diameter_m', 'ei_kn_m2', 'soil_method', 'layers']) {
        expect(() => tool.compute({ ...tool.example, [key]: value })).toThrow(RefusedInput);
      }
      for (const [soil_method, layer] of [[tool.example.soil_method, { ...tool.example.layers[0], bottom_m: 32 }], ['pisa_dunkirk_sand_py', sand]]) {
        for (const key of Object.keys(layer)) {
          expect(() => tool.compute({ ...tool.example, soil_method, layers: [{ ...layer, [key]: value }] })).toThrow(RefusedInput);
        }
      }
    }
    const layers = tool.example.layers.map(({ g0_kpa, ...layer }) => layer);
    expect(() => tool.compute({ ...tool.example, layers })).toThrow(/needs g0_kpa/);
  });

  test('the two-layer Dunkirk sand case gives the digitalmodel head response', () => {
    const sand = {
      ...tool.example, soil_method: 'pisa_dunkirk_sand_py',
      layers: [
        { top_m: 0, bottom_m: 10, gamma_kn_m3: 9, relative_density: 0.6, g0_kpa: 40000 },
        { top_m: 10, bottom_m: 32, gamma_kn_m3: 10, relative_density: 0.8, g0_kpa: 80000 },
      ],
    };
    rel(ok(sand).result.head_displacement_m, 0.0015655372866844957, 1e-9);
    rel(ok(sand).result.max_moment_kn_m, 12131.708568540726, 1e-9);
  });

  test('Dunkirk flags extrapolation in either layer or in L/D and accepts both endpoints', () => {
    const sand = (length, upper, lower) => ok({
      ...tool.example, head_shear_kn: 0, embedded_length_m: length, soil_method: 'pisa_dunkirk_sand_py',
      layers: [
        { top_m: 0, bottom_m: 10, gamma_kn_m3: 9, relative_density: upper, g0_kpa: 40000 },
        { top_m: 10, bottom_m: length, gamma_kn_m3: 10, relative_density: lower, g0_kpa: 80000 },
      ],
    });
    for (const length of [16, 48]) expect(sand(length, 0.45, 0.90).warnings.join(' ')).not.toMatch(/L\/D|density/);
    for (const length of [15, 49]) expect(sand(length, 0.6, 0.8).warnings.join(' ')).toMatch(/L\/D/);
    expect(sand(32, 0.44, 0.8).warnings.join(' ')).toMatch(/density/);
    expect(sand(32, 0.6, 0.91).warnings.join(' ')).toMatch(/density/);
    const sources = sand(32, 0.6, 0.8).method.references.join(' ');
    expect(sources).toMatch(/Cowden.*Table 4/);
    expect(sources).toMatch(/Dunkirk.*Table 6/);
    expect(sources).toMatch(/Bothkennar.*OpenPile/);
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
