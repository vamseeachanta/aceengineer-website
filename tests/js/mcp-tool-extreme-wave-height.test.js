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

  test('a second start recovers the higher-likelihood 25-year level at either scale', () => {
    const data = [0.97, 0.62, 0.65, 0.62, 0.91, 0.65, 0.82, 0.84, 0.83, 0.69, 0.89, 0.62, 0.67, 0.69, 0.63, 0.66, 0.86, 0.68, 0.99, 0.63];
    for (const factor of [1, 2]) {
      const { result } = tool.compute({ annual_maxima_m: data.map(x => x * factor), return_periods_years: [25] });
      // Independent SciPy restart, log likelihood 18.09398 on the original record.
      expect(result.return_levels[0].hs_m / factor).toBeCloseTo(1.78188, 3);
    }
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
  });
});
