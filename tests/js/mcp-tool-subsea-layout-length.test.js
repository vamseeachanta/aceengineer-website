/**
 * subsea_layout_length: tests specific to this tool. Shared checks run in mcp-server.test.js.
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');

describe('subsea_layout_length', () => {
  const tool = TOOLS.find(t => t.name === 'subsea_layout_length');
  const { call } = server();
  const run = args => call('subsea_layout_length', args).structuredContent;

  test('the example: the west manifold sits where its four unit vectors cancel', () => {
    const { result, warnings } = run(tool.example);
    // Wells (0, 0), (1, 0), (0, 1) and the fixed host (5, 5): at (0.5, 0.5) the four unit vectors are
    // (±1, ±1)/√2 and sum to zero, so (0.5, 0.5) is their geometric median.
    expect(result.manifolds[0]).toEqual({ id: 'mf-1', x_km: 0.5, y_km: 0.5 });
    expect(result.assignment.map(a => a.manifold_id)).toEqual(['mf-1', 'mf-1', 'mf-1', 'mf-2', 'mf-2', 'mf-2']);
    expect(result.host).toEqual({ x_km: 5, y_km: 5 });
    expect(result.n_manifolds).toBe(2);
    // West part by hand: 3 jumpers of √0.5 km and a flowline of 4.5√2 km = 8.485281 km.
    const east = result.manifolds[1];
    const d = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
    const eastPart = [[10, 0], [11, 0], [10, 1]].reduce((s, w) => s + d(w, [east.x_km, east.y_km]), 0)
      + d([east.x_km, east.y_km], [5, 5]);
    expect(result.total_length_km).toBeCloseTo(3 * Math.sqrt(0.5) + 4.5 * Math.SQRT2 + eastPart, 5);
    expect(result.total_length_km).toBeCloseTo(17.295531, 6);
    expect(result.simple_layout_length_km).toBeCloseTo(34.385734, 6);
    expect(result.reduction_vs_simple_fraction).toBeCloseTo((34.385734 - 17.295531) / 34.385734, 6);
    expect(warnings.join(' ')).toMatch(/flat seabed/);
  });

  test('one manifold and a free host: the Fermat point of a right triangle', () => {
    const wells = [{ id: 'A', x_km: 0, y_km: 0 }, { id: 'B', x_km: 1, y_km: 0 }, { id: 'C', x_km: 0, y_km: 1 }];
    const { result } = run({ wells });
    // Total distance from the Fermat point: sqrt((a² + b² + c²)/2 + 2√3 × area) = sqrt(2 + √3) km.
    expect(result.total_length_km).toBeCloseTo(Math.sqrt(2 + Math.sqrt(3)), 6);
    expect(result.host).toEqual({ x_km: result.manifolds[0].x_km, y_km: result.manifolds[0].y_km });
    expect(result.reduction_vs_simple_fraction).toBe(0);
  });

  test('more manifolds than wells: one per well, with a warning', () => {
    const wells = [{ id: 'A', x_km: 0, y_km: 0 }, { id: 'B', x_km: 3, y_km: 4 }];
    const out = run({ wells, n_manifolds: 5, host: { x_km: 0, y_km: 0 } });
    expect(out.result.n_manifolds).toBe(2);
    expect(out.result.total_length_km).toBe(5);
    expect(out.warnings.join(' ')).toMatch(/n_manifolds 5 is more than the 2 wells/);
  });

  test('refuses a duplicate or blank well id by name', () => {
    const dup = call('subsea_layout_length', { wells: [{ id: 'A', x_km: 0, y_km: 0 }, { id: 'A', x_km: 1, y_km: 0 }] });
    expect(dup.isError).toBe(true);
    expect(dup.content[0].text).toMatch(/wells: duplicate well id "A"/);
    const blank = call('subsea_layout_length', { wells: [{ id: ' ', x_km: 0, y_km: 0 }] });
    expect(blank.isError).toBe(true);
    expect(blank.content[0].text).toMatch(/wells: each id must contain text/);
  });
});
