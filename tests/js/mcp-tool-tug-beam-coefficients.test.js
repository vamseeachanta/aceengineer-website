/**
 * tug_beam_coefficients: tests specific to this tool. Shared checks run in mcp-server.test.js.
 *
 * Comparators are the worked examples of UFC 4-159-03 (12 March 2020), values only, as in
 * tests/tug/test_ufc_beam_coefficients_7718.py of digitalmodel: the Figure 4-5 destroyer (Eq. 4-2,
 * Cyw = 0.940 C), the Figure 4-11 FFG-7 (chi = 14.89, C0 = 0.8489) and the Table 4-6 FFG-7 current
 * forces at 1.5 m/s. They are independent of this tool and of the digitalmodel port.
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');

// Figure 4-5 destroyer above water and Figure 4-11 FFG-7 below water, 15 m water depth.
const CASE = {
  wind_ship_type: 'typical', wind_yaw_row: 'others_midships_superstructure', current_hull: 'series_60',
  water_depth_m: 15, super_height_m: 23.9, hull_height_m: 6.43, super_area_m2: 1203, hull_area_m2: 1036.1, side_area_m2: 2239,
  lwl_m: 124.36, beam_m: 11.58, draft_m: 4.389, midship_coef: 0.78, volume_m3: 3555.7,
};
const CHI = 124.36 ** 2 * (0.78 * 11.58 * 4.389) / (11.58 * 3555.7);
const C0 = 0.22 * Math.sqrt(CHI);

describe('tug_beam_coefficients', () => {
  const tool = TOOLS.find(t => t.name === 'tug_beam_coefficients');
  const { call } = server();
  const run = args => call('tug_beam_coefficients', args);
  const ok = args => run(args).structuredContent;

  test('the tool is listed and its example is the destroyer and FFG-7 case', () => {
    expect(tool).toBeDefined();
    expect(tool.example).toEqual(CASE);
  });

  test('the wind method states only the verified beam shape factor', () => {
    const { description } = ok(CASE).method;
    expect(description).toContain('fyw = 1 at 90 deg');
    expect(description).not.toMatch(/sin\s*5t/);
  });

  test('Eq. 4-2 destroyer: Cyw = 0.940 C (Figure 4-5), so 0.92 x 0.940 for a typical ship at beam wind', () => {
    const { result: r } = ok(CASE);
    expect(r.wind_cy).toBeCloseTo(0.92 * 0.940, 3);
    expect(r.wind_cy_low / 0.82).toBeCloseTo(r.wind_cy / 0.92, 12);
    expect(r.wind_cy_high / 1.02).toBeCloseTo(r.wind_cy / 0.92, 12);
    expect(r.wind_cy_high).toBeCloseTo(0.958, 2);
    expect(r.wind_area_m2).toBe(2239);
  });

  test('Eq. 4-8 wind yaw at 90 deg, midships superstructure row (tz 90, a1 = a2 = 0.1): zero', () => {
    expect(ok(CASE).result.wind_cn).toBeCloseTo(0, 12);
    // Destroyer row: 0.12 sin(22 x 180/112 deg).
    const r = ok({ ...CASE, wind_yaw_row: 'destroyer' }).result;
    expect(r.wind_cn).toBeCloseTo(0.12 * Math.sin((22 * 180 / 112) * Math.PI / 180), 12);
  });

  test('Figure 4-11 FFG-7: chi = 14.89 and C0 = 0.8489; Eq. 4-10 at T/d = 4.389/15 with K = 2', () => {
    const { result: r } = ok(CASE);
    expect(r.chi).toBeCloseTo(14.89, 2);
    expect(C0).toBeCloseTo(0.8489, 3);
    const td = 4.389 / 15;
    expect(r.t_over_d).toBeCloseTo(td, 12);
    expect(r.cur_cy).toBeCloseTo(C0 + (3.2 - C0) * td ** 2, 12);
    expect(r.cur_cy_low).toBeCloseTo(C0 + (3.2 - C0) * td ** 5, 12);
    expect(r.cur_cy_high).toBeCloseTo(r.cur_cy, 12);
    expect(r.cur_area_m2).toBeCloseTo(124.36 * 4.389, 9);
  });

  test('the report labels the coefficient extrema across K, with the minimum at K = 5 here', () => {
    const { labels } = require('../../scripts/mcp/report-tools/tug_beam_coefficients');
    const { result } = ok(CASE);
    expect(result.cur_cy_low).toBeCloseTo(0.853971, 6);
    expect(result.cur_cy_high).toBeCloseTo(1.050215, 6);
    expect(labels.cur_cy_low[0]).toMatch(/minimum.*coefficient.*2, 3 and 5/i);
    expect(labels.cur_cy_high[0]).toMatch(/maximum.*coefficient.*2, 3 and 5/i);
  });

  test('Table 4-6 FFG-7 at 1.5 m/s: the current coefficient gives 1303 kN at T/d = 0.72 (rho_w 1026)', () => {
    const r = ok({ ...CASE, water_depth_m: 4.389 / 0.72 }).result;
    const force = 0.5 * 1026 * 1.5 ** 2 * r.cur_area_m2 * r.cur_cy / 1000;
    expect(Math.abs(force / 1303 - 1)).toBeLessThan(5e-3);
  });

  test('Eq. 4-25 and Table 4-10: current yaw = Cyc (a + 90 b), Series 60 a = -0.291, b = 0.00353', () => {
    const { result: r } = ok(CASE);
    expect(r.eccentricity_ratio).toBeCloseTo(-0.291 + 0.00353 * 90, 12);
    expect(r.cur_cn).toBeCloseTo(r.cur_cy * r.eccentricity_ratio, 12);
    expect(r.length_m).toBe(124.36);
  });

  test('the yaw sign convention and the ROM 3.1 spread are named as gaps', () => {
    const envelope = ok(CASE);
    expect(envelope.warnings.join(' ')).toMatch(/sign follows UFC 4-159-03 Figure 3-3/);
    expect(envelope.warnings.join(' ')).toMatch(/ROM 3\.1/);
    expect(envelope.method.references.join(' ')).toMatch(/UFC 4-159-03 \(12 March 2020\)/);
  });

  test('a draft deeper than the water is refused', () => {
    const reply = run({ ...CASE, water_depth_m: 4 });
    expect(reply.isError).toBe(true);
    expect(reply.content[0].text).toMatch(/draft_m: must not exceed water_depth_m/);
  });
});
