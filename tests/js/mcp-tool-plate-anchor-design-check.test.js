/**
 * plate_anchor_design_check: tests specific to this tool. Shared checks run in mcp-server.test.js.
 *
 * Comparators are written by hand from DNV-RP-E302 (December 2002) Eq. (2.2), Table 3-1, Eqs. (3.11)-(3.19) and
 * (3.20)-(3.21), as digitalmodel reads them, or are the values pinned by
 * tests/geotechnical/test_plate_anchor_cyclic_7320.py of digitalmodel. No expected value is read from the tool.
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');
const { answer } = require('../../scripts/mcp/report-answer');

// Synthetic anchor of the digitalmodel tests: TC,mean 1000 kN, TC,dyn 500 kN, ULS class 1, Neqv 10, Ucy0 = a0.
const A0_AT_10 = 1.2415 - 0.1401 * Math.log(10);
const CASE = {
  static_resistance_kn: 2100, mean_tension_kn: 1000, dynamic_tension_kn: 500, limit_state: 'ULS', consequence_class: 'CC1',
  neqv: 10, ucy0: 0.9189078284715342,
};

// Eq. (3.19) at x, written out from Eqs. (3.11)-(3.13) and (3.16).
function ucyAt(x, neqv, ucy0, ocr) {
  const l = Math.log(neqv);
  const a = [-0.1401 * l + 1.2415, 0.0995 * l + 1.0588, -0.5795 * l + 0.3426, 0.6170 * l - 1.6048];
  const drammen = a[0] + a[1] * x + a[2] * x ** 2 + a[3] * x ** 3;
  const kocr = 1 - 0.429 * Math.log(1 + 1.496 * (1 - x)) * (2 / Math.PI) * Math.atan(0.359 * Math.exp(-0.543 * x) * (ocr - 1));
  return kocr * drammen * ((ucy0 / a[0]) * (1 - x) + x);
}

describe('plate_anchor_design_check', () => {
  const tool = TOOLS.find(t => t.name === 'plate_anchor_design_check');
  const { call } = server();
  const out = args => call('plate_anchor_design_check', args).structuredContent;
  const ok = args => out(args).result;

  test('the tool is listed, ports the three digitalmodel functions and its example is the engine test anchor', () => {
    expect(tool).toBeDefined();
    expect(tool.example).toEqual(CASE);
    expect(tool.portedFrom).toEqual([
      'digitalmodel.geotechnical.plate_anchor_cyclic.design_line_tension',
      'digitalmodel.geotechnical.plate_anchor_cyclic.characteristic_cyclic_loading_factor',
      'digitalmodel.geotechnical.plate_anchor_cyclic.plate_anchor_design_check',
    ]);
    expect(CASE.ucy0).toBeCloseTo(A0_AT_10, 15);
  });

  test('Eq. (2.2) with Table 3-1: Td = 1000 x 1.10 + 500 x 1.50 = 1850 kN, Td,mean 1100 kN', () => {
    const r = ok(CASE);
    expect(r.design_tension_kn).toBeCloseTo(1850, 9);
    expect(r.design_mean_tension_kn).toBeCloseTo(1100, 9);
    expect([r.gamma_mean, r.gamma_dyn, r.gamma_m]).toEqual([1.10, 1.50, 1.40]);
    const als2 = ok({ ...CASE, limit_state: 'ALS', consequence_class: 'CC2' });
    expect([als2.gamma_mean, als2.gamma_dyn, als2.gamma_m]).toEqual([1.00, 1.25, 1.30]);
  });

  test('Ucy is the fixed point of x = (Td,mean / Td) Ucy(x): 1.252084, as the digitalmodel test pins', () => {
    const r = ok(CASE);
    expect(r.cyclic_loading_factor_ucy).toBeCloseTo(1.252084, 6);
    expect(r.tau_ratio).toBeCloseTo(1100 / 1850 * r.cyclic_loading_factor_ucy, 12);
    expect(ucyAt(r.tau_ratio, 10, CASE.ucy0, 1)).toBeCloseTo(r.cyclic_loading_factor_ucy, 10);
    expect(r.kocr).toBe(1);
    expect(r.ucy_solver).toMatch(/^fixed point/);
  });

  test('Rd = Rs Ucy / gamma_m: 2100 x 1.252084 / 1.40 = 1878.126 kN passes, Rs 2000 kN gives 1788.691 kN and fails', () => {
    const pass = ok(CASE);
    expect(pass.design_resistance_kn).toBeCloseTo(2100 * pass.cyclic_loading_factor_ucy / 1.4, 9);
    expect(pass.design_resistance_kn).toBeCloseTo(1878.126, 3);
    expect(pass.resistance_adequate).toBe(true);
    const fail = ok({ ...CASE, static_resistance_kn: 2000 });
    expect(fail.design_resistance_kn).toBeCloseTo(1788.691, 3);
    expect(fail.margin_kn).toBeLessThan(0);
    expect(fail.resistance_adequate).toBe(false);
  });

  test('OCR 4 and Ucy0 1.1: Ucy 1.244638 and KOCR 0.943980, as the digitalmodel test pins', () => {
    const r = ok({ ...CASE, ucy0: 1.1, ocr: 4 });
    expect(r.cyclic_loading_factor_ucy).toBeCloseTo(1.244638, 6);
    expect(r.kocr).toBeCloseTo(0.943980, 6);
  });

  test('a mean-dominated case leaves the fixed point and is bisected: x 0.879651, Ucy 1.256644', () => {
    // ALS class 1: Td,mean = 700 kN, Td = 700 + 272.727... x 1.1 = 1000 kN, so Td,mean / Td = 0.7.
    const r = ok({ static_resistance_kn: 2000, mean_tension_kn: 700, dynamic_tension_kn: 272.72727272727275,
      limit_state: 'ALS', consequence_class: 'CC1', neqv: 3, ucy0: 1.087584418 });
    expect(r.ucy_solver).toMatch(/^bisection/);
    expect(r.tau_ratio).toBeCloseTo(0.879651, 6);
    expect(r.cyclic_loading_factor_ucy).toBeCloseTo(1.256644, 6);
  });

  test('the engine notes reach the caller, with the Figure 3-4 range note outside Neqv 3 to 25', () => {
    expect(out(CASE).warnings).toEqual(['Eq. (3.11) is fitted to Drammen clay; Ucy0 sets the clay in question (Eq. (3.19))']);
    expect(out({ ...CASE, neqv: 40 }).warnings[0]).toBe('Neqv = 40 is outside the range plotted in Figure 3-4 (3 to 25)');
  });

  test('no sign change of x - (Td,mean / Td) Ucy(x) on [0, 1] is refused, not extrapolated', () => {
    const reply = call('plate_anchor_design_check', { ...CASE, dynamic_tension_kn: 0, ucy0: 3 });
    expect(reply.isError).toBe(true);
    expect(reply.content[0].text).toMatch(/Ucy is not established/);
  });

  test('two roots with the same sign at both ends are refused without claiming that no root exists', () => {
    // ULS CC1: Td = 1000 x 1.10 + 10 x 1.50 = 1115 kN, Td,mean 1100 kN. g(x) = x - (1100 / 1115) Ucy(x) at Neqv 100,
    // Ucy0 0.4, OCR 10 is -0.008795 at 0.8, +0.005244 at 0.9 and -0.010051 at 1: roots near 0.842744 and 0.962374.
    const args = { ...CASE, mean_tension_kn: 1000, dynamic_tension_kn: 10, neqv: 100, ucy0: 0.4, ocr: 10 };
    const g = x => x - (1100 / 1115) * ucyAt(x, 100, 0.4, 10);
    expect(g(0.8)).toBeCloseTo(-0.008795, 6);
    expect(g(0.9)).toBeCloseTo(0.005244, 6);
    expect(g(1)).toBeCloseTo(-0.010051, 6);
    const reply = call('plate_anchor_design_check', args);
    expect(reply.isError).toBe(true);
    const text = reply.content[0].text;
    expect(text).toMatch(/either no root or more than one in \[0, 1\]/);
    expect(text).not.toMatch(/no tau_a \/ su,D in \[0, 1\] satisfies/);
  });

  test('two roots are refused even when fixed-point iteration converges to the lower root', () => {
    const args = { ...CASE, dynamic_tension_kn: 10, neqv: 100, ucy0: 0.1, ocr: 10 };
    const g = x => x - (1100 / 1115) * ucyAt(x, 100, 0.1, 10);
    expect([0, 0.5, 1].map(x => Math.sign(g(x)))).toEqual([-1, 1, -1]);
    const reply = call('plate_anchor_design_check', args);
    expect(reply.isError).toBe(true);
    expect(reply.content[0].text).toMatch(/either no root or more than one in \[0, 1\]/);
  });

  test('three roots give conflicting resistance verdicts even though the end signs differ', () => {
    const args = { ...CASE, static_resistance_kn: 2000, dynamic_tension_kn: 100, neqv: 5, ucy0: 0.07, ocr: 29 };
    const td = 1000 * 1.10 + 100 * 1.50;
    const ratio = 1100 / td;
    const g = x => x - ratio * ucyAt(x, 5, 0.07, 29);
    expect([0, 0.2, 0.5, 1].map(x => Math.sign(g(x)))).toEqual([-1, 1, -1, 1]);
    // At a root Rd = Rs x / (ratio gamma_m). Only the last bracket can give a pass.
    expect(2000 * 0.5 / (ratio * 1.40)).toBeLessThan(td);
    expect(g(0.8)).toBeLessThan(0);
    expect(2000 * 0.8 / (ratio * 1.40)).toBeGreaterThan(td);

    const reply = call('plate_anchor_design_check', args);
    expect(reply.isError).toBe(true);
    expect(reply.content[0].text).toMatch(/more than one in \[0, 1\].*Ucy is not established/);
    expect(reply.content[0].text).not.toMatch(/same sign/);
    expect(reply.structuredContent).toBeUndefined();
  });

  test('two crossings inside a single 0.001 interval cannot be skipped', () => {
    const args = { ...CASE, static_resistance_kn: 2000, dynamic_tension_kn: 100, neqv: 5, ucy0: 0.092775534, ocr: 29 };
    const g = x => x - (1100 / 1250) * ucyAt(x, 5, args.ucy0, 29);
    expect([0.267, 0.2679, 0.268, 1].map(x => Math.sign(g(x)))).toEqual([-1, 1, -1, 1]);
    const reply = call('plate_anchor_design_check', args);
    expect(reply.isError).toBe(true);
    expect(reply.content[0].text).toMatch(/more than one in \[0, 1\].*Ucy is not established/);

    // Just above the local maximum of Ucy0(x), only the high root remains.
    expect(ok({ ...args, ucy0: 0.092775554 }).tau_ratio).toBeCloseTo(0.900421714, 8);
  });

  test('a near-tangent root unresolved at solver precision withholds the entire result', () => {
    // Solve g = g' = 0 near x = 0.267859 at Td,mean / Td = 0.88, then round Ucy0.
    const args = { ...CASE, dynamic_tension_kn: 100, neqv: 5, ucy0: 0.0927755442432, ocr: 29 };
    const reply = call('plate_anchor_design_check', args);
    expect(reply.isError).toBe(true);
    expect(reply.content[0].text).toMatch(/cannot establish a unique root.*Ucy is not established/);
    expect(reply.structuredContent).toBeUndefined();
  });

  test('direct calls enforce the same scalar types and required fields as the server', () => {
    for (const field of Object.keys(tool.inputSchema.properties)) {
      for (const value of [true, false, null, NaN, Infinity, '1', 'bad', '2026-12-30', 'PT1S', [], { re: 1, im: 0 }]) {
        expect(() => tool.compute({ ...CASE, [field]: value })).toThrow(new RegExp(field));
      }
    }
    for (const field of tool.inputSchema.required) {
      const { [field]: omitted, ...incomplete } = CASE;
      expect(() => tool.compute(incomplete)).toThrow(new RegExp(field));
    }
    expect(() => tool.compute({ ...CASE, mean_tension_kn: 0, dynamic_tension_kn: 0 })).toThrow(/at least one/);
  });

  test('a verdict withheld by the unit check is reported as withheld, not as a failed check', () => {
    // 1 + 0.5 kN is under the 20 kN unit range: Td = 1.85 kN against Rd 1878.126 kN, so the passing verdict is withheld.
    const args = { ...CASE, mean_tension_kn: 1, dynamic_tension_kn: 0.5 };
    const reply = out(args);
    expect(reply.result.resistance_adequate).toBeNull();
    expect(reply.warnings.some(w => /withheld until the units are confirmed/.test(w))).toBe(true);
    const text = answer({ tool: 'plate_anchor_design_check', inputs: args, result: reply.result, pass: null });
    expect(text).toMatch(/verdict on Rd - Td >= 0 is withheld/);
    expect(text).not.toMatch(/does not meet/);
    expect(answer({ tool: 'plate_anchor_design_check', inputs: CASE, result: ok(CASE), pass: true })).toMatch(/so the anchor meets/);
  });

  test('the standard interpretation is marked as assumed pending source confirmation', () => {
    const reply = tool.compute(CASE);
    expect(reply.citations[0].note).toMatch(/assumed, not yet confirmed against an official copy/);
    expect(reply.citations[0].note).toMatch(/reproduce Figures 3-4 and 3-5 is also assumed/);
    expect(out(CASE).assumptions.some(a => /safe side; that reading is assumed pending source confirmation/.test(a))).toBe(true);
  });
});
