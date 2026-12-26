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

  // Window of digitalmodel #7464 / #7981: k_lay >= 1 at the static embedment but < 1 at D/2. The form is 1 where
  // T0 = sqrt(EI Qv(z)/z): at z = D/2, sqrt(30000 x 4.352270646743702 / 0.25) = 722.684 kN; at the static
  // z 0.0567327 m, sqrt(30000 x 2 / 0.0567327) = 1028.392 kN. Expected roots: own transcription (acos segment form,
  // scipy brentq to 1e-16), independent of the tool.
  test.each([
    [723, 0.06648458856367129, 1.0658817106503873],
    [875.538, 0.0609547447459198, 1.0288401074891786],
    [900, 0.06020509906184677, 1.0237576161315878],
    [1028, 0.05674230246406683, 1.000066030300923],
  ])('touchdown at T0 %p kN in the window where k_lay < 1 only below the root gives a value', (t0, z, kLay) => {
    const reply = run({ ...SOFT_CLAY, bending_stiffness_knm2: 30000, lay_tension_kn: t0 });
    expect(reply.isError).toBe(false);
    const { result } = reply.structuredContent;
    rel(result.as_laid_embedment_m, z, 1e-9);
    rel(result.lay_factor, kLay, 1e-9);
    rel(result.as_laid_resistance_kn_per_m, kLay * 2, 1e-9);
    expect(result.lay_factor).toBeGreaterThanOrEqual(1);
  });

  test('k_lay below 1 at the static embedment is refused, naming that embedment', () => {
    // form at z 0.0567327 m with T0 1029 kN: 0.6 + 0.4 (30000 x 2 / 0.0567327 / 1029^2)^0.25 = 0.99988
    const reply = run({ ...SOFT_CLAY, bending_stiffness_knm2: 30000, lay_tension_kn: 1029 });
    expect(reply.isError).toBe(true);
    expect(reply.content[0].text).toMatch(/the form gives 0\.9999 < 1 at the static embedment z = 0\.0567327 m/);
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

  // Accepted domain: finite JSON numbers within the schema bounds in every numeric field, drainage one of its two
  // texts. JSON has no NumPy, datetime, timedelta, complex or masked values; their nearest JSON forms are below.
  const TOUCHDOWN = { ...SOFT_CLAY, bending_stiffness_knm2: 30000, lay_tension_kn: 900 };
  const NOT_NUMBERS = [true, false, null, NaN, Infinity, -Infinity, '2026-12-25', '12:30:00', 'P1D', 'NaN', '1e', '2 kN',
    { re: 1, im: 2 }, [2], {}];
  const fieldsAndValues = Object.keys(TOUCHDOWN).flatMap(field => NOT_NUMBERS.map(v => [field, v]));
  test.each(fieldsAndValues)('%s = %p is refused, through the server and by compute', (field, value) => {
    const args = { ...TOUCHDOWN, [field]: value };
    const reply = run(args);
    expect(reply.isError).toBe(true);
    expect(reply.content[0].text).toContain(field);
    expect(() => tool.compute(args)).toThrow(field);
  });

  test.each(Object.keys(TOUCHDOWN))('a missing %s is refused, naming it', field => {
    const args = { ...TOUCHDOWN };
    delete args[field];
    const reply = run(args);
    expect(reply.isError).toBe(true);
    expect(reply.content[0].text).toContain(field);
    expect(() => tool.compute(args)).toThrow(field);
  });

  test('the edition and clause are reported as not established and no verdict is given', () => {
    const envelope = ok(SOFT_CLAY);
    expect(envelope.method.edition_basis).toMatch(/not established/);
    expect(JSON.stringify(envelope.result)).not.toMatch(/pass|fail/i);
  });
});
