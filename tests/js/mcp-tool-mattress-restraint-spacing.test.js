/**
 * mattress_restraint_spacing: tests specific to this tool. Shared checks run in mcp-server.test.js.
 * Expected values are the hand checks of aceengineer-website #684 and its 10:09Z follow-up, not the tool.
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');
const { answer } = require('../../scripts/mcp/report-answer');

const BASE = {
  line_h_n_per_m: 400,
  line_lift_n_per_m: 200,
  line_w_n_per_m: 500,
  line_mu: 0.5,
  mat_w_kn: 50,
  mat_h_kn: 0,
  mat_lift_kn: 0,
  mat_mu: 0.5,
  safety_factor: 1.5,
};

describe('mattress_restraint_spacing', () => {
  const tool = () => TOOLS.find(t => t.name === 'mattress_restraint_spacing');

  test('returns the two check cases of #684', () => {
    const { call } = server();
    // 400 - 0.5 x (500 - 200) = 250 N/m; 0.5 x 50 = 25 kN; 25,000 / (1.5 x 250) = 66.7 m.
    const one = call('mattress_restraint_spacing', BASE).structuredContent.result;
    expect(one.unrestrained_line_load_n_per_m).toBeCloseTo(250, 9);
    expect(one.mattress_restraint_kn).toBeCloseTo(25, 9);
    expect(one.max_spacing_m).toBeCloseTo(200 / 3, 9);
    // 0.5 x (50 - 10) - 5 = 15 kN; 15,000 / (1.5 x 250) = 40.0 m.
    const two = call('mattress_restraint_spacing',
      { ...BASE, mat_h_kn: 5, mat_lift_kn: 10 }).structuredContent.result;
    expect(two.mattress_restraint_kn).toBeCloseTo(15, 9);
    expect(two.max_spacing_m).toBeCloseTo(40, 9);
  });

  test('carries the net line uplift on the mattress (follow-up of #684)', () => {
    // p = 2500 - 500 = 2000 N/m; N = 50 - 2 x 40 = -30 kN; s_max = 25,000 / (1.5 x 400 + 0.5 x 2000) = 15.625 m.
    const env = server().call('mattress_restraint_spacing',
      { ...BASE, line_lift_n_per_m: 2500, spacing_m: 40 }).structuredContent;
    expect(env.result.mattress_normal_force_kn).toBeCloseTo(-30, 9);
    expect(env.result.max_spacing_m).toBeCloseTo(15.625, 9);
    expect(env.result.uplift_spacing_limit_m).toBeCloseTo(25, 9);
    expect(env.result.pass_fail).toBe('FAIL');
    expect(env.warnings.join(' ')).toMatch(/mattress lifts off/);
  });

  test('reports lift-off from the mattress load without blaming the line', () => {
    const env = server().call('mattress_restraint_spacing',
      { ...BASE, line_lift_n_per_m: 0, mat_lift_kn: 60, spacing_m: 10 }).structuredContent;
    expect(env.result).toMatchObject({
      transferred_line_uplift_n_per_m: 0, mattress_normal_force_kn: -10, pass_fail: 'FAIL',
    });
    expect(answer(env)).toContain('the mattress lifts off (normal force -10 kN)');
    expect(env.warnings.join(' ')).not.toContain('transferred line uplift');
  });

  test('names the cable checks it does not make and the scope of the screen', () => {
    const env = server().call('mattress_restraint_spacing', { ...BASE, line_type: 'cable' }).structuredContent;
    expect(env.warnings.join(' ')).toMatch(/tension and bend radius are separate checks/);
    expect(env.warnings.join(' ')).toMatch(/pull-out from under the mattress/);
    expect(tool().portedFrom).toEqual(['digitalmodel.subsea.pipeline.mattress_restraint.mattress_restraint_spacing']);
  });
});

describe('mattress_restraint_spacing after the Codex review of #686', () => {
  test('checks mattress sliding under line uplift when the line holds its own horizontal load', () => {
    // H_l = 0, p = 2500 - 500 = 2000 N/m; at 24 m N = 50 - 48 = 2 kN, friction 1 kN < 5 kN own load.
    // Limit 0.5 (50 - 2 s) - 5 = 0  ->  s = 20 m; utilisation 24 / 20 = 1.2.
    const args = { ...BASE, line_h_n_per_m: 0, line_lift_n_per_m: 2500, mat_h_kn: 5, spacing_m: 24 };
    const { result: r, method } = server().call('mattress_restraint_spacing', args).structuredContent;
    expect(method.description).toContain('s_max = 1000 R / (SF q + mu_m p)');
    expect(method.description).toContain('N = W_m - L_m - p s / 1000');
    expect(r.max_spacing_m).toBeCloseTo(20, 9);
    expect(r.utilisation).toBeCloseTo(1.2, 9);
    expect(r.pass_fail).toBe('FAIL');
  });

  test('withholds a pass when the mattress weight looks like N, not kN', () => {
    const env = server().call('mattress_restraint_spacing', { ...BASE, mat_w_kn: 50000, spacing_m: 100 }).structuredContent;
    expect(env.result.pass_fail).toEqual(expect.any(String));
    expect(env.result.pass_fail).not.toBe('PASS');
  });
});

describe('mattress_restraint_spacing, uplift only with zero mattress friction (digitalmodel #9054)', () => {
  test('the lift-off spacing governs when no horizontal load acts and the mattress has no friction', () => {
    // p = 2000 N/m; lift-off at 50 x 1000 / 2000 = 25 m; at 10 m N = 30 kN, utilisation 0.4.
    const args = { ...BASE, line_h_n_per_m: 0, line_lift_n_per_m: 2500, mat_mu: 0, spacing_m: 10 };
    const { result: r, method } = server().call('mattress_restraint_spacing', args).structuredContent;
    expect(method.description).toContain('q = H_m = mu_m = 0');
    expect(method.description).toContain('p > 0');
    expect(method.description).toContain('s_max = 1000 (W_m - L_m) / p');
    expect(r.max_spacing_m).toBeCloseTo(25, 9);
    expect(r.utilisation).toBeCloseTo(0.4, 9);
    expect(r.pass_fail).toBe('PASS');
    const limit = server().call('mattress_restraint_spacing', { ...args, spacing_m: 25 }).structuredContent;
    expect(limit.result).toMatchObject({ mattress_normal_force_kn: 0, utilisation: 1, pass_fail: 'FAIL' });
    expect(limit.warnings.join(' ')).toContain('zero normal force');
    expect(server().call('mattress_restraint_spacing', { ...args, spacing_m: 30 }).structuredContent.result.pass_fail).toBe('FAIL');
    // Its own horizontal load and no friction: it slides.
    expect(server().call('mattress_restraint_spacing', { ...args, mat_h_kn: 1 }).structuredContent.result.pass_fail).toBe('FAIL');
  });
});
