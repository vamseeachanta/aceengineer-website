/**
 * spudcan_punch_through_risk_zone: tests specific to this tool. Shared checks run in mcp-server.test.js.
 *
 * Expected values are hand arithmetic of Jack-up conference 2025,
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
    [151, 50, 100, 4, 'Low'], // Fs > 1.50
    [120, 101, 100, 4, 'Low'], // Rp > 1.0 alone gives zone 4
  ])('Table 1 boundaries: Qmax %d, Qmin %d, VLo %d kN is zone %d', (qMax, qMin, vLo, zone, risk) => {
    const { result: r } = ok({ q_max_kn: qMax, q_min_kn: qMin, preload_kn: vLo });
    expect(r.zone).toBe(zone);
    expect(r.risk).toBe(risk);
  });

  // Decimal loads from digitalmodel #8628. Binary division puts both peaks above the inclusive limit.
  test.each([
    [65540.07, 48548.2, 1.35, 2],
    [75000.3, 50000.2, 1.50, 3],
  ])('decimal peak %d kN at preload %d kN stays at Fs %d in zone %d', (peak, preload, fs, zone) => {
    const { result } = ok({ q_max_kn: peak, q_min_kn: preload, preload_kn: preload });
    expect(result).toMatchObject({ zone, fs, rp: 1 });
  });

  test('a peak just above 1.35 times preload is in zone 3 even when the reported ratio rounds to 1.35', () => {
    // 4802.3 x 1.35 = 6483.105 kN.
    const { result } = ok({ q_max_kn: 6483.1050000000005, q_min_kn: 4802.3, preload_kn: 4802.3 });
    expect(result).toMatchObject({ zone: 3, fs: 1.35, risk: 'Low to Moderate' });
  });

  test('decimal loads exactly at the Fs and Rp warning limits carry no notes', () => {
    const { result } = ok({ q_max_kn: 20000.12, q_min_kn: 10000.06, preload_kn: 50000.3 });
    expect(result).toMatchObject({ fs: 0.4, rp: 0.2, notes: [] });
  });

  test('Qmin above Qmax is not strong over weak: the zone is not established (Fig. 5h)', () => {
    const { result: r } = ok({ q_max_kn: 100, q_min_kn: 120, preload_kn: 100 });
    expect(r.strong_over_weak).toBe(false);
    expect(r.zone).toBeNull();
    expect(r.risk).toBe('not established');
    expect(r.notes.join(' ')).toMatch(/not strong over weak/);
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

  test('the worked report uses the weak-layer Rp and maximum preload symbols', () => {
    const { renderReport } = require('../../scripts/mcp-report');
    const report = renderReport(JSON.stringify(ok(CASE_1)));
    expect(report).toContain('Weak-layer ratio');
    expect(report).toContain('Rp = Qmin/VLo');
    expect(report).toContain('maximum preload VLo');
    expect(report).not.toContain('Component response modification factor');
  });

  test('a plain numeric preload sent as text gives the same result as the number', () => {
    expect(ok({ ...CASE_1, preload_kn: '35500' }).result).toEqual(ok(CASE_1).result);
  });

  test('a zero preload is refused', () => {
    const reply = run({ ...CASE_1, preload_kn: 0 });
    expect(reply.isError).toBe(true);
    expect(reply.content[0].text).toMatch(/preload_kn: must be greater than 0/);
  });
});
