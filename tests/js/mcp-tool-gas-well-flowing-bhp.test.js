/**
 * gas_well_flowing_bhp: tests specific to this tool. Shared checks run in mcp-server.test.js.
 *
 * Comparators are the three golden cases of digitalmodel issue 7836: the legacy workbooks' own formulas evaluated with
 * synthetic inputs, as pinned in digitalmodel tests/production_engineering/test_gas_well_bhp.py. They are independent
 * of this tool and of the digitalmodel port. Cases 1 and 3 are vertical, so exact radians and the workbook's theta/57.3
 * agree and every intermediate holds to 1e-6; case 2 (20 deg) holds the pressures to 1e-5.
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');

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

  test('every returned Cullender-Smith step satisfies its own equation (#596 read, point 1)', () => {
    for (const [a] of CASES) {
      const { result: r } = ok(a);
      const rhs = 18.75 * a.gas_sg * a.md_ft;
      expect(Math.abs((r.pmf_cs_psia - a.whp_psia) * (r.i_mf + r.i_hf) / rhs - 1)).toBeLessThan(1e-9);
      expect(Math.abs((r.pwf_cs_psia - r.pmf_cs_psia) * (r.i_wf + r.i_mf) / rhs - 1)).toBeLessThan(1e-9);
    }
  });

  test('the published Cullender-Smith allowance is the one applied: 1e-9 relative plus 1e-11 p_lo |I_lo + I_up| (#676 read 2, point 1)', () => {
    // Golden case 1 at 89.99 deg and zero rate: the second step gives (1000.0310280 - 1000.0160668) x (3369025.10 +
    // 3147807.14) = 97500.002086 against 18.75 x 0.65 x 8000 = 97500, a miss of 2.14e-8 relative, beyond 1e-9 alone.
    // The bisection term 1e-11 x 1000.031 x 6516832.24 = 0.06517 makes the allowance (0.0000975 + 0.06517)/97500 = 6.69e-7.
    const envelope = ok({ ...CASES[0][0], inclination_deg: 89.99, rate_mmscfd: 0 });
    const r = envelope.result;
    const rhs = 18.75 * 0.65 * 8000;
    const miss = Math.abs((r.pwf_cs_psia - r.pmf_cs_psia) * (r.i_wf + r.i_mf) - rhs);
    expect(miss / rhs).toBeGreaterThan(2e-8);
    expect(miss / rhs).toBeLessThan(2.2e-8);
    const allowance = 1e-9 * rhs + 1e-11 * r.pwf_cs_psia * Math.abs(r.i_wf + r.i_mf);
    expect(Math.abs(allowance / rhs - 6.694e-7)).toBeLessThan(1e-10);
    expect(miss).toBeLessThan(allowance);
    // The pressure itself is accurate: the static column at s ~ 0.0375 sg L cos(theta)/(T z) is p_hf exp(s/2).
    expect(Math.abs(r.pwf_cs_psia / r.pwf_atz_psia - 1)).toBeLessThan(1e-6);
    expect(envelope.method.description)
      .toMatch(/1e-9 x 18\.75 sg L plus 1e-11 p_lo \|I_lo \+ I_up\|/);
  });

  test('a negative z at high reduced temperature is refused without advice to heat the well or lighten the gas (#676 read 2, point 2)', () => {
    // gas_sg 0.56: Ppc = 677 + 8.4 - 11.76 = 673.64 psia, Tpc = 168 + 182 - 3.92 = 346.08 degR. At 470 degF,
    // Tpr = 930/346.08 = 2.6872 and C = 0.132 - 0.32 log10(2.6872) < 0; at Ppr 14.8999 z = -0.3138. At that pressure a
    // hotter well (475 degF, z = -0.6186) or a lighter gas (0.555, z = -0.5658) is worse, and both calls are refused too.
    const a = { ...CASES[0][0], gas_sg: 0.56, bht_f: 470, whp_psia: 7000, md_ft: 18000 };
    for (const b of [a, { ...a, bht_f: 475 }, { ...a, gas_sg: 0.555 }]) {
      const reply = run(b);
      expect(reply.isError).toBe(true);
      expect(reply.content[0].text).toMatch(/Brill-Beggs z is not positive/);
      expect(reply.content[0].text).toMatch(/check the input conditions \(gas_sg, wht_f, bht_f, whp_psia, md_ft\) and use a z correlation valid at this temperature and pressure/);
      expect(reply.content[0].text).not.toMatch(/raise the temperature|lower gas_sg/);
    }
    expect(run(a).content[0].text).toMatch(/\(-0\.3138\) at Tpr 2\.6872, Ppr 14\.8999/);
  });

  test('near horizontal the average T-z answer keeps its friction term (#596 read, point 2)', () => {
    // 89.99999999999999 deg: s = 1.0054e-16 and exp(s) - 1 rounds to 0, which dropped friction and returned p_hf.
    // With expm1 the answer tends to the horizontal limit p^2 = p_hf^2 + 6.67e-4 (0.0375 sg L/(T z)) f q_M^2 z^2 T^2/d^5.
    const a = { ...CASES[0][0], inclination_deg: 89.99999999999999 };
    const { result: r } = ok(a);
    expect(r.s).toBeGreaterThan(0);
    expect(r.s).toBeLessThan(1e-15);
    expect(Math.abs(r.pwf_atz_psia - 1064.586654)).toBeLessThan(1e-5);
    expect(Math.abs(r.pwf_cs_psia - 1064.496984)).toBeLessThan(1e-5);
    // The horizontal limit, evaluated at the returned z_avg, gives the same pressure.
    const qM = 3000;
    const limit = Math.sqrt(1e6 + (6.67e-4 * 0.0375 * 0.65 * 8000 * r.f_moody * qM * qM * r.z_avg * r.t_avg_r) / 2.441 ** 5);
    expect(Math.abs(r.pwf_atz_psia / limit - 1)).toBeLessThan(1e-9);
  });

  // Input domain of compute and crossCheck: the nine fields of inputSchema, each a finite JSON number in its range, as
  // checked by mcp-server/validate.js before either runs. The JSON forms of booleans, None, NaN, timedeltas, datetimes,
  // complex values, masked entries and malformed text are refused for every field.
  const NOT_NUMBERS = [true, false, null, NaN, Infinity, '1', '3 MMscf/d', 'P1D', '2026-12-26T00:00:00', '1+2j',
    { real: 1, imag: 2 }, { mask: true, data: 1 }, [1]];
  test.each(Object.keys(CASES[0][0]))('%s refuses every value that is not a finite number', field => {
    for (const bad of NOT_NUMBERS) {
      const reply = run({ ...CASES[0][0], [field]: bad });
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
