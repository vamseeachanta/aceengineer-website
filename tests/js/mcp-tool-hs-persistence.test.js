/**
 * hs_persistence: tests specific to this tool. Shared checks run in mcp-server.test.js.
 *
 * Expected values are the golden cases of digitalmodel issue 7835, computed from the legacy operability workbook's
 * own formulas with synthetic inputs (not from this tool and not from digitalmodel). The issue tolerance is relative
 * 1e-6 on every output. Assumed workbook variant: P = F(h_t), tau_l = P/(1 - P) A (-ln(1 - P))^(-beta) / 24 days,
 * A = 35 / sqrt(C), beta = 0.6 C^0.287, C = Gamma(1 + 1/k)^k; P(tau < x tau_l) = 1 - exp(-C_l x^alpha_l).
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');

const CASES = [
  { args: { k: 1.8, lam_m: 2.0, h_t_m: 2.5 }, p: 0.77559454, tau: 4.46491738, cdf: [0.6908663, 0.79196677, 0.84449843] },
  { args: { k: 1.5, lam_m: 1.2, h_t_m: 1.5 }, p: 0.75279628, tau: 3.95680489, cdf: [0.74722333, 0.82705794, 0.86783266] },
  { args: { k: 2.2, lam_m: 3.0, h_t_m: 4.0 }, p: 0.84787681, tau: 6.53544658, cdf: [0.63298934, 0.75739046, 0.82337206] },
];

describe('hs_persistence', () => {
  const tool = TOOLS.find(t => t.name === 'hs_persistence');
  const { call } = server();
  const run = args => call('hs_persistence', args);
  const ok = args => run(args).structuredContent;
  const rel = (actual, expected, tol = 1e-6) => expect(Math.abs(actual - expected)).toBeLessThanOrEqual(tol * Math.abs(expected));

  test('the tool is listed, ports the digitalmodel screen, and its example is golden case 1 of issue 7835', () => {
    expect(tool).toBeDefined();
    expect(tool.portedFrom).toEqual(['digitalmodel.weather_window.persistence.hs_persistence']);
    expect(tool.example).toEqual(CASES[0].args);
  });

  test.each(CASES.map((c, i) => [i + 1, c]))('golden case %i: P_below, mean calm duration and CDF at x = 0.5, 1, 1.5', (_, c) => {
    const { result: r } = ok(c.args);
    rel(r.P_below, c.p);
    rel(r.tau_calm_mean_days, c.tau);
    expect(r.x).toEqual([0.5, 1, 1.5]);
    c.cdf.forEach((v, i) => rel(r.calm_duration_cdf[i], v));
    // Identity tau_g = tau_l (1 - P)/P (digitalmodel; the workbook does not show it).
    rel(r.tau_storm_mean_days, (r.tau_calm_mean_days * (1 - r.P_below)) / r.P_below, 1e-12);
  });

  test('requested x values are returned in order, and x = 0 gives a CDF of 0', () => {
    const { result: r } = ok({ ...CASES[0].args, x: [0, 1, 2] });
    expect(r.x).toEqual([0, 1, 2]);
    expect(r.calm_duration_cdf[0]).toBe(0);
    rel(r.calm_duration_cdf[1], 0.79196677);
    expect(r.calm_duration_cdf[2]).toBeGreaterThan(r.calm_duration_cdf[1]);
  });

  test('the response identifies the assumed workbook basis and warns about the published alternative', () => {
    const { method, warnings, result } = ok({ k: 2, lam_m: 2, h_t_m: 2 });
    expect(method.description).toMatch(/assumed workbook variant.*C = Gamma/i);
    expect(warnings.join(' ')).toMatch(/EquiMar Appendix B\.1 uses k.*A and beta/i);
    // At z = 1 the workbook uses C = pi/4, while the zero-location alternative uses k = 2.
    rel(result.tau_calm_mean_days, Math.expm1(1) * 35 / (24 * Math.sqrt(Math.PI / 4)));
    rel(result.tau_calm_mean_days / (Math.expm1(1) * 35 / (24 * Math.sqrt(2))), 1.59576912);
  });

  test('the wave-height report and the later journal article have distinct references', () => {
    const { references } = ok(CASES[0].args).method;
    expect(references).toEqual(expect.arrayContaining([
      expect.stringMatching(/Kuwashima and Hogben.*R183.*1984/),
      // Title as Crossref records it for doi:10.1016/0378-3839(86)90004-9.
      expect.stringMatching(new RegExp('1986\\), The estimation of wave height and wind speed persistence statistics '
        + 'from cumulative probability distributions, Coastal Engineering 9, 563-590')),
      // EquiMar D7.4.1/7.4.2 p. 24: equations 4-8 sit in B.1, B.2 starts at equation 9.
      expect.stringMatching(/EquiMar, Appendix B\.1-B\.2, equations 4-11\. For zero location, Appendix B\.1 gives A/),
    ]));
  });

  test('retains the storm probability when P_below is one floating-point step below 1', () => {
    const { result, warnings } = ok({ k: 2, lam_m: 0.43, h_t_m: 2.63 });
    // z = (2.63/0.43)^2, C = pi/4. Storm = A z^(-beta)/24, calm = storm (exp(z) - 1).
    rel(result.tau_storm_mean_days, 0.216641738493083, 1e-12);
    rel(result.tau_calm_mean_days, 3.821270656408e15, 1e-12);
    expect(warnings.join(' ')).toMatch(/near.*singular/i);
  });

  test('a threshold where P_below rounds to 1 is refused, as the model is singular there', () => {
    const reply = run({ k: 2, lam_m: 0.5, h_t_m: 30 });
    expect(reply.isError).toBe(true);
    expect(reply.content[0].text).toMatch(/P_below .* singular/);
  });
});
