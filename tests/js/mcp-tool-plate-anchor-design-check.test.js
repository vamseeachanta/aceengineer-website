/**
 * plate_anchor_design_check: tests specific to this tool. Shared checks run in mcp-server.test.js.
 *
 * Comparators are written by hand from DNV-RP-E302 (December 2002) Eq. (2.2), Table 3-1, Eqs. (3.11)-(3.19) and
 * (3.20)-(3.21), as digitalmodel reads them, or are the values pinned by
 * tests/geotechnical/test_plate_anchor_cyclic_7320.py of digitalmodel. No expected value is read from the tool.
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');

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

  test('no root of x = (Td,mean / Td) Ucy(x) in [0, 1] is refused, not extrapolated', () => {
    const reply = call('plate_anchor_design_check', { ...CASE, dynamic_tension_kn: 0, ucy0: 3 });
    expect(reply.isError).toBe(true);
    expect(reply.content[0].text).toMatch(/Ucy is not established/);
  });
});
