/**
 * hs_persistence: tests specific to this tool. Shared checks run in mcp-server.test.js.
 *
 * Expected values are the golden cases of digitalmodel issue 7835, computed from the legacy operability workbook's
 * own formulas with synthetic inputs (not from this tool and not from digitalmodel). The issue tolerance is relative
 * 1e-6 on every output. Workbook formulas: P = F(h_t), tau_l = P/(1 - P) A (-ln(1 - P))^(-beta) / 24 days,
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

  // Independent 70-digit arithmetic: Gamma(3/2)^2 = pi/4, t = 37.21, Q = exp(-t) = 6.91675397554e-17.
  // Storm = 35 / (24 sqrt(pi/4)) t^(-0.6 (pi/4)^0.287), calm = storm (1 - Q) / Q.
  test.each([
    ['tau_calm_mean_days', 3.141490284316293e15],
    ['tau_storm_mean_days', 0.21728915413169557],
  ])('%s retains the Weibull tail when P rounds just below one', (field, expected) => {
    const { result } = ok({ k: 2, lam_m: 1, h_t_m: 6.1 });
    rel(result[field], expected, 1e-12);
  });

  test('the golden fixture and catalogue distinguish the pinned comparison from the extreme tail check', () => {
    const parity = require('../parity/mcp-parity/hs_persistence.json');
    const { review_basis } = require('./fixtures/mcp-golden/hs_persistence.json');
    const { entry } = call('tool_details', { tool: tool.name }).structuredContent.result;
    const maxT = Math.max(...parity.cases.map(({ arguments: a }) => (a.h_t_m / a.lam_m) ** a.k));
    for (const text of [review_basis, entry.checked_against.comparator]) {
      expect(text).toContain(`${parity.digitalmodel.commit.slice(0, 8)} predates the tail correction`);
      expect(text).toContain(`${parity.cases.length} cases reach only t = ${maxT}`);
    }
  });

  test('the workbook attribution is assumed in the method, references and public catalogue', () => {
    const { method } = ok(CASES[0].args);
    const { entry } = call('tool_details', { tool: tool.name }).structuredContent.result;
    for (const text of [method.description, method.references.join(' '), entry.method_references.join(' '), tool.catalog.page.basis]) {
      expect(text).toMatch(/Kuwashima and Hogben \(1986\).*assumed/i);
      expect(text).toMatch(/workbook/i);
      expect(text).not.toMatch(/National Maritime Institute report|NMI report/i);
    }
    expect(method.references.join(' ')).toMatch(/unconfirmed/);
  });

  test('an overflowing duration power refuses the whole list even if the CDF would be finite', () => {
    const args = { k: 10, lam_m: 30, h_t_m: 0.001 };
    // alpha_l = 161.6947923. A finite power can legitimately give a CDF rounded to one.
    expect(ok({ ...args, x: [0, 1, 10] }).result.calm_duration_cdf[2]).toBe(1);
    const reply = run({ ...args, x: [0, 1, 100] });
    expect(reply.isError).toBe(true);
    expect(reply.content[0].text).toMatch(/x\.2.*overflow/i);
  });

  // A client can send masks as null. Exercise nonfinite numbers before JSON.stringify turns them into null.
  const invalid = [true, false, null, NaN, Infinity, -Infinity, '', '1e', 'NaN', '2026-12-30',
    '12:00:00', 'P1D', new Date(0), { re: 1, im: 2 }, { masked: true }];
  test.each(['k', 'lam_m', 'h_t_m'])('direct calls and MCP require %s', field => {
    const { [field]: omitted, ...rest } = CASES[0].args;
    expect(run(rest).content[0].text).toContain(field + ': field required');
    expect(() => tool.compute(rest)).toThrow(field + ': field required');
  });

  test.each([
    ['k', { k: '2' }, { k: 2 }],
    ['lam_m', { lam_m: '2' }, { lam_m: 2 }],
    ['h_t_m', { h_t_m: '2' }, { h_t_m: 2 }],
    ['x', { x: '[1, 2]' }, { x: [1, 2] }],
    ['x.1', { x: [1, '2'] }, { x: [1, 2] }],
  ])('MCP reads well-formed text for %s and direct calls require numbers', (field, text, numeric) => {
    const input = { ...CASES[0].args, ...text };
    expect(ok(input).inputs).toEqual({ ...CASES[0].args, ...numeric });
    expect(() => tool.compute(input)).toThrow(field + ':');
  });

  test.each(['k', 'lam_m', 'h_t_m', 'x', 'x.1'])('direct calls and MCP reject invalid %s', field => {
    const values = field === 'x' ? [...invalid, '2', []] : [...invalid, [1]];
    for (const value of values) {
      const change = field === 'x.1' ? { x: [1, value] } : { [field]: value };
      const input = { ...CASES[0].args, ...change };
      expect(run(input).isError).toBe(true);
      expect(() => tool.compute(input)).toThrow(field + ':');
    }
  });

  test('a fully missing list of duration ratios is refused, not treated as zeros', () => {
    const input = { ...CASES[0].args, x: [null, null] };
    expect(run(input).isError).toBe(true);
    expect(() => tool.compute(input)).toThrow('x.0:');
  });

  test('a threshold where P_below rounds to 1 is refused, as the model is singular there', () => {
    const reply = run({ k: 2, lam_m: 0.5, h_t_m: 30 });
    expect(reply.isError).toBe(true);
    expect(reply.content[0].text).toMatch(/P_below .* singular/);
  });
});
