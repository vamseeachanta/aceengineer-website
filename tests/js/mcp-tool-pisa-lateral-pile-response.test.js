/**
 * pisa_lateral_pile_response: tests specific to this tool. Shared checks run in mcp-server.test.js.
 *
 * Expected values are independent of the tool: digitalmodel run_lateral_pile_case at main c32c6eb67d78 with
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
  });

  // Round 7 of the second reader: with H and M of the same sign the head displacements from H and from M cancel.
  // Two-layer case: H alone gives +20.91 mm and M alone -15.18 mm on 121 nodes; together -0.019573 mm, 4.69% below
  // an independent continuous solution (-0.020537 mm) while one halving of the spacing changed it by only 0.30%.
  // Uniform case: -0.124576 mm, 1.45% below -0.126403 mm. Both used to be accepted.
  const opposing = [
    ['two layers, interface at 11.95 m', 126400, [
      { top_m: 0, bottom_m: 11.95, su_kpa: 80, g0_kpa: 50000 }, { top_m: 11.95, bottom_m: 32, su_kpa: 120, g0_kpa: 50000 }]],
    ['one uniform layer', 128700, [{ top_m: 0, bottom_m: 32, su_kpa: 80, g0_kpa: 50000 }]],
  ];
  test.each(opposing)('refuses a head moment that opposes the shear: %s', (label, head_moment_kn_m, layers) => {
    const args = { embedded_length_m: 32, diameter_m: 6, ei_kn_m2: 1e9, head_shear_kn: 10000, head_moment_kn_m,
      soil_method: 'pisa_cowden_clay_py', layers };
    const reply = run(args);
    expect(reply.isError).toBe(true);
    expect(reply.structuredContent).toBeUndefined();
    expect(reply.content[0].text).toMatch(/head_moment_kn_m: A head moment that opposes the shear/);
    expect(() => tool.compute(args)).toThrow(RefusedInput);
  });

  test('the sign rule refuses H and M of the same sign only', () => {
    const refused = (head_shear_kn, head_moment_kn_m) => run({ ...tool.example, head_shear_kn, head_moment_kn_m }).isError;
    expect(refused(2000, 60000)).toBe(true);
    expect(refused(-2000, -60000)).toBe(true);
    expect(refused(2000, 5428)).toBe(true); // Formerly refused because the peak moved; now refused by sign first.
    expect(refused(2000, 1e-9)).toBe(true);
    expect(refused(2000, -60000)).toBe(false);
    expect(refused(-2000, 60000)).toBe(false);
    expect(refused(2000, 0)).toBe(false);
    expect(refused(2000, -0)).toBe(false);
    expect(refused(0, 20000)).toBe(false);
    expect(refused(-0, -20000)).toBe(false);
    for (const text of [tool.catalog.page.summary, ok(tool.example).method.description,
      fs.readFileSync(path.join(__dirname, '../../docs/mcp/tools/pisa_lateral_pile_response.md'), 'utf8')]) {
      expect(text).toMatch(/opposes the shear \(H and M of the same sign\) is refused/);
    }
  });

  test('the Cowden example agrees with direct conic evaluation at the published precision', () => {
    const { result } = ok(tool.example);
    // Bisection of the implicit conic for p/p_u in [0, 1] and Newton equilibrium on 121 nodes.
    expect(1000 * result.head_displacement_m).toBeCloseTo(1.182228, 4);
    expect(result.max_moment_kn_m).toBeCloseTo(9169.605, 1);
  });

  test.each([20000, -20000])('the Bothkennar head moment of %i kN m governs in the result and report', head_moment_kn_m => {
    const reply = ok({ ...tool.example, soil_method: 'pisa_bothkennar_clay_py', head_shear_kn: 0, head_moment_kn_m });
    expect(reply.result).toMatchObject({ max_moment_kn_m: 20000, max_moment_depth_m: 0 });
    expect(renderReport(JSON.stringify(reply))).toContain('peak bending moment 2 × 10⁴ kN m at 0 m');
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
    const reply = ok(tool.example);
    const { method, result } = reply;
    const page = fs.readFileSync(path.join(__dirname, '../../docs/mcp/tools/pisa_lateral_pile_response.md'), 'utf8');
    const tolerance = NUMERICS.force_tolerance_kn;
    for (const text of [method.description, page, renderReport(JSON.stringify(reply))]) {
      expect(text).toContain(`nodal residual and absolute force imbalance must each be at most ${tolerance.toExponential()} kN`);
      expect(text).toContain(`absolute moment imbalance must be at most ${tolerance.toExponential()} kN × L`);
      expect(text).toContain('On each finer grid the moment limit equals that grid’s force tolerance times L.');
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

  const mesh = /not established.*241 nodes.*finer/i;

  test('a soft layer must own a spring, with an interface node assigned to the upper layer', () => {
    // Nodes at 32/120 and 64/120 m straddle the soft layer. Node 15 is at exactly 4 m.
    for (const args of [softBand(0.3, 0.5), softBand(4, 4.1)]) {
      const reply = run(args);
      expect(reply.isError).toBe(true);
      expect(reply.content[0].text).toMatch(/layers\[1\].*no spring node/);
    }
    // The layer owns the 4 m node, but giving it the full node width overstates its support length (1.72%).
    const thin = run(softBand(3.9, 4));
    expect(thin.isError).toBe(true);
    expect(thin.content[0].text).toMatch(mesh);
  });

  // A stiff 0.5 m crust over soft clay. Its interface lies on a cell edge, so no 121-node interval is cut, yet the
  // 121-node peak moment of 82.311787 kN m is 1.73% below the 241-node check value of 83.7625 kN m
  // (an independent continuous solution gives 83.766834 kN m). The displacement changes by 0.22% only.
  const crust = {
    embedded_length_m: 40, diameter_m: 7, ei_kn_m2: 2e9, head_shear_kn: 100, soil_method: 'pisa_cowden_clay_py',
    layers: [{ top_m: 0, bottom_m: 0.5, su_kpa: 300, g0_kpa: 300000 }, { top_m: 0.5, bottom_m: 40, su_kpa: 10, g0_kpa: 3000 }],
  };

  test('refuses a layered Cowden peak that drifts by more than 1% over two refinements', () => {
    // The second reader found 70.859137, 71.345907 and 72.009366 kN m on 121, 241 and 481 nodes.
    // Each successive change is below 1%. The result to be returned is 1.597% below the last check.
    const args = {
      ...tool.example, embedded_length_m: 48, head_shear_kn: 100,
      layers: [
        { top_m: 0, bottom_m: 0.3, su_kpa: 400, g0_kpa: 400000 },
        { top_m: 0.3, bottom_m: 0.5, su_kpa: 200, g0_kpa: 210000 },
        { top_m: 0.5, bottom_m: 48, su_kpa: 10, g0_kpa: 2000 },
      ],
    };
    const reply = run(args);
    expect(reply.isError).toBe(true);
    expect(reply.structuredContent).toBeUndefined();
    expect(reply.content[0].text).toMatch(/481 nodes.*max_moment_kn_m.*1%/);
    expect(() => tool.compute(args)).toThrow(/481 nodes.*max_moment_kn_m/);
  });

  test('a layer starting at the toe leaves the uniform Dunkirk check unchanged', () => {
    // The guide's uniform example passes at 241 nodes but would fail on 481 nodes.
    const sand = { top_m: 0, bottom_m: 20, gamma_kn_m3: 10, relative_density: 0.9, g0_kpa: 60000 };
    const args = { embedded_length_m: 20, diameter_m: 5, ei_kn_m2: 1e7, head_shear_kn: 100,
      soil_method: 'pisa_dunkirk_sand_py', layers: [sand] };
    const belowToe = { ...sand, top_m: 20, bottom_m: 25, g0_kpa: 30000 };
    const reply = run({ ...args, layers: [sand, belowToe] });
    expect(reply.isError).toBe(false);
    expect(reply.structuredContent.result).toEqual(ok(args).result);
  });

  test.each([
    ['0.30 to 2.90 m soft band', softBand(0.3, 2.9), /head_displacement_m/], // Nine nodes carry 2.40 m of a 2.60 m layer: 3.11%.
    ['0.5 m stiff crust on soft clay', crust, /max_moment_kn_m/],
  ])('refuses a response that changes when the node spacing is halved: %s', (label, args, reason) => {
    const reply = run(args);
    expect(reply.isError).toBe(true);
    expect(reply.structuredContent).toBeUndefined();
    expect(reply.content[0].text).toMatch(mesh);
    expect(() => tool.compute(args)).toThrow(reason);
  });

  test.each([
    [0.4, 2.8], // Interfaces halfway between nodes: 0.0015% and 0.0007%.
    [0.3, 2.7], // Both interfaces displaced by 0.10 m: 0.27% and 0.43%.
    [6.3, 8.7], // 0.09% and 0.11%.
    [14.9, 16.9], // 0.09% and 0.11%; the peak moves from 9.600 to 9.733 m, half a node spacing (32/240 m).
  ])('accepts a soft band from %s to %s m that changes by less than 1%%', (top, bottom) => {
    const reply = ok(softBand(top, bottom));
    expect(reply.result.max_moment_kn_m).toBeGreaterThan(0);
  });

  test('a uniform clay case passes the 241-node check, which needs its load-scaled force tolerance', () => {
    // With the absolute 1e-5 kN tolerance the 241-node solve stalls at its round-off floor and never converges.
    const reply = ok({ embedded_length_m: 22.5, diameter_m: 9.04, ei_kn_m2: 3.6e9, head_shear_kn: 1360,
      soil_method: 'pisa_bothkennar_clay_py', layers: [{ top_m: 0, bottom_m: 22.5, su_kpa: 96.4, g0_kpa: 75400 }] });
    expect(reply.result.iterations).toBe(32);
    expect(reply.method.description).toContain('force tolerance of 1e-6 times (|H| + |M|/L)');
  });

  test('the method and page state the mesh check', () => {
    const { method, assumptions } = ok(tool.example);
    const page = fs.readFileSync(path.join(__dirname, '../../docs/mcp/tools/pisa_lateral_pile_response.md'), 'utf8');
    for (const text of [method.description, page]) {
      expect(text).toContain(`${2 * NUMERICS.nodes - 1} nodes`);
      expect(text).toContain(`${4 * (NUMERICS.nodes - 1) + 1} nodes`);
      expect(text).toContain('within 1% of the check values');
      expect(text).toContain('peak depth within one node spacing (L/120)');
    }
    expect(assumptions.join(' ')).toMatch(/1% mesh check limit is a screening assumption/);
  });

  test('the interface weighting also covers sand with a contrast in stiffness', () => {
    const sand = { gamma_kn_m3: 9, relative_density: 0.6, g0_kpa: 40000 };
    const reply = run({ ...tool.example, soil_method: 'pisa_dunkirk_sand_py', layers: [
      { ...sand, top_m: 0, bottom_m: 3.2 },
      { ...sand, top_m: 3.2, bottom_m: 32, g0_kpa: 3000 },
    ] });
    expect(reply.isError).toBe(true);
    expect(reply.content[0].text).toMatch(mesh);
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
