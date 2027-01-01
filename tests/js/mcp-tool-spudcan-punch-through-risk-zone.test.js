/**
 * spudcan_punch_through_risk_zone: tests specific to this tool. Shared checks run in mcp-server.test.js.
 *
 * Expected values are hand arithmetic of Hossain, Menzies, Bhardwaj and Wong (2025), Jack-up conference 2025,
 * Paper 13: Fs = Qmax / VLo and Rp = Qmin / VLo, with the Table 1 zones
 *   1 High              Fs <= 1.00        and Rp <= 1.0
 *   2 Moderate to High  1.00 < Fs <= 1.35 and Rp <= 1.0
 *   3 Low to Moderate   1.35 < Fs <= 1.50 and Rp <= 1.0
 *   4 Low               Fs > 1.50 and/or Rp > 1.0
 * the same lines digitalmodel pins in tests/geotechnical/test_spudcan_punch_through_risk_7713.py (#7713, #7934).
 * The example is Table 2, case history 1 (Qmax 27 MN, Qmin 21 MN, VLo 35.5 MN; published Fs 0.76, Rp 0.59).
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');

const CASE_1 = { q_max_kn: 27000, q_min_kn: 21000, preload_kn: 35500 };

describe('spudcan_punch_through_risk_zone', () => {
  const tool = TOOLS.find(t => t.name === 'spudcan_punch_through_risk_zone');
  const { call } = server();
  const run = args => call('spudcan_punch_through_risk_zone', args);
  const ok = args => run(args).structuredContent;

  test('the tool is listed, ports the digitalmodel screen, and its example is Table 2 case history 1', () => {
    expect(tool).toBeDefined();
    expect(tool.portedFrom).toEqual(['digitalmodel.geotechnical.spudcan_punch_through_risk.punch_through_risk_zone']);
    expect(tool.example).toEqual(CASE_1);
  });

  test('case history 1: Fs and Rp equal the published 0.76 and 0.59 to two decimals, zone 1 High', () => {
    const { result: r } = ok(CASE_1);
    expect(r.fs).toBe(27000 / 35500);
    expect(r.rp).toBe(21000 / 35500);
    expect(Math.abs(r.fs - 0.76)).toBeLessThanOrEqual(0.005);
    expect(Math.abs(r.rp - 0.59)).toBeLessThanOrEqual(0.005);
    expect(r.zone).toBe(1);
    expect(r.risk).toBe('High');
    expect(r.strong_over_weak).toBe(true);
  });

  test.each([
    [100, 0, 100, 1, 'High'], // Fs = 1.00 boundary is zone 1
    [135, 100, 100, 2, 'Moderate to High'], // Fs 1.35, Rp 1.0: both upper bounds
    [150, 100, 100, 3, 'Low to Moderate'], // Fs 1.50, Rp 1.0
    [65540.07, 40000, 48548.2, 2, 'Moderate to High'], // exact decimal Fs = 1.35
    [75000.3, 40000, 50000.2, 3, 'Low to Moderate'], // exact decimal Fs = 1.50
    [65540.07000001, 40000, 48548.2, 3, 'Low to Moderate'],
    [75000.30000001, 40000, 50000.2, 4, 'Low'],
    [151, 50, 100, 4, 'Low'], // Fs > 1.50
    [120, 101, 100, 4, 'Low'], // Rp > 1.0 alone gives zone 4
  ])('Table 1 boundaries: Qmax %d, Qmin %d, VLo %d kN is zone %d', (qMax, qMin, vLo, zone, risk) => {
    const { result: r } = ok({ q_max_kn: qMax, q_min_kn: qMin, preload_kn: vLo });
    expect(r.zone).toBe(zone);
    expect(r.risk).toBe(risk);
  });

  test('Qmin above Qmax is not strong over weak: the zone is not established (Fig. 5h)', () => {
    const { result: r } = ok({ q_max_kn: 100, q_min_kn: 120, preload_kn: 100 });
    expect(r.strong_over_weak).toBe(false);
    expect(r.zone).toBeNull();
    expect(r.risk).toBe('not established');
    expect(r.notes.join(' ')).toMatch(/not strong over weak/);
  });

  test('the exact decimal note thresholds Fs = 0.4 and Rp = 0.2 do not trigger below-limit notes', () => {
    expect(ok({ q_max_kn: 0.04, q_min_kn: 0.02, preload_kn: 0.1 }).result.notes).toEqual([]);
  });

  test('the published notes on Fs below 0.4 and Rp below 0.2 are given', () => {
    const { result: r } = ok({ q_max_kn: 30, q_min_kn: 15, preload_kn: 100 });
    expect(r.zone).toBe(1);
    expect(r.notes.join(' ')).toMatch(/Fs below 0\.4/);
    expect(r.notes.join(' ')).toMatch(/Rp below 0\.2/);
  });

  test('the status of the zones is stated: proposed for ISO 19905-4, not accepted', () => {
    const envelope = ok(CASE_1);
    expect(envelope.method.references.join(' ')).toMatch(/Jack-up conference 2025, Paper 13/);
    expect(JSON.stringify(envelope.method)).toMatch(/not accepted by the full ISO committee/);
  });

  test('a zero preload is refused', () => {
    const reply = run({ ...CASE_1, preload_kn: 0 });
    expect(reply.isError).toBe(true);
    expect(reply.content[0].text).toMatch(/preload_kn: must be greater than 0/);
  });
});
