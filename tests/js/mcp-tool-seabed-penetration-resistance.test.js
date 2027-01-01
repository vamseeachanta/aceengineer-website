/**
 * seabed_penetration_resistance: tests specific to this tool. Shared checks run in mcp-server.test.js.
 *
 * Expected values are worked by hand from Randolph and Quiggin (2009), OMAE2009-79259, Eqs (1), (3) and (4),
 * and the paper's normalised secant stiffness check on p. 5: Kmax = 200 gives 167, 100 and 40 at
 * z/D = 0.001, 0.005 and 0.02 (digitalmodel tests/geotechnical/test_seabed_nonlinear_soil_7322.py).
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');

const SOFT_CLAY = {
  pipe_penetration_m: 0.05, contact_diameter_m: 0.5, su_mudline_kpa: 1, su_gradient_kpa_per_m: 1.5,
  bearing_a: 6, bearing_b: 0.25, k_max: 200,
};

describe('seabed_penetration_resistance', () => {
  const tool = TOOLS.find(t => t.name === 'seabed_penetration_resistance');
  const { call } = server();
  const run = args => call('seabed_penetration_resistance', args);
  const ok = args => run(args).structuredContent;
  const rel = (actual, expected, tol) => expect(Math.abs(actual - expected)).toBeLessThanOrEqual(tol * Math.abs(expected));

  test('is listed', () => {
    expect(tool).toBeDefined();
  });

  test('the example agrees with the hand calculation at the branch edge z/D = 0.1', () => {
    const { result } = ok(SOFT_CLAY);
    const nc = 6 * 0.1 ** 0.25; // 3.374048
    const pu = nc * (1 + 1.5 * 0.05) * 0.5; // 1.813551 kN/m
    rel(result.bearing_factor, nc, 1e-14);
    rel(result.ultimate_resistance_kn_per_m, pu, 1e-14);
    rel(result.resistance_kn_per_m, (20 / 21) * pu, 1e-14); // zeta = 0.05 x 200 / 0.5 = 20
    rel(result.secant_stiffness_kpa, ((20 / 21) * pu) / 0.05, 1e-14);
  });

  test('the shallow branch is Nc(0.1) (10 z/D)^0.5', () => {
    const { result } = ok({ ...SOFT_CLAY, pipe_penetration_m: 0.0125 }); // z/D = 0.025
    rel(result.bearing_factor, 6 * 0.1 ** 0.25 * 0.5, 1e-14);
  });

  // Second reader, round 3: the published input description gave Nc = a (z/D)^b with no depth range; at z/D = 0.025
  // that reads Nc = 6 x 0.025^0.25 = 2.385812, 41.4 % above the tool's 6 x 0.1^0.25 x 0.5 = 1.687024.
  test('the bearing-factor input descriptions state both depth branches and no default', () => {
    const { a, b } = { a: tool.inputSchema.properties.bearing_a.description, b: tool.inputSchema.properties.bearing_b.description };
    expect(a).toMatch(/Nc = a \(z\/D\)\^b for z\/D >= 0\.1/);
    expect(a).toMatch(/a 0\.1\^b \(10 z\/D\)\^0\.5 below/);
    expect(`${a} ${b}`).toMatch(/no default/);
    expect(b).not.toMatch(/Nc = a \(z\/D\)\^b(?! for)/);
  });

  // Second reader, round 6: the same point cited mcp-server/catalogue.json. The published catalogue must carry
  // both branches too, so a stale catalogue cannot reintroduce the unqualified formula.
  test('the published catalogue states both bearing-factor branches', () => {
    const catalogue = require('../../mcp-server/catalogue.json');
    const entry = catalogue.tools.find(t => t.name === 'seabed_penetration_resistance');
    const a = entry.inputs.find(i => i.name === 'bearing_a').description;
    expect(a).toMatch(/Nc = a \(z\/D\)\^b for z\/D >= 0\.1/);
    expect(a).toMatch(/a 0\.1\^b \(10 z\/D\)\^0\.5 below/);
  });

  test.each([[0.001, 167], [0.005, 100], [0.02, 40]])(
    'the normalised secant stiffness at z/D %s matches the paper value %s',
    (zOverD, published) => {
      const d = 0.5;
      const { result } = ok({ ...SOFT_CLAY, pipe_penetration_m: zOverD * d });
      const normalised = result.secant_stiffness_kpa / (result.ultimate_resistance_kn_per_m / d);
      expect(Math.abs(normalised - published)).toBeLessThanOrEqual(0.5);
      rel(normalised, 200 / (1 + 200 * zOverD), 1e-12);
    },
  );

  test('the resistance and secant stiffness are 0 at the mudline', () => {
    const { result } = ok({ ...SOFT_CLAY, pipe_penetration_m: 0 });
    expect(result.resistance_kn_per_m).toBe(0);
    expect(result.secant_stiffness_kpa).toBe(0);
  });

  test.each([
    ['a zero strength profile', { ...SOFT_CLAY, su_mudline_kpa: 0, su_gradient_kpa_per_m: 0 }, /cannot both be 0/],
    ['no Kmax', { ...SOFT_CLAY, k_max: undefined }, /k_max/],
    ['a diameter in millimetres', { ...SOFT_CLAY, contact_diameter_m: 500 }, /contact_diameter_m: must be at most 2/],
    ['a zero exponent b', { ...SOFT_CLAY, bearing_b: 0 }, /bearing_b/],
  ])('%s is refused', (_, args, message) => {
    const reply = run(JSON.parse(JSON.stringify(args)));
    expect(reply.isError).toBe(true);
    expect(reply.content[0].text).toMatch(message);
  });

  test('no verdict is given and the uplift modes are excluded', () => {
    const envelope = ok(SOFT_CLAY);
    expect(JSON.stringify(envelope.result)).not.toMatch(/pass|fail/i);
    expect(envelope.assumptions.join(' ')).toMatch(/uplift, suction decay, repenetration/);
  });
});
