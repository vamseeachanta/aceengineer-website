/**
 * ballast_time: tests specific to this tool. Shared checks run in mcp-server.test.js.
 * Expected values are hand arithmetic, not the tool.
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');

describe('ballast_time', () => {
  const tool = () => TOOLS.find(t => t.name === 'ballast_time');

  test('gives the time for a pump duty and the duty for a target time', () => {
    const { call } = server();
    // 12,000 m3 / (2 x 1,500 m3/h) = 4.0 h.
    const time = call('ballast_time', { transfer_volume_m3: 12000, number_of_pumps: 2, pump_flow_m3_h: 1500 })
      .structuredContent.result;
    expect(time.time_h).toBeCloseTo(4.0, 12);
    expect(time.pump_flow_m3_h).toBe(1500);
    // 12,000 m3 / (2 x 6 h) = 1,000 m3/h per pump.
    const duty = call('ballast_time', { transfer_volume_m3: 12000, number_of_pumps: 2, target_time_h: 6 })
      .structuredContent.result;
    expect(duty.pump_flow_m3_h).toBeCloseTo(1000, 9);
    expect(duty.time_h).toBe(6);
    // One pump by default: 850 / 240 = 3.5417 h.
    const one = call('ballast_time', { transfer_volume_m3: 850, pump_flow_m3_h: 240 }).structuredContent.result;
    expect(one.number_of_pumps).toBe(1);
    expect(one.time_h).toBeCloseTo(850 / 240, 12);
  });

  test('states that list and trim are not established, and names its engine', () => {
    const env = server().call('ballast_time', tool().example).structuredContent;
    expect(env.warnings.join(' ')).toMatch(/list and trim during the transfer not established/);
    expect(tool().portedFrom).toEqual(['digitalmodel.process_piping.floater_screen.ballast_time']);
  });

  test('refuses a call that gives both or neither of pump_flow_m3_h and target_time_h', () => {
    const { call } = server();
    const both = call('ballast_time', { transfer_volume_m3: 1000, pump_flow_m3_h: 100, target_time_h: 10 });
    expect(both.isError).toBe(true);
    const neither = call('ballast_time', { transfer_volume_m3: 1000 });
    expect(neither.isError).toBe(true);
  });
});
