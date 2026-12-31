/**
 * plane_stress_state: tests specific to this tool. Shared checks run in mcp-server.test.js.
 *
 * Expected values are worked by hand from the two check cases of aceengineer-website #649 and from an independent
 * route: the eigenvalues of the 2x2 stress tensor and its rotation R S R^T, not the tool's Mohr's-circle expressions.
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');
const { ulp } = require('../../mcp-server/numeric');

describe('plane_stress_state', () => {
  const tool = TOOLS.find(t => t.name === 'plane_stress_state');
  const { call } = server();
  const run = args => call('plane_stress_state', args);
  const ok = args => run(args).structuredContent;
  const near = (actual, expected, tol = 1e-12) => expect(Math.abs(actual - expected)).toBeLessThanOrEqual(tol * Math.max(1, Math.abs(expected)));

  test('is listed and names its digitalmodel function', () => {
    expect(tool).toBeDefined();
    expect(tool.portedFrom).toEqual(['digitalmodel.structural.stress.plane_stress.plane_stress_state']);
  });

  test('check case 1 of #649: 100 and 50 MPa, no shear', () => {
    const { result, warnings } = ok({ sigma_x_mpa: 100, sigma_y_mpa: 50, tau_xy_mpa: 0 });
    near(result.sigma_1_mpa, 100);
    near(result.sigma_2_mpa, 50);
    near(result.max_in_plane_shear_mpa, 25);
    near(result.max_shear_overall_mpa, 50);
    near(result.von_mises_mpa, Math.sqrt(100 ** 2 - 100 * 50 + 50 ** 2));
    near(result.tresca_mpa, 100);
    expect(result.von_mises_utilisation).toBeNull();
    expect(warnings.join(' ')).toMatch(/largest shear overall acts out of plane/);
  });

  test('check case 2 of #649: 80, 20 and 40 MPa give principals 100 and 0 at 26.565 deg', () => {
    const { result, warnings } = ok({ sigma_x_mpa: 80, sigma_y_mpa: 20, tau_xy_mpa: 40 });
    near(result.sigma_1_mpa, 100);
    near(result.sigma_2_mpa, 0, 1e-12);
    near(result.principal_angle_deg, (0.5 * Math.atan(80 / 60) * 180) / Math.PI);
    near(result.von_mises_mpa, 100);
    expect(warnings.join(' ')).not.toMatch(/out of plane/);
  });

  // Independent route: the principal stresses are the eigenvalues of [[sx, t], [t, sy]] and the turned stresses
  // are R S R^T with R = [[cos θ, sin θ], [-sin θ, cos θ]].
  test.each([
    [150, -90, -70, -45],
    [-200, -80, 30, 120],
    [-20, 60, 25, 10],
    [0, 0, 60, 90],
  ])('σx %d, σy %d, τxy %d, θ %d agree with the tensor eigenvalues and rotation', (sx, sy, t, th) => {
    const { result } = ok({ sigma_x_mpa: sx, sigma_y_mpa: sy, tau_xy_mpa: t, element_angle_deg: th });
    const tr = sx + sy;
    const det = sx * sy - t * t;
    const disc = Math.sqrt(tr * tr / 4 - det);
    near(result.sigma_1_mpa, tr / 2 + disc, 1e-12);
    near(result.sigma_2_mpa, tr / 2 - disc, 1e-12);
    const c = Math.cos((th * Math.PI) / 180);
    const s = Math.sin((th * Math.PI) / 180);
    near(result.sigma_x_turned_mpa, c * c * sx + 2 * c * s * t + s * s * sy, 1e-12);
    near(result.sigma_y_turned_mpa, s * s * sx - 2 * c * s * t + c * c * sy, 1e-12);
    near(result.tau_turned_mpa, -c * s * sx + (c * c - s * s) * t + c * s * sy, 1e-12);
    // σ1 acts on the plane at θp: turning by θp gives zero shear and σ1 on the x face.
    const p = (result.principal_angle_deg * Math.PI) / 180;
    const cp = Math.cos(p);
    const sp = Math.sin(p);
    near(cp * cp * sx + 2 * cp * sp * t + sp * sp * sy, result.sigma_1_mpa, 1e-12);
  });

  test('equal biaxial tension: every direction principal, angle 0, warned', () => {
    const { result, warnings } = ok({ sigma_x_mpa: 120, sigma_y_mpa: 120, tau_xy_mpa: 0 });
    expect(result.principal_angle_deg).toBe(0);
    near(result.mohr_radius_mpa, 0);
    expect(warnings.join(' ')).toMatch(/every direction is principal/);
  });

  test.each([1, -1])('zero determinant with sign %i gives a zero principal and equal shear maxima', sign => {
    // 1.6, 6.4 and 25.6 differ by powers of two, even as binary doubles.
    const { result, warnings } = ok({ sigma_x_mpa: sign * 1.6, sigma_y_mpa: sign * 25.6, tau_xy_mpa: sign * 6.4 });
    expect(sign > 0 ? result.sigma_2_mpa : result.sigma_1_mpa).toBe(0);
    near(sign > 0 ? result.sigma_1_mpa : result.sigma_2_mpa, sign * 27.2);
    near(result.mohr_radius_mpa, 13.6);
    expect(result.max_in_plane_shear_mpa).toBe(result.max_shear_overall_mpa);
    expect(warnings.join(' ')).not.toMatch(/same sign/);
  });

  test('one step either side of zero determinant preserves the sign of the small principal', () => {
    const state = shear => ok({ sigma_x_mpa: 1.6, sigma_y_mpa: 25.6, tau_xy_mpa: shear });
    const below = state(6.4 - ulp(6.4));
    const above = state(6.4 + ulp(6.4));
    expect(below.result.sigma_2_mpa).toBeGreaterThan(0);
    expect(above.result.sigma_2_mpa).toBeLessThan(0);
    expect(below.warnings.join(' ')).toMatch(/same sign/);
    expect(above.warnings.join(' ')).not.toMatch(/same sign/);
  });

  test('a rounded product of one can hide a nonzero determinant', () => {
    const e = Number.EPSILON;
    // (1 + e)(1 - e) - 1 = -e². The large principal rounds to 2.
    const { result } = ok({ sigma_x_mpa: 1 + e, sigma_y_mpa: 1 - e, tau_xy_mpa: 1 });
    expect(result.sigma_2_mpa).toBe(-e * e / 2);
  });

  test('a diagonal tensor keeps its smallest representable stress', () => {
    const { result } = ok({ sigma_x_mpa: 10000, sigma_y_mpa: Number.MIN_VALUE, tau_xy_mpa: 0 });
    expect(result.sigma_2_mpa).toBe(Number.MIN_VALUE);
  });

  const cutoff = 1e-10;
  test.each([cutoff, cutoff - ulp(cutoff), -cutoff, -cutoff + ulp(cutoff)])(
    'equal normal stresses with shear %p MPa determine a direction', shear => {
      const { result, warnings } = ok({ sigma_x_mpa: 100, sigma_y_mpa: 100, tau_xy_mpa: shear });
      expect(result.principal_angle_deg).toBe(Math.sign(shear) * 45);
      expect(warnings.join(' ')).not.toMatch(/every direction/);
    },
  );

  // JSON carries missing and masked values as omissions or null, dates and durations as text.
  // The server reads plain numeric text as a number (mcp-server/coerce.js, #925); text that is not a plain number
  // stays refused. compute() itself takes JSON numbers only, so it refuses '20' too.
  test.each(Object.keys(tool.example))('%s requires a finite number in both compute and the server', field => {
    for (const value of [null, true, false, NaN, Infinity, -Infinity, '1e', 'about 20', '', 'NaN', 'Infinity',
      '2026-12-26', '12:30', 'P1D', { re: 1, im: 2 }, { masked: true }, [1], 10001]) {
      const args = { ...tool.example, [field]: value };
      expect([field, value, run(args).isError]).toEqual([field, value, true]);
      expect(() => tool.compute(args)).toThrow(field);
    }
    expect(() => tool.compute({ ...tool.example, [field]: '20' })).toThrow(field);
  });

  test('the server reads a stress sent as plain text as its number and says so', () => {
    const out = run({ sigma_x_mpa: 80, sigma_y_mpa: '20', tau_xy_mpa: 40 });
    expect(out.isError).toBeFalsy();
    near(out.structuredContent.result.sigma_1_mpa, 100);
    near(out.structuredContent.result.sigma_2_mpa, 0);
    expect(out._meta['com.aceengineer/text_read_as_values']).toEqual(['sigma_y_mpa']);
  });

  test.each(tool.inputSchema.required)('missing %s is refused by name', field => {
    const args = { ...tool.example };
    delete args[field];
    expect(run(args).isError).toBe(true);
    expect(() => tool.compute(args)).toThrow(field);
  });

  test('the allowable gives utilisation only, never a verdict', () => {
    const { result } = ok({ sigma_x_mpa: 80, sigma_y_mpa: 20, tau_xy_mpa: 40, allowable_mpa: 50 });
    near(result.von_mises_utilisation, 2);
    near(result.tresca_utilisation, 2);
    expect(JSON.stringify(result)).not.toMatch(/PASS|FAIL/);
  });

  test('the engine warnings reach the caller', () => {
    expect(ok(tool.example).warnings.join(' ')).toMatch(/does not hold for thick walls/);
  });
});
