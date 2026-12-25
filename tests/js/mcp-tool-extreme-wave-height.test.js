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
