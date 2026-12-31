/**
 * hole_stress_concentration: tests specific to this tool. Shared checks run in mcp-server.test.js.
 *
 * Expected values are the published closed forms, not the tool's expression: Kirsch (1898) circle Kt = 3 and -1;
 * Inglis (1913) Kt = 1 + 2a/b at the end of the a-axis for load normal to it (a/b = 2 gives 5, a/b = 0.5 gives 2).
 * The golden cases are those of digitalmodel tests/structural/stress/test_hole_stress_concentration.py (#7641).
 */
const { RefusedInput } = require('../../mcp-server/tools/common');
const { renderReport } = require('../../scripts/mcp-report');
const { answer } = require('../../scripts/mcp/report-answer');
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

  const circle = { shape: 'circle', semi_axis_a_mm: 10, load_angle_deg: 90, remote_stress_mpa: 100 };
  const angles = [0, 1, 9, 45, 90, 135, 180];

  test('a circle filling the plate has zero net section at every load angle', () => {
    for (const load_angle_deg of angles) {
      const reply = run({ ...circle, load_angle_deg, semi_axis_a_mm: 12.5, plate_width_mm: 25 });
      expect(reply.isError).toBe(true);
      expect(reply.content[0].text).toMatch(/must exceed the hole width across the load \(25 mm\)/);
    }
  });

  test('d/W = 14/20 stays inside the Heywood range at every load angle', () => {
    for (const load_angle_deg of angles) {
      const { result, warnings } = ok({ ...circle, load_angle_deg, semi_axis_a_mm: 7, plate_width_mm: 20 });
      expect(warnings.join(' ')).not.toMatch(/Howland/);
      expect(result.hole_width_across_load_mm).toBe(14);
      near(result.kt_net_finite_width, 2.027);
      near(result.kt_finite_width, 2.027 / 0.3);
      near(result.peak_stress_finite_width_mpa, 2027 / 3);
    }
  });

  test('at 45° a circle with d/W = 7.07/10.1 keeps only the narrow-plate warning', () => {
    const args = { ...circle, semi_axis_a_mm: 3.535, load_angle_deg: 45 };
    const { result, warnings } = ok({ ...args, plate_width_mm: 10.1 });
    near(result.kt_finite_width, 2.027 / 0.3);
    expect(warnings).toEqual([expect.stringContaining('under 5')]);
    expect(ok({ ...args, plate_width_mm: 10.1 * (1 - 5e-10) }).warnings.join(' ')).not.toMatch(/Howland/);
    expect(ok({ ...args, plate_width_mm: 10.1 * (1 - 1e-8) }).warnings.join(' ')).toMatch(/Howland/);
  });

  test('the warning distinguishes 14/19.999 from the 0.7 boundary', () => {
    const { warnings } = ok({ ...circle, semi_axis_a_mm: 7, plate_width_mm: 19.999, load_angle_deg: 0 });
    expect(warnings.join(' ')).toContain('d/W is 0.700035');
    expect(warnings.join(' ')).toContain('above 0.7');
  });

  test('exactly five diameters never triggers the narrow-plate warning', () => {
    for (const load_angle_deg of angles) {
      const { result, warnings } = ok({ ...circle, load_angle_deg, plate_width_mm: 100 });
      expect(result.width_ratio).toBe(5);
      expect(warnings).toEqual([]);
    }
  });

  test.each([
    // Diameter = 2.24 mm. At 45°, the ellipse spans 2√((7² + 17²)/2) = 26 mm.
    ['circle', { semi_axis_a_mm: 1.12 }, 11.2],
    ['ellipse', { semi_axis_a_mm: 7, semi_axis_b_mm: 17 }, 130],
  ])('%s at 45° warns only below five hole widths beyond the tolerance', (shape, axes, width) => {
    const args = { shape, ...axes, load_angle_deg: 45, remote_stress_mpa: 100 };
    const { result, warnings } = ok({ ...args, plate_width_mm: width });
    near(result.width_ratio, 5);
    expect(warnings).toEqual([]);
    expect(ok({ ...args, plate_width_mm: width * (1 - 5e-10) }).warnings).toEqual([]);
    expect(ok({ ...args, plate_width_mm: width * (1 - 1e-8) }).warnings.join(' ')).toContain('under 5');
  });

  test('direct calls and MCP refuse missing or malformed inputs before arithmetic', () => {
    const bad = [true, false, null, NaN, Infinity, '10 mm', 'NaN', '', 'bad', '2026-12-30', 'PT1S', [null, null], { re: 1, im: 2 }];
    for (const key of Object.keys(tool.example)) {
      for (const value of [...bad, '10']) {
        expect(() => tool.compute({ ...tool.example, [key]: value })).toThrow(RefusedInput);
      }
      for (const value of bad) expect(run({ ...tool.example, [key]: value }).isError).toBe(true);
    }
    for (const key of [...tool.inputSchema.required, 'semi_axis_b_mm']) {
      const { [key]: omitted, ...args } = tool.example;
      expect(() => tool.compute(args)).toThrow(RefusedInput);
      expect(run(args).isError).toBe(true);
    }
  });

  test('MCP reads a plain-number text as that number (#925); direct calls do not', () => {
    const numeric = Object.keys(tool.example).filter(k => k !== 'shape');
    expect(numeric).toHaveLength(5);
    for (const key of numeric) {
      for (const value of [10, 400, -10]) {
        const text = run({ ...tool.example, [key]: ` ${value} ` });
        const number = run({ ...tool.example, [key]: value });
        expect(text.isError).toBe(number.isError);
        if (!number.isError) expect(text.structuredContent).toEqual(number.structuredContent);
      }
    }
    // a = 10 text gives the Inglis 1 + 2 x 10/10 = 3 and the number 10 in inputs.
    const { inputs, result } = ok({ ...tool.example, semi_axis_a_mm: '10' });
    expect(inputs.semi_axis_a_mm).toBe(10);
    near(result.kt, 3);
  });

  const lead = e => renderReport(JSON.stringify(e)).match(/<span class="lead">(.+?)<\/span>/)[1];
  const infinite = 'For an infinite plate, Kt is 3 and the peak edge stress is 300 MPa.';

  test('the executive summary pairs each gross Kt with its own peak', () => {
    const text = lead(ok({ ...circle, plate_width_mm: 40 }));
    expect(text).toContain(infinite);
    expect(text).toContain('The Heywood finite-width Kt is 4.25 and the peak edge stress is 425 MPa.');
    expect(text).toContain('2 hole widths wide');
  });

  test('the pre-#569 reply and current null fields both omit the finite-width sentence', () => {
    const saved = require('./fixtures/hole-stress-saved-before-569.json');
    expect(lead(saved)).toBe(infinite);
    expect(lead(ok(circle))).toBe(infinite);
    expect(lead(ok(tool.example))).toBe('For an infinite plate, Kt is 5 and the peak edge stress is 500 MPa. The plate is 10 hole widths wide.');
  });

  test('the report refuses invalid measurements and never prints a partial finite-width pair', () => {
    const e = ok({ ...circle, plate_width_mm: 40 });
    for (const key of ['kt', 'peak_stress_mpa', 'width_ratio', 'kt_finite_width', 'peak_stress_finite_width_mpa']) {
      for (const value of [true, NaN, 'bad', [null, null]]) {
        expect(() => answer({ ...e, result: { ...e.result, [key]: value } })).toThrow(/Input refused/);
      }
    }
    for (const key of ['kt_finite_width', 'peak_stress_finite_width_mpa']) {
      const { [key]: omitted, ...result } = e.result;
      expect(answer({ ...e, result })).not.toMatch(/Heywood|—/);
      expect(answer({ ...e, result: { ...result, [key]: null } })).not.toMatch(/Heywood|—/);
    }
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
    // a = b = 12.5 projects to 24.999999999999996 mm: a 3.6e-15 mm ligament is roundoff, not a net section.
    ['a round ellipse filling the plate at 45°', { shape: 'ellipse', semi_axis_a_mm: 12.5, semi_axis_b_mm: 12.5, load_angle_deg: 45, plate_width_mm: 25 }, /must exceed the hole width/],
    ['a round ellipse filling the plate at 135°', { shape: 'ellipse', semi_axis_a_mm: 12.5, semi_axis_b_mm: 12.5, load_angle_deg: 135, plate_width_mm: 25 }, /must exceed the hole width/],
    // 20 + 3.6e-15 is 20.000000000000004, one step above 20: without the guard gross Kt would be about 9e15.
    ['a circle one rounding step narrower than the plate', { shape: 'circle', semi_axis_a_mm: 10, plate_width_mm: 20 + 3.6e-15 }, /must exceed the hole width/],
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
