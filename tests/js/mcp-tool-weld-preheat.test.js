/**
 * weld_preheat: tests specific to this tool. Shared checks run in mcp-server.test.js.
 * Comparators are the published formulas evaluated with Math only, after tests/materials/test_weld_preheat.py
 * in digitalmodel.
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');

describe('weld_preheat', () => {
  const tool = TOOLS.find(t => t.name === 'weld_preheat');
  const { call } = server();
  const run = args => call('weld_preheat', args);
  const ok = args => run(args).structuredContent;

  test('CE(IIW), Pcm and CET agree with the hand values of the example steel', () => {
    const { result: r } = ok(tool.example);
    expect(r.ce_iiw).toBeCloseTo(0.15 + 1.40 / 6 + (0.05 + 0.02 + 0.01) / 5 + (0.10 + 0.10) / 15, 12);
    expect(r.pcm).toBeCloseTo(0.15 + 0.30 / 30 + (1.40 + 0.10 + 0.05) / 20 + 0.10 / 60 + 0.02 / 15 + 0.01 / 10, 12);
    expect(r.cet).toBeCloseTo(0.302, 12);
  });

  test('the minimum preheat is the CET formula: 78.569 degC for d 30 mm, Q 1.5 kJ/mm, HD 5 ml/100 g', () => {
    const { result: r } = ok(tool.example);
    const cet = 0.302;
    const tp = 697 * cet + 160 * Math.tanh(30 / 35) + 62 * 5 ** 0.35 + (53 * cet - 32) * 1.5 - 328;
    expect(r.min_preheat_c).toBeCloseTo(tp, 9);
    expect(r.min_preheat_c).toBeCloseTo(78.569, 3);
    expect(r.in_method_range).toBe(true);
    expect(r.interpass_range).toMatch(/not established/);
  });

  test('boron adds 5 B to Pcm and leaves CET and the preheat unchanged', () => {
    const base = ok(tool.example).result;
    const r = ok({ ...tool.example, b_pct: 0.002 }).result;
    expect(r.pcm).toBeCloseTo(base.pcm + 0.01, 12);
    expect(r.min_preheat_c).toBeCloseTo(base.min_preheat_c, 12);
  });

  test('a CE(IIW) above 0.45 and a plate outside 10 to 90 mm are warned, not clipped', () => {
    const out = ok({ ...tool.example, mn_pct: 1.8, thickness_mm: 120 });
    expect(out.result.in_method_range).toBe(false);
    expect(out.warnings.join(' ')).toMatch(/exceeds the screening flag 0\.45/);
    expect(out.warnings.join(' ')).toMatch(/plate_thickness_mm = 120 is outside the method range 10 to 90/);
    expect(out.result.min_preheat_c).toBeCloseTo(697 * out.result.cet + 160 * Math.tanh(120 / 35)
      + 62 * 5 ** 0.35 + (53 * out.result.cet - 32) * 1.5 - 328, 9);
  });

  // #565 after-merge read, point 1: digitalmodel 69e44daf6 added B <= 0.005 % to the CET composition limits.
  test('boron above 0.005 % is outside the CET composition range; 0.005 % is inside', () => {
    for (const b of [0.01, 0.02]) {
      const out = ok({ ...tool.example, b_pct: b });
      expect(out.result.in_method_range).toBe(false);
      expect(out.warnings).toContain(`B = ${b} % is outside the CET composition range 0 to 0.005 %`);
    }
    const edge = ok({ ...tool.example, b_pct: 0.005 });
    expect(edge.result.in_method_range).toBe(true);
    expect(edge.warnings).toEqual([]);
  });

  test('B, Nb and Ti are each named as unchecked when not given', () => {
    expect(ok(tool.example).result.notes).toEqual([
      'B not given: the 5 B term of Pcm is omitted',
      'B, Nb, Ti not given: not checked against the CET composition range',
    ]);
    expect(ok({ ...tool.example, b_pct: 0.002 }).result.notes)
      .toEqual(['Nb, Ti not given: not checked against the CET composition range']);
  });

  // Point 2: range ends and the flag compare with limits.js (1e-9 relative), as digitalmodel within_limit.
  test('a CET of exactly 0.20 is inside the method range although it computes to 0.19999999999999998', () => {
    const args = { ...tool.example, c_pct: 0.05, mn_pct: 0.85, cr_pct: 0.3, mo_pct: 0.3, v_pct: 0, ni_pct: 0.2,
      cu_pct: 0.3, si_pct: 0.3 };
    const out = ok(args);
    // 0.05 + (0.85 + 0.3)/10 + (0.3 + 0.3)/20 + 0.2/40 = 0.05 + 0.115 + 0.03 + 0.005 = 0.200
    expect(out.result.cet).toBeCloseTo(0.2, 15);
    expect(out.result.in_method_range).toBe(true);
    expect(out.warnings).toEqual([]);
  });

  test('a CE(IIW) of exactly 0.45 is not above the screening flag although it computes to 0.45000000000000007', () => {
    const args = { ...tool.example, c_pct: 0.08, mn_pct: 1.5, cr_pct: 0.2, mo_pct: 0.3, v_pct: 0, ni_pct: 0,
      cu_pct: 0.3, si_pct: 0.3 };
    const out = ok(args);
    // 0.08 + 1.5/6 + (0.2 + 0.3 + 0)/5 + (0 + 0.3)/15 = 0.08 + 0.25 + 0.1 + 0.02 = 0.450
    expect(out.result.ce_iiw).toBeCloseTo(0.45, 15);
    expect(out.warnings.join(' ')).not.toMatch(/screening flag/);
    expect(ok({ ...args, mn_pct: 1.51 }).warnings.join(' ')).toMatch(/CE\(IIW\) = 0\.452 exceeds the screening flag/);
  });

  // Point 3: neither IIW document number is confirmed from a published source.
  test('the two IIW document numbers are marked as assumed', () => {
    const refs = ok(tool.example).method.references;
    expect(refs).toContain('International Institute of Welding, Doc. IX-535-67 (CE(IIW)) (document number assumed)');
    expect(refs).toContain('Ito and Bessyo (1968), IIW Doc. IX-576-68 (Pcm) (document number assumed)');
  });

  test('tools/list keeps the entry under 1,300 characters and states the units', () => {
    const reply = server().post({ jsonrpc: '2.0', id: 1, method: 'tools/list' });
    const listed = reply.json.result.tools.find(t => t.name === 'weld_preheat');
    expect(JSON.stringify(listed).length + 1).toBeLessThan(1300);
    expect(listed.inputSchema.properties.thickness_mm.title).toContain('[mm]');
    expect(listed.inputSchema.properties.hd_ml_100g.title).toContain('[ml/100 g]');
  });

  test('the result is a screen and approves no welding procedure', () => {
    expect(ok(tool.example).validity_range.join(' ')).toMatch(/approves no welding procedure/);
  });
});
