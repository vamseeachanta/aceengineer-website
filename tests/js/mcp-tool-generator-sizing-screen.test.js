/**
 * generator_sizing_screen: tests specific to this tool. Shared checks run in mcp-server.test.js.
 *
 * Comparators are worked by hand from the linear derating, the unit count and the impedance-method voltage dip,
 * as in tests/power/test_generator_sizing_8065.py of digitalmodel. No expected value is read from the tool.
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');

// Synthetic site: 1800 kW peak at 0.8 power factor, 1500 m, 40 C; 1000 kW units, 1 %/100 m above 1000 m,
// 0.5 %/C above 25 C, Xd'' 0.15 pu; a 400 kW step with 600 kVA of motor starting.
const CASE = {
  load_profile_kw: [900, 1800, 1200], step_load_kw: 400, motor_starting_kva: 600, power_factor: 0.8,
  altitude_m: 1500, ambient_temp_c: 40, redundancy: 'n+1', unit_rating_kw: 1000, altitude_derate_pct_per_100m: 1,
  derate_above_altitude_m: 1000, temp_derate_pct_per_c: 0.5, derate_above_temp_c: 25, xd_subtransient_pu: 0.15,
};
const MAKER = ['unit_rating_kw', 'altitude_derate_pct_per_100m', 'derate_above_altitude_m', 'temp_derate_pct_per_c',
  'derate_above_temp_c', 'xd_subtransient_pu'];

describe('generator_sizing_screen', () => {
  const tool = TOOLS.find(t => t.name === 'generator_sizing_screen');
  const { call } = server();
  const reply = args => call('generator_sizing_screen', args);
  const out = args => reply(args).structuredContent;
  const ok = args => out(args).result;

  test('the tool is listed, ports the digitalmodel screen and its example is the 1800 kW site', () => {
    expect(tool).toBeDefined();
    expect(tool.example).toEqual(CASE);
    expect(tool.portedFrom).toEqual(['digitalmodel.power.generator_sizing.generator_sizing_screen']);
  });

  test('derating 0.95 x 0.925 = 0.87875; 1800 / 0.87875 = 2048.364 kW on 3 running units, 4 with n+1', () => {
    const r = ok(CASE);
    // altitude 1 - 0.01 x 500 / 100 = 0.95; temperature 1 - 0.005 x 15 = 0.925
    expect(r.derating_factor_altitude).toBeCloseTo(0.95, 12);
    expect(r.derating_factor_temperature).toBeCloseTo(0.925, 12);
    expect(r.derating_factor_combined).toBeCloseTo(0.87875, 12);
    expect(r.peak_load_kw).toBe(1800);
    expect(r.required_site_kva).toBeCloseTo(2250, 9);
    expect(r.required_rated_kw).toBeCloseTo(1800 / 0.87875, 9);
    expect(r.required_rated_kva).toBeCloseTo(1800 / 0.87875 / 0.8, 9);
    expect([r.units_running, r.units_total]).toEqual([3, 4]);
  });

  test("step 600 + 400 / 0.8 = 1100 kVA on 3 x 1250 kVA: dip = 0.044 / 1.044 = 4.2146 %", () => {
    const r = ok(CASE);
    expect(r.step_kva).toBeCloseTo(1100, 9);
    expect(r.voltage_dip_pct).toBeCloseTo(100 * 0.044 / 1.044, 9);
  });

  test.each([['n', 3], ['n+2', 5], ['2n', 6]])('redundancy %s gives %d units', (scheme, total) => {
    expect(ok({ ...CASE, redundancy: scheme }).units_total).toBe(total);
  });

  test('redundancy defaults to n+1', () => {
    const { redundancy, ...args } = CASE;
    expect(ok(args).redundancy).toBe('n+1');
    expect(ok(args).units_total).toBe(4);
  });

  test('a site at both thresholds is not derated, and a peak on a whole number of units counts as on it', () => {
    const r = ok({ ...CASE, altitude_m: 1000, ambient_temp_c: 25, load_profile_kw: [3000] });
    expect(r.derating_factor_combined).toBe(1);
    expect(r.units_running).toBe(3);
    // 0.1 x 3 x 10000 = 3000.0000000000005 kW is on 3 units of 1000 kW, not 4.
    expect(ok({ ...CASE, altitude_m: 0, ambient_temp_c: 20, load_profile_kw: [0.1 * 3 * 10000] }).units_running).toBe(3);
    expect(ok({ ...CASE, altitude_m: 0, ambient_temp_c: 20, load_profile_kw: [3000.001] }).units_running).toBe(4);
  });

  test('without the manufacturer data the rated kW, the unit count and the dip are not established', () => {
    const args = { ...CASE };
    for (const k of MAKER) delete args[k];
    const o = out(args);
    expect(o.result.required_rated_kw).toBeNull();
    expect(o.result.units_total).toBeNull();
    expect(o.result.voltage_dip_pct).toBeNull();
    expect(o.result.required_site_kw).toBe(1800);
    expect(o.warnings.filter(w => w.includes('not established'))).toHaveLength(4);
  });

  test('a zero step has a zero dip', () => {
    expect(ok({ ...CASE, step_load_kw: 0, motor_starting_kva: 0 }).voltage_dip_pct).toBe(0);
  });

  test('a half-given derating pair, a derating that leaves no capacity and an all-zero profile are refused', () => {
    const { derate_above_temp_c, ...half } = CASE;
    expect(reply(half).content[0].text).toMatch(/give both the temperature derating rate and its threshold/);
    expect(reply({ ...CASE, altitude_derate_pct_per_100m: 100 }).content[0].text)
      .toMatch(/altitude derating leaves no capacity at this site/);
    expect(reply({ ...CASE, load_profile_kw: [0, 0] }).content[0].text).toMatch(/must have a positive peak/);
  });
});
