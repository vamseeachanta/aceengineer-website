/**
 * water_injection_power: tests specific to this tool. Shared checks run in mcp-server.test.js.
 * Expected values are hand arithmetic, not the tool.
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');
const { provisionalReview } = require('../../mcp-server/digest');
const { renderReport } = require('../../scripts/mcp-report');

describe('water_injection_power', () => {
  const tool = () => TOOLS.find(t => t.name === 'water_injection_power');

  test('gives hydraulic and shaft power from pressure work and efficiency', () => {
    const { call } = server();
    // 72 m3/h = 0.02 m3/s; 200 bar = 20e6 Pa; 20e6 x 0.02 / 1000 = 400 kW; 400 / 0.8 = 500 kW
    // (digitalmodel tests/field_development/test_facility_sizing.py hand case).
    const r = call('water_injection_power', { flow_m3_h: 72, pressure_rise_bar: 200, pump_efficiency: 0.8 })
      .structuredContent.result;
    expect(r.hydraulic_power_kw).toBeCloseTo(400, 9);
    expect(r.shaft_power_kw).toBeCloseTo(500, 9);
    // 500 m3/h at 150 bar: 15e6 x 500 / 3600 / 1000 = 2,083.333 kW; / 0.75 = 2,777.778 kW.
    const big = call('water_injection_power', { flow_m3_h: 500, pressure_rise_bar: 150, pump_efficiency: 0.75 })
      .structuredContent.result;
    expect(big.hydraulic_power_kw).toBeCloseTo(15e6 * 500 / 3600 / 1000, 9);
    expect(big.shaft_power_kw).toBeCloseTo(15e6 * 500 / 3600 / 1000 / 0.75, 9);
  });

  test.each([0, -0])('refuses shutoff at flow %p before computing shaft power', flow_m3_h => {
    const args = { ...tool().example, flow_m3_h };
    // Exercise -0 directly because JSON.stringify serializes both signs as 0.
    expect(() => tool().compute(args)).toThrow(/flow_m3_h: must be greater than 0/);
    const reply = server().call(tool().name, args);
    expect(reply.isError).toBe(true);
    expect(reply.structuredContent).toBeUndefined();
    expect(reply.content[0].text).toContain('flow_m3_h: must be greater than 0 m3/h');
  });

  test('refuses a positive flow that underflows to zero during unit conversion', () => {
    expect(() => tool().compute({ ...tool().example, flow_m3_h: Number.MIN_VALUE })).toThrow(/numeric range/);
  });

  test.each(['flow_m3_h', 'pressure_rise_bar', 'pump_efficiency'])('requires a finite number for %s', field => {
    for (const value of [true, false, null, NaN, Infinity, '1', '1x', new Date(), { real: 1, imag: 0 }, [null]]) {
      expect(() => tool().compute({ ...tool().example, [field]: value })).toThrow(field);
    }
    const args = { ...tool().example };
    delete args[field];
    expect(() => tool().compute(args)).toThrow(field);
  });

  test('does not print a saved zero-flow result as a shaft power requirement', () => {
    const saved = server().call(tool().name, tool().example).structuredContent;
    saved.inputs.flow_m3_h = 0;
    saved.result = { ...saved.inputs, hydraulic_power_kw: 0, shaft_power_kw: 0 };
    saved.review = provisionalReview(saved);
    expect(() => renderReport(JSON.stringify(saved))).toThrow(/flow_m3_h: must be greater than 0/);
  });

  test('the report limits its power estimate to the positive-flow duty point', () => {
    const saved = server().call(tool().name, tool().example).structuredContent;
    expect(renderReport(JSON.stringify(saved))).toContain('500 kW at the pump shaft');
    expect(saved.validity_range.join(' ')).toMatch(/shaft power at shutoff/i);
    saved.result.shaft_power_kw = 0;
    saved.review = provisionalReview(saved);
    expect(() => renderReport(JSON.stringify(saved))).toThrow(/shaft_power_kw: must be greater than 0/);
  });

  test('states that motor and drive losses are excluded, and names its engine', () => {
    const env = server().call('water_injection_power', tool().example).structuredContent;
    expect(env.warnings.join(' ')).toMatch(/motor and drive losses not included/);
    expect(tool().portedFrom).toEqual(['digitalmodel.field_development.facility_sizing.water_injection_pump_power']);
  });
});
