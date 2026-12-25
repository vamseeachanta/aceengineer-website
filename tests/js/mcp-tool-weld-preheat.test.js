/**
 * weld_preheat: tests specific to this tool. Shared checks run in mcp-server.test.js.
 * Comparators are the hand values of digitalmodel tests/materials/test_weld_preheat.py, written out with Math only.
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');

const COMP = {
  c_pct: 0.15, mn_pct: 1.4, cr_pct: 0.05, mo_pct: 0.02, v_pct: 0.01, ni_pct: 0.1, cu_pct: 0.1, si_pct: 0.3,
};
const BASE = { ...COMP, plate_thickness_mm: 30, heat_input_kj_per_mm: 1.5, diffusible_hydrogen_ml_per_100g: 5 };

describe('weld_preheat', () => {
  const tool = TOOLS.find(t => t.name === 'weld_preheat');
  const { call } = server();
  const run = args => call('weld_preheat', args);
  const ok = args => run(args).structuredContent;

  test('the hand values of digitalmodel: CE 0.412667, Pcm 0.2415, CET 0.302, Tp 78.569 degC', () => {
    const { result, warnings } = ok(BASE);
    expect(result.ce_iiw).toBeCloseTo(0.15 + 1.4 / 6 + 0.08 / 5 + 0.2 / 15, 12);
    expect(result.ce_iiw).toBeCloseTo(0.4126667, 6);
    expect(result.pcm).toBeCloseTo(0.2415, 12);
    expect(result.cet).toBeCloseTo(0.302, 12);
    // 210.494 + 111.165 + 108.901 - 23.991 - 328
    const hand = 697 * 0.302 + 160 * Math.tanh(30 / 35) + 62 * 5 ** 0.35 + (53 * 0.302 - 32) * 1.5 - 328;
    expect(result.min_preheat_c).toBeCloseTo(hand, 9);
    expect(result.min_preheat_c).toBeCloseTo(78.569, 3);
    expect(result.min_interpass_c).toBe(result.min_preheat_c);
    expect(result.max_interpass_c).toBeNull();
    expect(result.governing_parameter).toBe('cet');
    expect(result.in_method_range).toBe(true);
    expect(warnings).toEqual([]);
  });

  test('boron adds 5 B to Pcm only', () => {
    const a = ok(BASE).result;
    const b = ok({ ...BASE, b_pct: 0.002 }).result;
    expect(b.pcm - a.pcm).toBeCloseTo(0.01, 12);
    expect(b.cet).toBe(a.cet);
    expect(b.notes.join(' ')).not.toMatch(/5 B term/);
  });

  test('preheat rises with hydrogen and thickness and falls with heat input', () => {
    const t0 = ok(BASE).result.min_preheat_c;
    expect(ok({ ...BASE, diffusible_hydrogen_ml_per_100g: 10 }).result.min_preheat_c).toBeGreaterThan(t0);
    expect(ok({ ...BASE, plate_thickness_mm: 60 }).result.min_preheat_c).toBeGreaterThan(t0);
    expect(ok({ ...BASE, heat_input_kj_per_mm: 2.5 }).result.min_preheat_c).toBeLessThan(t0);
  });

  test('outside the method range the value is still given, with warnings and in_method_range false', () => {
    const r = ok({ ...BASE, plate_thickness_mm: 120, mn_pct: 2.1, c_pct: 0.3 });
    expect(r.result.in_method_range).toBe(false);
    expect(r.warnings).toContain('plate_thickness_mm = 120 is outside the method range 10 to 90');
    expect(r.warnings).toContain('Mn = 2.1 % is outside the CET composition range 0.5 to 1.9 %');
    expect(r.warnings.join(' ')).toMatch(/CE\(IIW\) = 0\.\d{3} exceeds the screening flag 0\.45/);
    expect(Number.isFinite(r.result.min_preheat_c)).toBe(true);
  });

  test('the maximum interpass temperature is not established and the edition is not established', () => {
    const r = ok(tool.example);
    expect(r.validity_range.join(' ')).toMatch(/maximum interpass temperature/);
    expect(r.method.edition_basis).toMatch(/not established/);
  });

  test('a missing element is refused: no element defaults to zero', () => {
    const { si_pct, ...rest } = BASE;
    const reply = run(rest);
    expect(reply.isError).toBe(true);
    expect(reply.content[0].text).toMatch(/si_pct: field required/);
  });
});
