/**
 * gas_well_flowing_bhp: tests specific to this tool. Shared checks run in mcp-server.test.js.
 *
 * Comparators are the three golden cases of digitalmodel issue 7836: the legacy workbooks' own formulas evaluated with
 * synthetic inputs, as pinned in digitalmodel tests/production_engineering/test_gas_well_bhp.py. They are independent
 * of this tool and of the digitalmodel port. Cases 1 and 3 are vertical, so exact radians and the workbook's theta/57.3
 * agree and every intermediate holds to 1e-6; case 2 (20 deg) holds the pressures to 1e-5.
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');
const { validate } = require('../../mcp-server/validate');

const args = ([sg, d, e, L, th, p, th_, tw, q]) => ({
  gas_sg: sg, tubing_id_in: d, rel_roughness: e, md_ft: L, inclination_deg: th, whp_psia: p, wht_f: th_, bht_f: tw, rate_mmscfd: q,
});
const CASES = [
  [args([0.65, 2.441, 0.0007, 8000, 0, 1000, 120, 180, 3]), {
    ppc_psia: 670.90625, tpc_r: 373.96875, f_moody: 0.018028, z_avg: 0.888923, s: 0.359617, pwf_atz_psia: 1261.620214,
    i_hf: 384.920529, i_mf: 373.036638, i_wf: 362.447734, z_wf: 0.900302, pmf_cs_psia: 1128.635237, pwf_cs_psia: 1261.200936,
  }],
  [args([0.7, 1.995, 0.0005, 12000, 20, 1500, 100, 240, 5]), { pwf_atz_psia: 2431.823237, pwf_cs_psia: 2423.656563 }],
  [args([0.6, 2.992, 0.0004, 6000, 0, 500, 80, 160, 1.5]), {
    ppc_psia: 672.5, tpc_r: 358.5, f_moody: 0.015887, z_avg: 0.944944, s: 0.24632, pwf_atz_psia: 572.86085,
    i_hf: 915.347691, i_mf: 925.313074, i_wf: 934.202191, z_wf: 0.954949, pmf_cs_psia: 536.671613, pwf_cs_psia: 572.971396,
  }],
];
const PRESSURES = ['pwf_atz_psia', 'pwf_cs_psia', 'pmf_cs_psia'];

describe('gas_well_flowing_bhp', () => {
  const tool = TOOLS.find(t => t.name === 'gas_well_flowing_bhp');
  const { call } = server();
  const run = a => call('gas_well_flowing_bhp', a);
  const ok = a => run(a).structuredContent;

  test('Cullender-Smith finds the positive-z root before the pole at 16651 psia', () => {
    const { result: r } = ok(args([0.56, 4, 0.0005, 18000, 0, 2500, 150, 480, 5]));
    expect(r.pwf_atz_psia).toBeCloseTo(3212.6074, 3);
    expect(r.pwf_cs_psia).toBeCloseTo(3287.2014, 3);
    expect(r.z_wf).toBeCloseTo(0.816572, 6);
    expect((r.pmf_cs_psia - 2500) * (r.i_hf + r.i_mf)).toBeCloseTo(189000, 4);
    expect((r.pwf_cs_psia - r.pmf_cs_psia) * (r.i_mf + r.i_wf)).toBeCloseTo(189000, 4);
  });

  test('a step that reaches the positive-z boundary without a root is refused', () => {
    const reply = run(args([0.60, 4, 0.0005, 18000, 0, 7000, 100, 500, 5]));
    expect(reply.isError).toBe(true);
    expect(reply.content[0].text).toMatch(/positive-z root/);
  });

  test('warns when both pressures agree within 1% but differ from depth refinement by over 3%', () => {
    // Independent RK4 integration of dp/dL = 18.75 sg/I gives 5028.799 psia at 512 and 1024 steps.
    const { result: r, warnings } = ok(args([0.65, 2.441, 0.0007, 20000, 0, 1000, 60, 340, 20]));
    expect(r.pwf_atz_psia).toBeCloseTo(5187.23, 2);
    expect(r.pwf_cs_psia).toBeCloseTo(5218.43, 2);
    expect(warnings.join(' ')).toMatch(/average T-z.*3\.12%.*Cullender-Smith.*3\.77%/i);
  });

  test('one method exceeding 1% is enough for a depth warning', () => {
    const well = args([0.65, 2.441, 0.0007, 8000, 0, 1000, 60, 340, 20]);
    expect(ok(well).warnings.join(' ')).toMatch(/average T-z.*0\.83%.*Cullender-Smith.*1\.04%/i);
    expect(ok({ ...well, md_ft: 7000 }).warnings.join(' ')).not.toMatch(/depth refinement/i);
  });

  test('the tool is listed, ports both digitalmodel methods, and its example is golden case 1', () => {
    expect(tool).toBeDefined();
    expect(tool.portedFrom).toEqual([
      'digitalmodel.production_engineering.gas_well_bhp.gas_bhp_average_tz',
      'digitalmodel.production_engineering.gas_well_bhp.gas_bhp_cullender_smith',
    ]);
    expect(tool.example).toEqual(CASES[0][0]);
  });

  test.each([0, 1, 2])('issue 7836 golden case %#: pressures within 1e-5, intermediates within 1e-6 (6 decimals)', i => {
    const [a, gold] = CASES[i];
    const { result: r } = ok(a);
    for (const [key, value] of Object.entries(gold)) {
      const rel = PRESSURES.includes(key) ? 1e-5 : 1e-6;
      expect([key, Math.abs(r[key] - value) <= Math.max(rel * Math.abs(value), 6e-7)]).toEqual([key, true]);
    }
  });

  test('zero rate: the average T-z answer is the static column p_hf exp(s/2)', () => {
    const { result: r } = ok({ ...CASES[0][0], rate_mmscfd: 0 });
    expect(Math.abs(r.pwf_atz_psia / (1000 * Math.exp(r.s / 2)) - 1)).toBeLessThan(1e-9);
    expect(Math.abs(r.pwf_cs_psia / r.pwf_atz_psia - 1)).toBeLessThan(5e-3);
  });

  test('near horizontal, friction survives even when exp(s) rounds to one', () => {
    const well = { ...CASES[0][0], inclination_deg: 89.99999999999999 };
    const { result: r } = ok(well);
    expect(r.s).toBeGreaterThan(0);
    expect(Math.exp(r.s)).toBe(1);
    // As cos(theta) tends to zero, (exp(s) - 1) / cos(theta) tends to 0.0375 sg L / (T z).
    const limit = Math.sqrt(well.whp_psia ** 2 + 6.67e-4 * 0.0375 * well.gas_sg * well.md_ft
      * r.f_moody * (1000 * well.rate_mmscfd) ** 2 * r.z_avg * r.t_avg_r / well.tubing_id_in ** 5);
    expect(r.pwf_atz_psia).toBeCloseTo(1064.586654, 6);
    expect(r.pwf_atz_psia).toBeCloseTo(limit, 6);
    expect(r.pwf_cs_psia).toBeCloseTo(1064.496984, 6);
    // Direct integration of d(p²)/dL = 0.0375 sg [p² cos(theta)/(zT) + 666.6 f q² zT/d⁵]
    // with local z and a linear 580–640 degR profile gives 1064.542585 psia (DOP853, max step L/16 to L/1024).
    for (const p of [r.pwf_atz_psia, r.pwf_cs_psia]) {
      expect(Math.abs(p - 1064.542585)).toBeLessThan(0.05);
    }
  });

  test('a wellhead temperature below the Brill-Beggs range (Tpr <= 0.92) is refused', () => {
    // gas_sg 1.5: Tpc = 168 + 487.5 - 28.125 = 627.375 degR; (100 + 460) / 627.375 = 0.8926.
    const reply = run({ ...CASES[0][0], gas_sg: 1.5, wht_f: 100 });
    expect(reply.isError).toBe(true);
    expect(reply.content[0].text).toMatch(/Brill-Beggs z needs Tpr > 0\.92, got 0\.8926/);
  });

  test('the refusal names the colder endpoint, in either temperature order (#596 read, point 3)', () => {
    // gas_sg 1.2: Tpc = 168 + 390 - 18 = 540 degR. Wellhead 120 degF: 580/540 = 1.0741; bottom 20 degF: 480/540 = 0.8889.
    const cold = run({ ...CASES[0][0], gas_sg: 1.2, bht_f: 20 });
    expect(cold.isError).toBe(true);
    expect(cold.content[0].text).toMatch(/bht_f: Brill-Beggs z needs Tpr > 0\.92, got 0\.8889/);
    // Raising the wellhead temperature leaves the bottom the colder end; the refusal still names bht_f.
    expect(run({ ...CASES[0][0], gas_sg: 1.2, wht_f: 300, bht_f: 20 }).content[0].text).toMatch(/bht_f: .*got 0\.8889/);
    // Swapped order: wellhead 20 degF, bottom 180 degF; the wellhead is the colder end.
    expect(run({ ...CASES[0][0], gas_sg: 1.2, wht_f: 20 }).content[0].text).toMatch(/wht_f: .*got 0\.8889/);
    // Equal temperatures: (20 + 460)/540 = 0.8889 at both ends; the wellhead is named.
    expect(run({ ...CASES[0][0], gas_sg: 1.2, wht_f: 20, bht_f: 20 }).content[0].text).toMatch(/wht_f: .*got 0\.8889/);
  });

  test('a nonpositive Brill-Beggs z is refused, not integrated through (#596 read, point 1)', () => {
    // gas_sg 1.2: Tpc = 540 degR, Ppc = 677 + 18 - 54 = 641 psia. Wellhead (37 + 460)/540 = 0.920370 passes the Tpr
    // check, but z at 800 psia is -0.224831: I_hf = -136.356 and bisection converged on the pole I_mf = -I_hf.
    const a = { ...CASES[0][0], gas_sg: 1.2, wht_f: 37, whp_psia: 800 };
    const reply = run(a);
    expect(reply.isError).toBe(true);
    expect(reply.content[0].text).toMatch(/Brill-Beggs z is not positive/);
  });

  test('average T-z rejects a negative mean z even when the pressure residual rounds to zero', () => {
    // At 800 psia the wellhead z is positive, but the mean at 508.5 degR gives z = -0.055328.
    const reply = run(args([1.2, 2.441, 0.0007, 10, 89.99999999999999, 800, 60, 37, 0]));
    expect(reply.isError).toBe(true);
    expect(reply.content[0].text).toMatch(/Brill-Beggs z is not positive \(-0\.0553\) at Tpr 0\.9417/);
  });

  test('average T-z rejects a pressure that exhausts bisection without satisfying its equation', () => {
    // Static column with z near 1. The root is about 1.17e-80 psia, far below 5000 / 2^201.
    const reply = run({ ...CASES[0][0], whp_psia: 1e-80, rate_mmscfd: 0 });
    expect(reply.isError).toBe(true);
    expect(reply.content[0].text).toMatch(/average T-z.*pressure equation.*whp_psia/i);
  });

  test('every returned Cullender-Smith step satisfies its own equation (#596 read, point 1)', () => {
    for (const [a] of CASES) {
      const { result: r } = ok(a);
      const rhs = 18.75 * a.gas_sg * a.md_ft;
      expect(Math.abs((r.pmf_cs_psia - a.whp_psia) * (r.i_mf + r.i_hf) / rhs - 1)).toBeLessThan(1e-9);
      expect(Math.abs((r.pwf_cs_psia - r.pmf_cs_psia) * (r.i_wf + r.i_mf) / rhs - 1)).toBeLessThan(1e-9);
    }
  });

  test('the published Cullender-Smith allowance covers bisection near horizontal at zero rate', () => {
    // The second step gives 97500.002086 against 18.75 x 0.65 x 8000 = 97500.
    // The pressure term adds 1e-12 x 1000.031028 x 6516832.239 = 0.00651703.
    const envelope = ok({ ...CASES[0][0], inclination_deg: 89.99, rate_mmscfd: 0 });
    const r = envelope.result;
    const rhs = 18.75 * 0.65 * 8000;
    const miss = Math.abs((r.pwf_cs_psia - r.pmf_cs_psia) * (r.i_wf + r.i_mf) - rhs);
    expect(miss / rhs).toBeGreaterThan(2e-8);
    expect(miss / rhs).toBeLessThan(2.2e-8);
    const allowance = 1e-9 * rhs + 1e-12 * r.pwf_cs_psia * (r.i_wf + r.i_mf);
    expect(Math.abs(allowance / rhs - 6.78414e-8)).toBeLessThan(1e-13);
    expect(miss).toBeLessThan(allowance);
    // The pressure itself is accurate: the static column at s ~ 0.0375 sg L cos(theta)/(T z) is p_hf exp(s/2).
    expect(Math.abs(r.pwf_cs_psia / r.pwf_atz_psia - 1)).toBeLessThan(1e-6);
    expect(envelope.method.description).toContain('1e-9 p_wf^2');
    expect(envelope.method.description).toContain('1e-9 x 18.75 sg L plus 1e-12 p_lo (I_lo + I_up)');
    expect(envelope.method.description).toContain('6.78e-8');
  });

  test('a hot well without a positive-z root gets input names and no advice to heat it or lighten the gas', () => {
    // At 470 degF, Tpr = 930/346.08 = 2.6872 and C < 0. Heating the gas can make z more negative.
    const a = { ...CASES[0][0], gas_sg: 0.56, bht_f: 470, whp_psia: 7000, md_ft: 18000 };
    for (const b of [a, { ...a, bht_f: 475 }, { ...a, gas_sg: 0.555 }]) {
      const reply = run(b);
      expect(reply.isError).toBe(true);
      expect(reply.content[0].text).toMatch(/No positive-z root.*Cullender-Smith.*gas_sg.*bht_f.*whp_psia/);
      expect(reply.content[0].text).toMatch(/use a z correlation valid at this temperature and pressure/i);
      expect(reply.content[0].text).not.toMatch(/raise the temperature|lower gas_sg|Correct the inputs named above/);
    }
  });

  // Input domain of compute and crossCheck: the nine fields of inputSchema, each a finite number in its range, as
  // checked by mcp-server/validate.js before either runs. mcp-server/coerce.js first reads plain number text ("8000")
  // as that number (#925); the next test checks it. The JSON forms of booleans, None, NaN, timedeltas, datetimes,
  // complex values, masked entries and malformed text are refused for every field.
  const NOT_NUMBERS = [true, false, null, NaN, Infinity, -Infinity, '', ' ', '3 MMscf/d', '1,000', 'NaN', 'Infinity',
    '0x10', '1e', '--1', 'P1D', '2026-12-26T00:00:00', '12:00:00', '1+2j', { real: 1, imag: 2 },
    { mask: true, data: 1 }, [], [1], ['1']];
  test.each(Object.keys(CASES[0][0]))('%s sent as plain number text gives the same reply as the number', field => {
    const number = run(CASES[0][0]);
    expect(number.isError).toBeFalsy();
    for (const text of [String(CASES[0][0][field]), ` ${CASES[0][0][field]} `]) {
      const { _meta, ...reply } = run({ ...CASES[0][0], [field]: text });
      expect(reply).toEqual(number);
      expect(_meta['com.aceengineer/text_read_as_values']).toEqual([field]);
    }
  });
  test.each(Object.keys(CASES[0][0]))('%s is required and must be a finite number', field => {
    const { [field]: omitted, ...rest } = CASES[0][0];
    expect(run(rest).content[0].text).toContain(field + ': field required');
    for (const bad of NOT_NUMBERS) {
      const input = { ...rest, [field]: bad };
      // Check non-finite numbers before JSON serialization turns them into null.
      expect(validate(tool.inputSchema, input)).toContain(field + ': must');
      const reply = run(input);
      expect([field, String(bad), reply.isError]).toEqual([field, String(bad), true]);
      expect(reply.content[0].text).toMatch(new RegExp(`^Input refused\\. ${field}: must`));
    }
  });

  test('the references are named unconfirmed and the units are US field units', () => {
    const envelope = ok(CASES[0][0]);
    expect(envelope.method.references.join(' ')).toMatch(/Cullender and Smith \(1956\)/);
    expect(envelope.warnings.join(' ')).toMatch(/not confirmed/);
  });
});
