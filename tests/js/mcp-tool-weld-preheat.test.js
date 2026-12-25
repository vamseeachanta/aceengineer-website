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
