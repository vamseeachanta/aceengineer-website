/**
 * safety_incidence_rate: tests specific to this tool. Shared checks run in mcp-server.test.js.
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');

describe('safety_incidence_rate', () => {
  const tool = TOOLS.find(t => t.name === 'safety_incidence_rate');
  const { call } = server();
  const run = args => call('safety_incidence_rate', args).structuredContent;

  test('the three golden cases of the issue (closed form N x 200,000 / EH)', () => {
    expect(tool).toBeDefined();
    expect(run({ incident_count: 3, hours_worked: 412000 }).result.rate_per_200000_hours).toBeCloseTo(600000 / 412000, 12); // 1.4563
    expect(run({ incident_count: 3, hours_worked: 412000 }).result.rate_per_200000_hours).toBeCloseTo(1.4563, 4);
    expect(run({ incident_count: 3, hours_worked: 1200000 }).result.rate_per_200000_hours).toBe(0.5);
    expect(run({ incident_count: 0, hours_worked: 100000 }).result.rate_per_200000_hours).toBe(0);
  });

  test('the formula is stated with the user\'s numbers', () => {
    expect(run({ incident_count: 3, hours_worked: 412000 }).result.formula).toBe('3 x 200,000 / 412,000 = 1.4563');
  });

  test('peer quartiles by inclusive interpolation, and where the rate falls', () => {
    // Sorted rates 0..9: ranks 2.25, 4.5, 6.75 (worldenergydata test_inclusive_quartiles_match_hand_case).
    const peers = [9, 8, 7, 6, 5, 4, 3, 2, 1, 0];
    const { result } = run({ incident_count: 3, hours_worked: 100000, peer_rates: peers }); // rate 6
    expect(result.peer_quartiles).toEqual({ q1: 2.25, median: 4.5, q3: 6.75 });
    expect(result.peer_position).toBe('between the median and q3');
    expect(run({ incident_count: 3, hours_worked: 200000, peer_rates: peers }).result.peer_position).toBe('between q1 and the median');
    expect(run({ incident_count: 0, hours_worked: 200000, peer_rates: peers }).result.peer_position).toBe('at or below q1');
    expect(run({ incident_count: 8, hours_worked: 200000, peer_rates: peers }).result.peer_position).toBe('above q3');
    expect(run(tool.example).result.peer_quartiles).toBeNull();
  });

  test('no rate without hours, no fractional count, no quartiles below 10 peers', () => {
    const refused = args => call('safety_incidence_rate', args);
    expect(JSON.stringify(refused({ incident_count: 3, hours_worked: 0 }))).toMatch(/hours_worked: must be greater than 0/);
    expect(JSON.stringify(refused({ incident_count: 1.5, hours_worked: 1000 }))).toMatch(/incident_count: must be a whole number/);
    expect(JSON.stringify(refused({ incident_count: 1, hours_worked: 1000, peer_rates: [1, 2, 3] })))
      .toMatch(/peer_rates: must have at least 10 items/);
  });

  test('the result gives no acceptance threshold or verdict', () => {
    const envelope = run(tool.example);
    expect(envelope.validity_range.join(' ')).toMatch(/no acceptance threshold/);
    expect(envelope.result).not.toHaveProperty('pass');
  });
});
