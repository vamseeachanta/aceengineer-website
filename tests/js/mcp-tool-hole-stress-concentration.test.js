/**
 * hole_stress_concentration: tests specific to this tool. Shared checks run in mcp-server.test.js.
 *
 * Expected values are the published closed forms, not the tool's expression: Kirsch (1898) circle Kt = 3 and -1;
 * Inglis (1913) Kt = 1 + 2a/b at the end of the a-axis for load normal to it (a/b = 2 gives 5, a/b = 0.5 gives 2).
 * The golden cases are those of digitalmodel tests/structural/stress/test_hole_stress_concentration.py (#7641).
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');

describe('hole_stress_concentration', () => {
  const tool = TOOLS.find(t => t.name === 'hole_stress_concentration');
  const { call } = server();
  const run = args => call('hole_stress_concentration', args);
  const ok = args => run(args).structuredContent;
  const near = (actual, expected, tol = 1e-9) => expect(Math.abs(actual - expected)).toBeLessThanOrEqual(tol * Math.max(1, Math.abs(expected)));

  test('is listed and names its digitalmodel function', () => {
    expect(tool).toBeDefined();
    expect(tool.portedFrom).toEqual(['digitalmodel.structural.stress.hole_stress_concentration.hole_stress_concentration']);
  });

  test('a circle gives the Kirsch values Kt = 3 and -1', () => {
    const { result } = ok({ shape: 'circle', semi_axis_a_mm: 10, load_angle_deg: 90, remote_stress_mpa: 100 });
    near(result.kt, 3);
    near(result.kt_min, -1);
    near(result.peak_stress_mpa, 300);
    near(result.max_compressive_stress_mpa, -100);
    // Load along y: the peak is at the end of the x-axis, (10, 0) mm.
    near(Math.abs(result.peak_point_x_mm), 10);
    near(result.peak_point_y_mm, 0, 1e-9);
  });

  test.each([
    ['a/b = 2, load normal to the a-axis', 20, 10, 90, 5],
    ['a/b = 0.5, load normal to the a-axis', 5, 10, 90, 2],
    ['a/b = 2, load along the a-axis (1 + 2b/a)', 20, 10, 0, 2],
  ])('Inglis %s gives Kt = %d', (_, a, b, angle, kt) => {
    const { result } = ok({ shape: 'ellipse', semi_axis_a_mm: a, semi_axis_b_mm: b, load_angle_deg: angle, remote_stress_mpa: 50 });
    near(result.kt, 1 + 2 * (angle === 90 ? a / b : b / a));
    near(result.kt, kt);
    near(result.peak_stress_mpa, 50 * kt);
  });

  test('a plate under five hole widths wide is warned, a wider plate is not', () => {
    const narrow = ok({ shape: 'circle', semi_axis_a_mm: 10, load_angle_deg: 90, remote_stress_mpa: 100, plate_width_mm: 80 });
    near(narrow.result.width_ratio, 4);
    expect(narrow.warnings.join(' ')).toMatch(/infinite-plate assumption does not hold/);
    const wide = ok({ shape: 'circle', semi_axis_a_mm: 10, load_angle_deg: 90, remote_stress_mpa: 100, plate_width_mm: 200 });
    near(wide.result.width_ratio, 10);
    expect(wide.warnings.join(' ')).not.toMatch(/infinite-plate/);
  });

  test.each([
    ['an ellipse without semi_axis_b_mm', { shape: 'ellipse', semi_axis_a_mm: 10 }, /semi_axis_b_mm/],
    ['a circle with a different second axis', { shape: 'circle', semi_axis_a_mm: 10, semi_axis_b_mm: 5 }, /one radius/],
    ['a plate narrower than the hole', { shape: 'circle', semi_axis_a_mm: 10, plate_width_mm: 15 }, /must exceed the hole width/],
  ])('%s is refused', (_, extra, message) => {
    const reply = run({ load_angle_deg: 90, remote_stress_mpa: 100, ...extra });
    expect(reply.isError).toBe(true);
    expect(reply.content[0].text).toMatch(message);
  });

  test('gives no verdict and leaves the finite-width correction not established', () => {
    const envelope = ok({ shape: 'circle', semi_axis_a_mm: 10, load_angle_deg: 90, remote_stress_mpa: 100 });
    expect(JSON.stringify(envelope.result)).not.toMatch(/pass|fail/i);
    expect(envelope.validity_range.join(' ')).toMatch(/finite-width .*not established/i);
  });
});
