/**
 * hole_stress_concentration: tests specific to this tool. Shared checks run in mcp-server.test.js.
 *
 * Expected values are the published closed forms, not the tool's expression: Kirsch (1898) circle Kt = 3 and -1;
 * Inglis (1913) Kt = 1 + 2a/b at the end of the a-axis for load normal to it (a/b = 2 gives 5, a/b = 0.5 gives 2).
 * The golden cases are those of digitalmodel tests/structural/stress/test_hole_stress_concentration.py (#7641).
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');
const { answer } = require('../../scripts/mcp/report-answer');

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
  ])('Inglis %s', (_, a, b, angle, kt) => {
    const { result } = ok({ shape: 'ellipse', semi_axis_a_mm: a, semi_axis_b_mm: b, load_angle_deg: angle, remote_stress_mpa: 50 });
    near(result.kt, 1 + 2 * (angle === 90 ? a / b : b / a));
    near(result.kt, kt);
    near(result.peak_stress_mpa, 50 * kt);
  });

  test('a plate under five hole widths wide is warned, a wider plate is not', () => {
    const narrow = ok({ shape: 'circle', semi_axis_a_mm: 10, load_angle_deg: 90, remote_stress_mpa: 100, plate_width_mm: 80 });
    near(narrow.result.width_ratio, 4);
    expect(narrow.warnings.join(' ')).toMatch(/kt is the infinite-plate value; the Heywood finite-width value is kt_finite_width/);
    const wide = ok({ shape: 'circle', semi_axis_a_mm: 10, load_angle_deg: 90, remote_stress_mpa: 100, plate_width_mm: 200 });
    near(wide.result.width_ratio, 10);
    expect(wide.warnings.join(' ')).not.toMatch(/infinite-plate/);
    const ellipse = ok({ shape: 'ellipse', semi_axis_a_mm: 20, semi_axis_b_mm: 10, load_angle_deg: 90, remote_stress_mpa: 10, plate_width_mm: 80 });
    near(ellipse.result.peak_stress_mpa, 50);
    expect(ellipse.warnings.join(' ')).toMatch(/this tool does not calculate.*finite-width correction.*separate analysis/i);
  });

  test.each([[100, 3.14, 314], [40, 4.25, 425]])('report separates both peaks for a %i mm plate', (width, kt, peak) => {
    const inputs = { shape: 'circle', semi_axis_a_mm: 10, load_angle_deg: 90, remote_stress_mpa: 100, plate_width_mm: width };
    const summary = answer(ok(inputs));
    expect(summary).toMatch(/infinite plate.*Kt is 3 .*peak edge stress is 300 MPa/i);
    expect(summary).toContain(`Heywood finite-width Kt is ${kt} and the peak edge stress is ${peak} MPa`);
  });

  test('a circular hole has its exact diameter even under oblique loading', () => {
    const { result } = ok({ shape: 'circle', semi_axis_a_mm: 10, load_angle_deg: 10, remote_stress_mpa: 100, plate_width_mm: 20.001 });
    expect(result.hole_width_across_load_mm).toBe(20);
  });

  // Heywood (1952) fit as given by the HK PolyU AAE Virtual Lab page "Stress concentration", item 3 "Finite width":
  // Kt,net = 2 + (1 - d/W)^3 and Kt = Kt,net / (1 - d/W). At d/W = 0.5: Kt,net = 2.125, Kt = 4.25 (digitalmodel #7691).
  test('a circle in a finite plate gives the Heywood finite-width Kt beside the infinite-plate kt', () => {
    const { result, warnings } = ok({ shape: 'circle', semi_axis_a_mm: 10, load_angle_deg: 90, remote_stress_mpa: 100, plate_width_mm: 40 });
    near(result.kt, 3);
    near(result.kt_net_finite_width, 2.125);
    near(result.kt_finite_width, 4.25);
    near(result.peak_stress_finite_width_mpa, 425);
    expect(warnings.join(' ')).not.toMatch(/above 0\.7/);
  });

  test('d/W above 0.7 is warned as outside the stated agreement of the Heywood fit', () => {
    const { result, warnings } = ok({ shape: 'circle', semi_axis_a_mm: 10, load_angle_deg: 90, remote_stress_mpa: 100, plate_width_mm: 25 });
    near(result.kt_net_finite_width, 2 + 0.2 ** 3);
    near(result.kt_finite_width, (2 + 0.2 ** 3) / 0.2);
    expect(warnings.join(' ')).toMatch(/d\/W is 0\.8, above 0\.7/);
  });

  test('no finite-width Kt without a plate width or for an ellipse', () => {
    const free = ok({ shape: 'circle', semi_axis_a_mm: 10, load_angle_deg: 90, remote_stress_mpa: 100 }).result;
    const ellipse = ok({ shape: 'ellipse', semi_axis_a_mm: 20, semi_axis_b_mm: 10, load_angle_deg: 90, remote_stress_mpa: 100, plate_width_mm: 400 }).result;
    for (const r of [free, ellipse]) {
      expect(r.kt_finite_width).toBeNull();
      expect(r.kt_net_finite_width).toBeNull();
      expect(r.peak_stress_finite_width_mpa).toBeNull();
    }
  });

  test.each([
    ['an ellipse without semi_axis_b_mm', { shape: 'ellipse', semi_axis_a_mm: 10 }, /semi_axis_b_mm/],
    ['a circle with a different second axis', { shape: 'circle', semi_axis_a_mm: 10, semi_axis_b_mm: 5 }, /one radius/],
    ['a plate narrower than the hole', { shape: 'circle', semi_axis_a_mm: 10, plate_width_mm: 15 }, /must exceed the hole width/],
    ['a 20 mm circle filling the plate at 10°', { shape: 'circle', semi_axis_a_mm: 10, load_angle_deg: 10, plate_width_mm: 20 }, /must exceed the hole width/],
    ['a 25 mm circle filling the plate at 45°', { shape: 'circle', semi_axis_a_mm: 12.5, load_angle_deg: 45, remote_stress_mpa: 10, plate_width_mm: 25 }, /must exceed the hole width/],
    // At 45° the projected width is 2 sqrt((7² + 1²) / 2) = 10 mm.
    ['an ellipse filling the plate at 45°', { shape: 'ellipse', semi_axis_a_mm: 7, semi_axis_b_mm: 1, load_angle_deg: 45, remote_stress_mpa: 10, plate_width_mm: 10 }, /must exceed the hole width/],
  ])('%s is refused', (_, extra, message) => {
    const reply = run({ load_angle_deg: 90, remote_stress_mpa: 100, ...extra });
    expect(reply.isError).toBe(true);
    expect(reply.content[0].text).toMatch(message);
  });

  test('gives no verdict and identifies the elliptical correction as a tool limitation', () => {
    const envelope = ok({ shape: 'circle', semi_axis_a_mm: 10, load_angle_deg: 90, remote_stress_mpa: 100 });
    expect(JSON.stringify(envelope.result)).not.toMatch(/pass|fail/i);
    expect(envelope.validity_range.join(' ')).toMatch(/this tool does not calculate.*finite-width correction.*elliptical holes.*separate analysis/i);
  });
});
