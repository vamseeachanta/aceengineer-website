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

  test('the BLS worked example: ABC Company, 7 cases and 3 DART cases in 400,000 h give 3.5 and 1.5', () => {
    // BLS, "How To Compute Your Firm's Incidence Rate for Safety Management", Last Modified Date March 10, 2025,
    // read 1 Jan 2027: "(7 x 200,000) / 400,000 = 3.5" and "(3 x 200,000) / 400,000 = 1.5".
    expect(run({ incident_count: 7, hours_worked: 400000 }).result.rate_per_200000_hours).toBe(3.5);
    expect(run({ incident_count: 3, hours_worked: 400000 }).result.rate_per_200000_hours).toBe(1.5);
    expect(run({ incident_count: 7, hours_worked: 400000 }).result.formula).toBe('7 x 200,000 / 400,000 = 3.5');
    const checked = tool.evidence.checked_against;
    expect(checked.check_kind).toBe('published example');
    expect(checked.comparator).toMatch(/ABC Company/);
    expect(checked.comparator).toMatch(/\(7 x 200,000\) \/ 400,000 = 3\.5/);
    const bls = run(tool.example).method.references.find(r => r.startsWith('BLS'));
    expect(bls).toMatch(/Last Modified Date March 10, 2025/);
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

  test('peer rates are read in cases/200000 h, not cases/200 (the unit is split at a comma)', () => {
    const peers = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
    const envelope = run({ incident_count: 3, hours_worked: 412000, peer_rates: peers });
    const text = JSON.stringify(envelope.assumptions);
    expect(text).toMatch(/peer_rates read as 0 to 9 cases\/200000 h/);
    expect(text).not.toMatch(/cases\/200 \(/);
    const refusal = JSON.stringify(call('safety_incidence_rate', { incident_count: 1, hours_worked: 1000, peer_rates: [...peers, 1000001] }));
    expect(refusal).toMatch(/cases\/200000 h/);
  });

  test('the formula keeps enough digits to sit on the same side of each quartile as the rate', () => {
    // 1 x 200,000 / 98,000,000 = 1/490 = 0.00204081632653...; sorted peers at ranks 2.25, 4.5, 6.75 give
    // q1 0, median 0.001, q3 0.00202 + 0.75 x (0.00202 - 0.00202) = 0.00202. Four decimals showed 0.002 < q3.
    const peers = [0, 0, 0, 0, 0.001, 0.001, 0.00202, 0.00202, 0.003, 0.004];
    const { result } = run({ incident_count: 1, hours_worked: 98000000, peer_rates: peers });
    expect(result.rate_per_200000_hours).toBe(1 / 490);
    expect(result.peer_quartiles).toEqual({ q1: 0, median: 0.001, q3: 0.00202 });
    expect(result.peer_position).toBe('above q3');
    expect(result.formula).toBe('1 x 200,000 / 98,000,000 = 0.0020408');
    // A quartile 1e-9 above the shown 5-digit value: more digits are shown until the side is right.
    const close = [0, 0, 0, 0, 0.001, 0.001, 0.0020408163, 0.0020408163, 0.003, 0.004];
    const near = run({ incident_count: 1, hours_worked: 98000000, peer_rates: close }).result;
    expect(near.peer_position).toBe('above q3');
    expect(Number(near.formula.split(' = ')[1])).toBeGreaterThan(0.0020408163);
    expect(near.formula).toBe('1 x 200,000 / 98,000,000 = 0.00204082');
    // Without peers, five significant digits: a tiny rate is never shown as 0.
    expect(run({ incident_count: 1, hours_worked: 1e12 }).result.formula).toBe('1 x 200,000 / 1,000,000,000,000 = 0.0000002');
    expect(run({ incident_count: 987654, hours_worked: 123456789.125 }).result.formula)
      .toBe('987,654 x 200,000 / 123,456,789.125 = 1,600');
  });

  test('unusual inputs are refused by the server\'s validation, for every input and a peer member', () => {
    const peers = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
    const base = { incident_count: 3, hours_worked: 412000, peer_rates: peers };
    const bad = [NaN, Infinity, null, true, false, '3 cases', '1,000', '0x10', 'NaN', '', '2026-12-31', '12:00', { value: 3 }, [3]];
    for (const value of bad) {
      for (const key of ['incident_count', 'hours_worked']) {
        expect(call('safety_incidence_rate', { ...base, [key]: value }).isError).toBe(true);
      }
      const members = [...peers]; members[5] = value;
      expect(call('safety_incidence_rate', { ...base, peer_rates: members }).isError).toBe(true);
    }
    expect(call('safety_incidence_rate', { ...base, peer_rates: null }).isError).toBe(true);
    expect(call('safety_incidence_rate', { ...base, peer_rates: [] }).isError).toBe(true);
    expect(call('safety_incidence_rate', { hours_worked: 412000 }).isError).toBe(true);
    // A plain number sent as text is read as that number by the server (mcp-server/coerce.js) and echoed.
    expect(run({ ...base, incident_count: '3' }).result.rate_per_200000_hours).toBe(600000 / 412000);
  });

  test('the result gives no acceptance threshold or verdict', () => {
    const envelope = run(tool.example);
    expect(envelope.validity_range.join(' ')).toMatch(/no acceptance threshold/);
    expect(envelope.result).not.toHaveProperty('pass');
  });

  test('the Cal/OSHA reference claims no revision year that could not be confirmed', () => {
    const calosha = run(tool.example).method.references.find(r => r.startsWith('Cal/OSHA'));
    expect(calosha).toMatch(/p\. 5/);
    expect(calosha).not.toMatch(/\b(19|20)\d\d\b/);
  });
});
