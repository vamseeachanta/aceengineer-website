/**
 * tug_rom31_current_factor: tests specific to this tool. Shared checks run in mcp-server.test.js.
 *
 * Comparators: the ROM 3.1-99 Table 4.2 text values (C_CT 1.00 in deep water, 6.00 at depth/draft 1.00) and the
 * p. 134 graph points as digitised in digitalmodel tug.rom31_beam_coefficients.CURRENT_TRANSVERSE_FACTOR_CURVE
 * (#7968), written here by hand with linear interpolation done by hand, not read from the tool or the port.
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');

// FFG-7 hull draft 4.389 m (UFC Figure 4-11) in 8.778 m of water: depth/draft 2.0.
const CASE = { water_depth_m: 8.778, draft_m: 4.389 };

describe('tug_rom31_current_factor', () => {
  const tool = TOOLS.find(t => t.name === 'tug_rom31_current_factor');
  const { call } = server();
  const run = args => call('tug_rom31_current_factor', args);
  const ok = args => run(args).structuredContent;

  test('the tool is listed, ports current_transverse_factor and its example is the FFG-7 draft at depth/draft 2', () => {
    expect(tool).toBeDefined();
    expect(tool.example).toEqual(CASE);
    expect(tool.portedFrom).toEqual(['digitalmodel.tug.rom31_beam_coefficients.current_transverse_factor']);
  });

  test('graph points: C_CT at the digitised nodes, with their reading uncertainty', () => {
    const nodes = [[1.2, 5.46, 0.10], [1.5, 4.08, 0.10], [2.5, 1.93, 0.03], [4.0, 1.36, 0.03], [7.0, 1.06, 0.06]];
    for (const [ratio, cct, u] of nodes) {
      const r = ok({ water_depth_m: ratio * 10, draft_m: 10 }).result;
      expect(r.depth_draft_ratio).toBeCloseTo(ratio, 12);
      expect(r.c_ct).toBeCloseTo(cct, 9);
      expect(r.status).toBe('digitised');
      expect(r.c_ct_uncertainty).toBeGreaterThanOrEqual(u);
    }
  });

  test('linear interpolation between nodes takes the larger of the two reading uncertainties', () => {
    // depth/draft 2.1: halfway between (2.0, 2.61, 0.10) and (2.2, 2.26, 0.05).
    const r = ok({ water_depth_m: 21, draft_m: 10 }).result;
    expect(r.c_ct).toBeCloseTo((2.61 + 2.26) / 2, 9);
    expect(r.c_ct_uncertainty).toBe(0.10);
    const mid = ok(CASE).result;
    expect(mid.c_ct).toBeCloseTo(2.61, 9);
  });

  test('deep water beyond the graph gives the Table 4.2 text value 1.00, with no reading uncertainty', () => {
    const r = ok({ water_depth_m: 1000, draft_m: 10 }).result;
    expect(r.c_ct).toBe(1);
    expect(r.c_ct_uncertainty).toBeNull();
    expect(r.status).toBe('text');
  });

  test('depth/draft below 1.2 is not established: no value, and a warning names the text and graph conflict', () => {
    const envelope = ok({ water_depth_m: 11, draft_m: 10 });
    expect(envelope.result.c_ct).toBeNull();
    expect(envelope.result.status).toBe('not established');
    expect(envelope.warnings.join(' ')).toMatch(/below 1\.2/);
  });

  test('the report explains a missing C_CT by the text and graph conflict, not by where the graph starts', () => {
    // ROM 3.1-99 Table 4.2: the graph runs below 1.2 (it reads above 6.4 at 1.07); only the digitisation starts at 1.2.
    const { answer } = require('../../scripts/mcp/report-tools/tug_rom31_current_factor');
    const r = ok({ water_depth_m: 11, draft_m: 10 }).result;
    const text = answer({}, r, String);
    expect(text).not.toMatch(/graph starts at 1\.2/);
    expect(text).toMatch(/digitis\w+ starts at 1\.2/);
    expect(text).toMatch(/text and graph disagree/);
  });

  test('C_CT falls as the water deepens, from the shallow end to deep water', () => {
    let last = Infinity;
    for (let ratio = 1.2; ratio <= 8; ratio += 0.05) {
      const c = ok({ water_depth_m: ratio * 10, draft_m: 10 }).result.c_ct;
      expect(c).toBeLessThanOrEqual(last + 1e-12);
      expect(c).toBeGreaterThanOrEqual(1);
      expect(c).toBeLessThanOrEqual(6);
      last = c;
    }
  });

  test('water shallower than the draft is refused, and ROM 3.1-99 Table 4.2 is cited', () => {
    expect(run({ water_depth_m: 9, draft_m: 10 }).isError).toBe(true);
    expect(ok(CASE).method.references.join(' ')).toMatch(/ROM 3\.1-99.*Table 4\.2.*p\. 134/);
  });
});
