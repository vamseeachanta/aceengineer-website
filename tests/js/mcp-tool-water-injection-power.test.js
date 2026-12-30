/**
 * water_injection_power: tests specific to this tool. Shared checks run in mcp-server.test.js.
 * Expected values are hand arithmetic, not the tool.
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');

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

  test('zero flow needs no power, and the result is not negative zero', () => {
    const r = server().call('water_injection_power', { flow_m3_h: 0, pressure_rise_bar: 200, pump_efficiency: 0.8 })
      .structuredContent.result;
    expect(Object.is(r.hydraulic_power_kw, 0)).toBe(true);
    expect(Object.is(r.shaft_power_kw, 0)).toBe(true);
  });

  test('states that motor and drive losses are excluded, and names its engine', () => {
    const env = server().call('water_injection_power', tool().example).structuredContent;
    expect(env.warnings.join(' ')).toMatch(/motor and drive losses not included/);
    expect(tool().portedFrom).toEqual(['digitalmodel.field_development.facility_sizing.water_injection_pump_power']);
  });
});
