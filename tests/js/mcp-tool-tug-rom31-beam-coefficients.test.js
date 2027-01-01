/**
 * tug_rom31_beam_coefficients: tests specific to this tool. Shared checks run in mcp-server.test.js.
 *
 * Comparators are the ROM 3.1-99 values and forms themselves (Puertos del Estado, Spanish edition, values and
 * locators only), as in tests/tug/test_rom31_beam_coefficients_7718.py of digitalmodel: Table 4.1 C_VF 1.0 to 1.3
 * and K_ev at 90 deg, Table 4.1 simplified wind force C_VF V^2 A / 16000 [t], Table 4.2 C_CT on A_LC = Lpp D,
 * Table 4.3 C_r on A_TCF = (Lpp + 2D) B, and 5.7.3 a) holding factor 1.25. Each expected value below is written
 * from those forms by hand, not read from the tool or the digitalmodel port.
 */
const fs = require('node:fs');
const path = require('node:path');
const { server, TOOLS, ROOT } = require('./mcp-tools/_helpers');

// UFC Figure 4-5 destroyer windage on the Figure 4-11 FFG-7 hull, generic 135.6 m overall length.
const CASE = {
  wind_area_m2: 2239, loa_m: 135.6, superstructure: 'centred', loading: 'full_load',
  c_ct: 1, lpp_m: 124.36, beam_m: 11.58, draft_m: 4.389,
};
const LPP = 124.36;
const B = 11.58;
const D = 4.389;
const FRICTION_RATIO = ((LPP + 2 * D) * B) / (LPP * D);

