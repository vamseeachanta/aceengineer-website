/**
 * plane_stress_state: tests specific to this tool. Shared checks run in mcp-server.test.js.
 *
 * Expected values are worked by hand from the two check cases of aceengineer-website #649 and from an independent
 * route: the eigenvalues of the 2x2 stress tensor and its rotation R S R^T, not the tool's Mohr's-circle expressions.
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');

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
