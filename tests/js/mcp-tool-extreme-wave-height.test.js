/**
 * extreme_wave_height: tests specific to this tool. Shared checks run in mcp-server.test.js.
 */
const { server, toolNamed } = require('./mcp-tools/_helpers');

const tool = toolNamed('extreme_wave_height');

describe('extreme_wave_height', () => {
  test('tools/list keeps the entry under 1,300 characters and states the units', () => {
    const reply = server().post({ jsonrpc: '2.0', id: 1, method: 'tools/list' });
    const listed = reply.json.result.tools.find(t => t.name === 'extreme_wave_height');
    expect(JSON.stringify(listed).length + 1).toBeLessThan(1300);
    expect(listed.description).toMatch(/GEV fit to yearly maxima of Hs \(m\).*At least 10 years.*No confidence interval/);
    expect(listed.inputSchema.properties.annual_maxima_m.title).toContain('[m]');
    expect(listed.inputSchema.properties.annual_maxima_m.minItems).toBe(10);
    expect(listed.inputSchema.properties.return_periods_years.title).toContain('[years]');
  });

  test('a higher-likelihood second start only warns; the SciPy fit is kept at either scale', () => {
    const data = [0.97, 0.62, 0.65, 0.62, 0.91, 0.65, 0.82, 0.84, 0.83, 0.69, 0.89, 0.62, 0.67, 0.69, 0.63, 0.66, 0.86, 0.68, 0.99, 0.63];
    // digitalmodel and main. As given, SciPy stops at a local optimum (log likelihood 18.01617, 1.429549 m);
    // the second start reaches 18.09398 (1.78188 m), so the result warns. Doubled, SciPy itself finds 3.563626 m.
    for (const [factor, level, warned] of [[1, 1.429549, true], [2, 3.563626, false]]) {
      const out = tool.compute({ annual_maxima_m: data.map(x => x * factor), return_periods_years: [25] });
      expect(out.result.return_levels[0].hs_m).toBeCloseTo(level, 5);
      expect(/second start .* higher likelihood/.test(out.warnings.join(' '))).toBe(warned);
    }
  });

  test.each([['as given', false, 0], ['reversed', true, 0], ['near-tied by 1e-12 m', false, 1e-12]])('keeps the fit when the second start follows tied minima to a singular fit (%s)', (_, reverse, gap) => {
    let j = 0;
    const data = [1.1, 1.4, 1, 1.1, 1.4, 1.1, 1, 1, 1.4, 1.4, 1.2, 1, 1.1, 1, 1.2, 1.4, 1, 1.1, 1.1, 1.1].map(v => (v === 1 ? 1 + gap * j++ : v));
    const { result } = tool.compute({ annual_maxima_m: reverse ? data.slice().reverse() : data, return_periods_years: [25] });
    // As given, the second start reaches xi = 3.125854 and scale 5.479e-14 m on six tied minima (25-year level 1.000000 m);
    // near-tied, it reaches scale 3.048e-10 m and 1.000002 m.
    // digitalmodel and main: xi = 0.745984, scale 0.074238 m, 25-year level 2.030927 m, KS 0.264146.
    expect(result.gev_shape_xi).toBeCloseTo(0.745984, 6);
    expect(result.gev_scale_m).toBeCloseTo(0.074238, 6);
    expect(result.return_levels[0].hs_m).toBeCloseTo(2.030927, 6);
    expect(result.ks_statistic).toBeCloseTo(0.264146, 6);
  });

  test('keeps the fit and does not warn when the second start ends below xi = -1', () => {
    const data = [3.6, 2.5, 2.9, 2.6, 4.8, 4.8, 2.6, 2.6, 4.6, 2.7, 4.2, 4.4, 4.6, 4.2, 3, 3.4, 4.2, 2.7, 4.7, 2.5];
    const { result } = tool.compute({ annual_maxima_m: data, return_periods_years: [25] });
    // The second start stops at xi = -1.05446 with its endpoint 8.8e-17 m above 4.8 m (25-year level 4.758116 m).
    // The SciPy start is kept: xi = 0.532425 and 7.769856 m, as on main.
    expect(result.gev_shape_xi).toBeCloseTo(0.532425, 5);
    expect(result.return_levels[0].hs_m).toBeCloseTo(7.769856, 5);
    expect(tool.compute({ annual_maxima_m: data, return_periods_years: [25] }).warnings.join(' ')).not.toMatch(/second start/);
  });

  test('keeps the 100-year level when a singular second start fits a single record high', () => {
    const data = [13.2, 13.3, 13.5, 6.4, 9.1, 11.49, 9.48, 7.2, 9.84, 10.7, 9.69, 10.0];
    const { result } = tool.compute({ annual_maxima_m: data, return_periods_years: [100] });
    // digitalmodel fit_gev and gev_return_level. The second start at xi = -1.1015 would give 13.4763 m.
    expect(result.return_levels[0].hs_m).toBeCloseTo(13.821644, 5);
    expect(result.gev_shape_xi).toBeCloseTo(-0.582708, 5);
  });

  test.each([
    ['exhausted search', [2, 1, 1, 0.9, 1, 0.9, 0.9, 1, 1, 1.1, 0.9, 1, 1, 1, 1, 1.1, 0.9, 1.1, 1.1, 0.9], 50, /did not converge/],
    ['collapsed scale', [2, 1.1, 1, 1, 1, 1.1, 1, 1, 1.1, 1.1, 1, 1.1, 1, 1.1, 1.1, 1, 1, 1.1, 1.1, 1], 25, /scale/],
    // c (max - loc) exceeds scale by 5.33405e-19 in exact binary arithmetic.
    ['outside support', [1.1, 1, 0.9, 1, 1.1, 0.9, 1, 1, 0.9, 0.9, 1.1, 1, 0.9, 1, 1, 1.1, 1, 1.1, 1, 0.9], 25, /outside the support/],
    ['negative height', [3.3, 6.3, 6.2, 4.1, 4.8, 4.8, 1.1, 3.6, 4.2, 1.2, 2.9, 2.2, 1.7, 4.2, 6.6], 1.01, /lower tail.*positive/],
  ])('refuses %s through the server', (_, data, period, reason) => {
    const reply = server().call(tool.name, { annual_maxima_m: data, return_periods_years: [period] });
    expect(reply.isError).toBe(true);
    expect(reply.content[0].text).toMatch(reason);
  });

  test('return levels follow the GEV quantile of the fitted parameters', () => {
    const envelope = server().call(tool.name, tool.example).structuredContent;
    expect(envelope.code.ported_from.functions[0]).toBe('digitalmodel.hydrodynamics.extreme_value.fit_gev');
    const r = envelope.result;
    for (const { return_period_years: t, hs_m: z } of r.return_levels) {
      const y = -Math.log(1 - 1 / t);
      expect(z).toBeCloseTo(r.gev_location_m + r.gev_scale_m * (y ** -r.gev_shape_xi - 1) / r.gev_shape_xi, 10);
    }
    expect(r.return_levels.map(l => l.hs_m)).toEqual([...r.return_levels.map(l => l.hs_m)].sort((a, b) => a - b));
    expect(r.years_of_record).toBe(15);
    expect(r.confidence_interval).toBeNull();
  });

  test('says that the confidence interval is missing and warns on extrapolation beyond three record lengths', () => {
    const at = periods => tool.compute({ ...tool.example, return_periods_years: periods }).warnings.join(' ');
    expect(at([45])).toMatch(/No confidence interval/);
    expect(at([45])).not.toMatch(/more than three times/);
    expect(at([46])).toMatch(/Return period 46 years is more than three times the 15-year record/);
  });

  test('warns on short records and on a non-regular shape', () => {
    const ten = { annual_maxima_m: tool.example.annual_maxima_m.slice(0, 10), return_periods_years: [10] };
    expect(tool.compute(ten).warnings.join(' ')).toMatch(/Only 10 yearly maxima/);
    const bounded = { annual_maxima_m: [9.8, 9.5, 10.1, 8.2, 9.9, 9.7, 7.1, 10.0, 9.6, 9.4, 8.8, 10.2], return_periods_years: [10] };
    const out = tool.compute(bounded);
    expect(out.result.gev_shape_xi).toBeLessThan(-0.5);
    expect(out.warnings.join(' ')).toMatch(/not regular \(Smith 1985\)/);
    expect(out.warnings.join(' ')).toMatch(/Below ξ = -1 the GEV likelihood is unbounded/);
    expect(tool.compute(tool.example).warnings.join(' ')).not.toMatch(/unbounded/);
  });
});