describe('tug_rom31_beam_coefficients', () => {
  const tool = TOOLS.find(t => t.name === 'tug_rom31_beam_coefficients');
  const { call } = server();
  const run = args => call('tug_rom31_beam_coefficients', args);
  const ok = args => run(args).structuredContent;

  test('the tool is listed and its example is the destroyer windage on the FFG-7 hull', () => {
    expect(tool).toBeDefined();
    expect(tool.example).toEqual(CASE);
    expect(tool.portedFrom).toEqual([
      'digitalmodel.tug.rom31_beam_coefficients.beam_coefficients',
      'digitalmodel.tug.rom31_beam_coefficients.current_transverse_factor',
    ]);
  });

  test('the worked example identifies the waterline length and the assumed length between perpendiculars', () => {
    const page = fs.readFileSync(path.join(ROOT, 'docs/mcp/tools/tug_rom31_beam_coefficients.md'), 'utf8');
    expect(page).toMatch(/Figure 4-11.*124\.36 m waterline length/);
    for (const prompt of [page.match(/^> .+$/m)[0], tool.catalog.page.example]) {
      expect(prompt).toMatch(/assume.*length between perpendiculars.*124\.36 m waterline length/i);
    }
  });

  test('Table 4.1 simplified form: C_y = C_VF, 1.3 by default (no model tests), spread 1.0 to 1.3', () => {
    const { result: r } = ok(CASE);
    expect(r.wind_cy).toBe(1.3);
    expect(r.wind_cy_cvf_1_0).toBe(1.0);
    expect(r.wind_cy_cvf_1_3).toBe(1.3);
    expect(r.wind_area_m2).toBe(2239);
    // 22 m/s on 1000 m^2: the drag form with rho = 1.225 kg/m3 and g = 9.81 is the 1/16000 form within 0.11 %.
    const dragT = (0.5 * r.air_density_kg_m3 * 22 ** 2 * 1000 * r.wind_cy) / 1000 / 9.81;
    expect(Math.abs(dragT / ((1.3 * 22 ** 2 * 1000) / 16000) - 1)).toBeLessThan(1.1e-3);
    expect(ok({ ...CASE, wind_form_factor: 1.0 }).result.wind_cy).toBe(1.0);
  });

  test('Table 4.1 K_ev at 90 deg: yaw C_n = K_ev C_VF about the CG, spread over ballast and full load', () => {
    const rows = [
      ['centred', 'ballast', -0.02], ['centred', 'full_load', 0.02],
      ['forward', 'ballast', -0.04], ['forward', 'full_load', 0.16],
      ['aft', 'ballast', -0.04], ['aft', 'full_load', -0.16],
    ];
    for (const [superstructure, loading, kev] of rows) {
      const r = ok({ ...CASE, superstructure, loading }).result;
      expect(r.wind_kev).toBe(kev);
      expect(r.wind_cn).toBeCloseTo(1.3 * kev, 12);
    }
    const r = ok({ ...CASE, superstructure: 'forward' }).result;
    expect([r.wind_cn_low, r.wind_cn_high]).toEqual([1.3 * -0.04, 1.3 * 0.16]);
  });

  test('Tables 4.2 and 4.3: current C_y = C_CT + C_r (Lpp + 2D) B / (Lpp D) on A_LC = Lpp D, K_ec = 0', () => {
    const { result: r } = ok(CASE);
    expect(r.cur_area_m2).toBeCloseTo(LPP * D, 9);
    expect(r.cur_friction_part).toBeCloseTo(0.004 * FRICTION_RATIO, 12);
    expect(r.cur_cy).toBeCloseTo(1 + 0.004 * FRICTION_RATIO, 12);
    expect(r.cur_cy_new_hull).toBeCloseTo(1 + 0.001 * FRICTION_RATIO, 12);
    expect(r.cur_cy_in_service).toBeCloseTo(r.cur_cy, 12);
    expect(r.cur_cn).toBe(0);
    const shallow = ok({ ...CASE, c_ct: 6, friction_coef: 0.001 }).result;
    expect(shallow.cur_cy).toBeCloseTo(6 + 0.001 * FRICTION_RATIO, 12);
  });

  test('a centre of gravity forward of midships moves both yaw coefficients to midships by (x_g / L) C_y', () => {
    const r = ok({ ...CASE, cg_fwd_m: -2 }).result;
    expect(r.wind_cn).toBeCloseTo(1.3 * 0.02 + (-2 / 135.6) * 1.3, 12);
    expect(r.cur_cn).toBeCloseTo((-2 / 135.6) * (1 + 0.004 * FRICTION_RATIO), 12);
    expect(r.yaw_about).toBe('midships');
    expect(ok(CASE).result.yaw_about).toBe('centre_of_gravity');
  });

  test('ROM densities and the 5.7.3 a) holding factor are reported, not applied', () => {
    const { result: r } = ok(CASE);
    expect(r.holding_load_factor).toBe(1.25);
    expect(r.air_density_kg_m3).toBeCloseTo(1.225, 12);
    expect(r.water_density_kg_m3).toBeCloseTo(1030, 9);
    expect(r.length_m).toBe(135.6);
  });

  test('the engine gaps reach the caller as warnings, and ROM 3.1-99 is cited with its locators', () => {
    const envelope = ok(CASE);
    const text = envelope.warnings.join(' ');
    expect(text).toMatch(/cg_fwd_m/);
    expect(text).toMatch(/C_CT curve against depth\/draft/);
    expect(text).toMatch(/push fractions in waves and with speed are not established/);
    expect(ok({ ...CASE, cg_fwd_m: 0 }).warnings.join(' ')).not.toMatch(/cg_fwd_m/);
    expect(envelope.method.references.join(' ')).toMatch(/ROM 3\.1-99.*Table 4\.1.*Table 4\.2.*Table 4\.3.*5\.7\.3 a\)/);
  });

  test('C_CT outside Table 4.2 and C_VF outside Table 4.1 are refused', () => {
    expect(run({ ...CASE, c_ct: 0.9 }).isError).toBe(true);
    expect(run({ ...CASE, c_ct: 6.5 }).isError).toBe(true);
    expect(run({ ...CASE, wind_form_factor: 1.4 }).isError).toBe(true);
    expect(run({ ...CASE, superstructure: 'midships' }).isError).toBe(true);
  });

  // Table 4.2 graph readings (p. 134) as tabulated in digitalmodel CURRENT_TRANSVERSE_FACTOR_CURVE (assumed pending
  // verification): depth/draft 2.5 gives 1.93 and 3.0 gives 1.67, reading uncertainty 0.03 at both.
  const { c_ct: _omit, ...NO_CCT } = CASE;

  test('water_depth_m gives C_CT from the Table 4.2 curve: 2.75 x draft interpolates to 1.80 +/- 0.03', () => {
    const envelope = ok({ ...NO_CCT, water_depth_m: 2.75 * D });
    const r = envelope.result;
    expect(r.depth_draft_ratio).toBeCloseTo(2.75, 12);
    expect(r.c_ct).toBeCloseTo(1.93 + 0.5 * (1.67 - 1.93), 12);
    expect(r.c_ct_uncertainty).toBeCloseTo(0.03, 12);
    expect(r.c_ct_status).toBe('assumed');
    expect(r.cur_cy).toBeCloseTo(1.8 + 0.004 * FRICTION_RATIO, 12);
    expect(envelope.warnings.join(' ')).toMatch(/Table 4\.2 graph \(p\. 134\).*assumed/);
  });

  test('a caller C_CT is reported as given, and deep water beyond 7.0 x draft takes the assumed 1.00', () => {
    const given = ok(CASE).result;
    expect([given.c_ct, given.c_ct_status, given.c_ct_uncertainty, given.depth_draft_ratio]).toEqual([1, 'given', null, null]);
    const deep = ok({ ...NO_CCT, water_depth_m: 100 });
    expect([deep.result.c_ct, deep.result.c_ct_uncertainty]).toEqual([1, null]);
    expect(deep.warnings.join(' ')).toMatch(/Beyond depth\/draft 7\.0 the deep-water value 1\.00 is assumed/);
  });

  test('C_CT is refused below 1.2 x draft, with depth below the draft, and with both or neither input', () => {
    expect(run({ ...NO_CCT, water_depth_m: 1.1 * D }).isError).toBe(true);
    expect(run({ ...NO_CCT, water_depth_m: 0.9 * D }).isError).toBe(true);
    expect(run({ ...CASE, water_depth_m: 20 }).isError).toBe(true);
    expect(run(NO_CCT).isError).toBe(true);
  });
});
