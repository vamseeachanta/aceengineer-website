/**
 * pile_axial_load_displacement: tests specific to this tool. Shared checks run in mcp-server.test.js.
 *
 * Expected values are independent of the tool: digitalmodel tests/geotechnical/test_pile_load_displacement_7316.py
 * pins the worked example (D 1.5 m, L 20 m in dense sand, EA 1.0e7 kN, working load 9241.7 kN: tip 4895.47 kN,
 * shaft 4346.236 kN fully mobilised, head settlement 0.024944 m). The 1 m slices and their tmax are those of
 * digitalmodel pile_load_transfer.case_load_transfer for that case (0.46 kPa/m x depth, capped at 92 kPa);
 * q A = 8000 kPa x pi 0.75^2 = 14137.167 kN.
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');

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
    expect(envelope.warnings.join(' ')).toMatch(/not established/);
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

  test('the example answers and the result approves no design', () => {
    expect(ok(tool.example).validity_range.join(' ')).toMatch(/approves no design/);
  });
});
