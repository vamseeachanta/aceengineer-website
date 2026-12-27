/**
 * pipe_embedment: tests specific to this tool. Shared checks run in mcp-server.test.js.
 *
 * Expected values are independent of the tool: digitalmodel tests/geotechnical/test_pipe_embedment_7322.py and
 * test_pipe_touchdown_7322.py pin them from groundhog 0.15.0 (embedment_undrained_method2, embedment_drained with
 * Vesic N_gamma, lay_touchdown_factor) with roots by scipy brentq, a second implementation of the same equations.
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');

const SOFT_CLAY = {
  diameter_m: 0.5, submerged_weight_kn_per_m: 2, gamma_submerged_kn_per_m3: 6,
  drainage: 'undrained', su_mudline_kpa: 1, su_gradient_kpa_per_m: 1.5,
};
const SAND = { diameter_m: 0.5, submerged_weight_kn_per_m: 15, gamma_submerged_kn_per_m3: 10, drainage: 'drained', friction_angle_deg: 35 };

describe('pipe_embedment', () => {
  const tool = TOOLS.find(t => t.name === 'pipe_embedment');
  const { call } = server();
  const run = args => call('pipe_embedment', args);
  const ok = args => run(args).structuredContent;
  const rel = (actual, expected, tol) => expect(Math.abs(actual - expected)).toBeLessThanOrEqual(tol * Math.abs(expected));

  test('is listed', () => {
    expect(tool).toBeDefined();
  });

  test('undrained soft clay agrees with the groundhog evaluation', () => {
    const { result } = ok(SOFT_CLAY);
    rel(result.static_embedment_m, 0.056732726899745387, 1e-7);
    rel(result.static_z_over_d, 0.11346545379949077, 1e-7);
    rel(result.static_resistance_kn_per_m, 2, 1e-9);
    expect(result.as_laid_embedment_m).toBeNull();
    expect(result.lay_factor).toBeNull();
  });

  test('drained sand agrees with the groundhog evaluation', () => {
    const { result } = ok(SAND);
    rel(result.static_embedment_m, 0.033472039820880005, 1e-7);
    rel(result.static_resistance_kn_per_m, 15, 1e-9);
  });

  test('touchdown on soft clay agrees with the groundhog evaluation', () => {
    const { result } = ok({ ...SOFT_CLAY, bending_stiffness_knm2: 30000, lay_tension_kn: 200 });
    rel(result.static_embedment_m, 0.05673272689974538, 1e-9);
    rel(result.as_laid_embedment_m, 0.12239491216278317, 1e-9);
    rel(result.lay_factor, 1.416477859636958, 1e-9);
    rel(result.as_laid_resistance_kn_per_m, 2.832955719273916, 1e-9);
    // (3 sqrt(EI) W)^(2/3) = (3 x sqrt(30000) x 2)^(2/3)
    rel(result.minimum_lay_tension_kn, (6 * Math.sqrt(30000)) ** (2 / 3), 1e-12);
  });

  test('the exact minimum tension is excluded even when the fractional power rounds down', () => {
    // T0³ = 9 EI W² = 11,390,625.
    const args = { ...SOFT_CLAY, submerged_weight_kn_per_m: 3, su_mudline_kpa: 4, bending_stiffness_knm2: 140625 };
    const reply = run({ ...args, lay_tension_kn: 225 });
    expect(reply.isError).toBe(true);
    expect(reply.content[0].text).toMatch(/not above the minimum 225/);
    expect(ok({ ...args, lay_tension_kn: 225.001 }).result.minimum_lay_tension_kn).toBeCloseTo(225, 10);
  });

  test.each([
    ['a weight beyond the undrained method limit D/2', { ...SOFT_CLAY, submerged_weight_kn_per_m: 50 }, /not established/],
    ['a lay tension below the minimum of the lay-factor form', { ...SOFT_CLAY, bending_stiffness_knm2: 30000, lay_tension_kn: 100 },
      /not above the minimum 102\.6/],
    ['touchdown beyond the method limit', { ...SOFT_CLAY, submerged_weight_kn_per_m: 4, bending_stiffness_knm2: 30000, lay_tension_kn: 170 },
      /not established/],
    ['undrained without the strength gradient', { ...SOFT_CLAY, su_gradient_kpa_per_m: undefined }, /su_gradient_kpa_per_m/],
    ['drained with a clay strength', { ...SAND, su_mudline_kpa: 5 }, /su_mudline_kpa/],
    ['drained without a friction angle', { ...SAND, friction_angle_deg: undefined }, /friction_angle_deg/],
    ['bending stiffness without lay tension', { ...SOFT_CLAY, bending_stiffness_knm2: 30000 }, /lay_tension_kn/],
  ])('%s is refused', (_, args, message) => {
    const reply = run(JSON.parse(JSON.stringify(args)));
    expect(reply.isError).toBe(true);
    expect(reply.content[0].text).toMatch(message);
  });

  test('the edition and clause are reported as not established and no verdict is given', () => {
    const envelope = ok(SOFT_CLAY);
    expect(envelope.method.edition_basis).toMatch(/not established/);
    expect(JSON.stringify(envelope.result)).not.toMatch(/pass|fail/i);
  });
});
