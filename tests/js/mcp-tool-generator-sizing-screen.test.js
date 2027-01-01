/**
 * generator_sizing_screen: tests specific to this tool. Shared checks run in mcp-server.test.js.
 *
 * Comparators are worked by hand from the linear derating, the unit count and the impedance-method voltage dip,
 * as in tests/power/test_generator_sizing_8065.py of digitalmodel. No expected value is read from the tool.
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');

// Synthetic site: 1800 kW peak at 0.8 power factor, 1500 m, 40 C; 1000 kW / 1250 kVA units, 1 %/100 m above 1000 m,
// 0.5 %/C above 25 C, Xd'' 0.15 pu; a 400 kW step with 600 kVA of motor starting.
const CASE = {
  load_profile_kw: [900, 1800, 1200], step_load_kw: 400, motor_starting_kva: 600, power_factor: 0.8,
  altitude_m: 1500, ambient_temp_c: 40, redundancy: 'n+1', unit_rating_kw: 1000, unit_rating_kva: 1250, altitude_derate_pct_per_100m: 1,
  derate_above_altitude_m: 1000, temp_derate_pct_per_c: 0.5, derate_above_temp_c: 25, xd_subtransient_pu: 0.15,
  motor_pf: 0.4,
};
const MAKER = ['unit_rating_kw', 'unit_rating_kva', 'altitude_derate_pct_per_100m', 'derate_above_altitude_m', 'temp_derate_pct_per_c',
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

  test('step kVA is the arithmetic sum 600 + 400 / 0.8 = 1100 kVA; the dip is not the scalar 0.044 / 1.044 = 4.2146 %', () => {
    const r = ok(CASE);
    expect(r.step_kva).toBeCloseTo(1100, 9);
    expect(Math.abs(r.voltage_dip_pct - 100 * 0.044 / 1.044)).toBeGreaterThan(0.5);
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

  // The second reader's case: 800 kW / 1000 kVA units (rated power factor 0.8) on a 0.7 power factor load, at both
  // derating thresholds (factor 1), 600 kVA of motor starting and no kW step.
  const LOW_PF = { ...CASE, load_profile_kw: [760], unit_rating_kw: 800, unit_rating_kva: 1000, power_factor: 0.7,
    altitude_m: 1000, ambient_temp_c: 25, step_load_kw: 0, kva_factor: 0.95, motor_pf: 0.3 };

  test('the kVA limit governs a low power factor load: 760 / 0.7 = 1085.714 kVA needs 2 running units of 1000 kVA', () => {
    const r = ok(LOW_PF);
    expect(r.derating_factor_combined).toBe(1);
    expect(r.required_rated_kva).toBeCloseTo(760 / 0.7, 9);
    // kW: 760 / 800 = 0.95 gives 1 unit; kVA: 1085.714 / (1000 x 0.95) = 1.1429 gives 2. The larger count runs.
    expect([r.units_running, r.units_total]).toEqual([2, 3]);
  });

  test("the start is on the nameplate kVA: 600 kVA at PF 0.3 on 1 x 1000 kVA gives a 7.9351 % dip", () => {
    const r = ok({ ...LOW_PF, load_profile_kw: [650] });
    // kW 650 / 800 = 0.8125 and kVA 650 / 0.7 / (1000 x 0.95) = 0.97744: 1 running unit.
    // g = 600 x 0.3 / 1000 = 0.18, b = 600 x sqrt(0.91) / 1000 = 0.572364; |V| = 1 / sqrt(1.085855^2 + 0.027^2).
    expect(r.units_running).toBe(1);
    expect(r.step_kva).toBeCloseTo(600, 9);
    expect(r.voltage_dip_pct).toBeCloseTo(100 * (1 - 1 / Math.hypot(1 + 0.15 * 0.6 * Math.sqrt(0.91), 0.15 * 0.18)), 9);
    expect(r.voltage_dip_pct).toBeCloseTo(7.9351, 4);
  });

  test('the kW limit governs a unity power factor load: 2100 kW on 1000 kW units needs 3, though 2100 kVA fits 2 x 1250', () => {
    const r = ok({ ...LOW_PF, load_profile_kw: [2100], power_factor: 1, unit_rating_kw: 1000, unit_rating_kva: 1250 });
    expect(r.units_running).toBe(3);
  });

  test('without the nameplate kVA the unit count and the dip are not established', () => {
    const { unit_rating_kva, ...args } = CASE;
    const o = out(args);
    expect(o.result.units_running).toBeNull();
    expect(o.result.units_total).toBeNull();
    expect(o.result.voltage_dip_pct).toBeNull();
    expect(o.result.required_rated_kw).toBeCloseTo(1800 / 0.87875, 9);
    expect(o.warnings.some(w => w.includes('give unit_rating_kw and unit_rating_kva'))).toBe(true);
  });

  test('a nameplate kVA below the kW rating and a kVA that is not a positive finite number are refused', () => {
    expect(reply({ ...CASE, unit_rating_kva: 999 }).content[0].text).toMatch(/unit_rating_kva: must be at least unit_rating_kw/);
    for (const bad of [true, false, null, '12x50', '', '1,250', 'NaN', NaN, Infinity, 0, -1250, 2e7, [1250], { kva: 1250 }, '2026-12-31', 'P1D']) {
      expect(reply({ ...CASE, unit_rating_kva: bad }).isError).toBe(true);
    }
  });

  test.each(['unit_rating_kw', 'unit_rating_kva', 'altitude_derate_pct_per_100m', 'temp_derate_pct_per_c',
    'xd_subtransient_pu'])('%s refuses values that are not finite numbers', field => {
    for (const bad of [true, false, null, NaN, Infinity, -Infinity, '', '12x50', '1,000', 'NaN', '2026-12-31', 'P1D',
      '1+2j', [1], { v: 1 }, -1]) {
      expect(reply({ ...CASE, [field]: bad }).isError).toBe(true);
    }
  });

  test('ratings, rates and Xd\'\' take no upper limit of their own, as in the engine', () => {
    // A 150 %/100 m rate 50 m above its threshold leaves 1 - 1.5 x 0.5 = 0.25. Xd'' is 20 pu.
    const r = ok({ ...CASE, altitude_m: 1050, altitude_derate_pct_per_100m: 150, xd_subtransient_pu: 20 });
    expect(r.derating_factor_altitude).toBeCloseTo(0.25, 12);
    // 1800 / (0.25 x 0.925) = 7783.78 kW: 8 units of 1000 kW, 7783.78 / 0.8 / 1250 = 7.78 gives 8 on kVA too.
    expect(r.units_running).toBe(8);
    // On 8 x 1250 = 10000 kVA: g = (400 + 240) / 10000 = 0.064, b = (300 + 600 x sqrt(0.84)) / 10000 = 0.0849909;
    // |V| = 1 / sqrt((1 + 20 b)^2 + (20 g)^2) = 1 / 2.987878, dip = 66.5314 %.
    const b = (300 + 600 * Math.sqrt(0.84)) / 10000;
    expect(r.voltage_dip_pct).toBeCloseTo(100 * (1 - 1 / Math.hypot(1 + 20 * b, 20 * 0.064)), 9);
    expect(r.voltage_dip_pct).toBeCloseTo(66.5314, 4);
    // The kW rating is bounded by the nameplate kVA, which keeps its 1e7 kVA limit.
    expect(reply({ ...CASE, unit_rating_kw: 2e7, unit_rating_kva: 1e7 }).isError).toBe(true);
  });

  test('the dip text makes no claim that the estimate is conservative', () => {
    const o = out(CASE);
    expect(o.warnings.some(w => w.includes('maximum transient dip is not verified'))).toBe(true);
    expect(JSON.stringify(tool.evidence.known_limits)).not.toMatch(/dip is high|conservative|upper bound/);
    expect(JSON.stringify(tool.evidence.known_limits)).toMatch(/maximum transient dip is not verified/);
  });

  test('a zero step has a zero dip', () => {
    expect(ok({ ...CASE, step_load_kw: 0, motor_starting_kva: 0 }).voltage_dip_pct).toBe(0);
  });

  // Round 3, point 1: STAMFORD AGN 113 gives a 0.95 kVA multiplier at 0.7 lagging power factor. 800 kW / 1000 kVA
  // units (rated PF 0.8) at both thresholds carry a 686 kW load at PF 0.7 with no step.
  const AGN113 = { ...LOW_PF, load_profile_kw: [686], motor_starting_kva: 0, motor_pf: 0.3, kva_factor: 0.95 };

  test('below the rated power factor the maker kVA multiplier applies: 686 / 0.7 = 980 kVA on 950 kVA needs 2 running', () => {
    const r = ok(AGN113);
    // kW 686 / 800 = 0.8575 gives 1; kVA 980 / (1000 x 0.95) = 1.0316 gives 2.
    expect(r.required_rated_kva).toBeCloseTo(980, 9);
    expect([r.units_running, r.units_total]).toEqual([2, 3]);
    expect(r.voltage_dip_pct).toBe(0);
  });

  test('below the rated power factor without the maker kVA multiplier the count and the dip are withheld', () => {
    const { kva_factor, ...args } = AGN113;
    const o = out(args);
    expect(o.result.units_running).toBeNull();
    expect(o.result.units_total).toBeNull();
    expect(o.result.voltage_dip_pct).toBeNull();
    expect(o.warnings.some(w => w.includes('give kva_factor'))).toBe(true);
    // At or above the rated power factor the nameplate kVA applies as it is (1000 / 1250 = 0.8 rated, 0.8 load).
    const { kva_factor: _k, ...at } = { ...CASE };
    expect(ok(at).units_running).toBe(3);
  });

  test('the multiplier does not change the reactance base: 600 kVA at PF 0.3 on 2 x 1000 kVA nameplate', () => {
    // 760 / 0.7 = 1085.714 kVA on 2 x 950 kVA: 2 running. On B = 2000 kVA (not 1900): g = 180 / 2000 = 0.09,
    // b = 572.364 / 2000 = 0.286182; |V| = 1 / sqrt(1.042927^2 + 0.0135^2), dip 4.1241 %.
    const r = ok(LOW_PF);
    expect(r.units_running).toBe(2);
    const b = 600 * Math.sqrt(0.91) / 2000;
    expect(r.voltage_dip_pct).toBeCloseTo(100 * (1 - 1 / Math.hypot(1 + 0.15 * b, 0.15 * 0.09)), 9);
    expect(r.voltage_dip_pct).toBeCloseTo(4.1241, 4);
  });

  // Round 3, point 2: a resistive 500 kW step on one 800 kW / 1000 kVA unit at unity power factor, Xd'' 0.15 pu.
  test('a unity power factor step uses complex impedance: dip = 100 x (1 - 1 / sqrt(1 + (0.15 x 0.5)^2)) = 0.280069 %', () => {
    const r = ok({ ...LOW_PF, load_profile_kw: [0, 500], power_factor: 1, step_load_kw: 500, motor_starting_kva: 0 });
    expect(r.units_running).toBe(1);
    // Z = 2 pu resistive; |V| = 2 / sqrt(2^2 + 0.15^2).
    expect(r.voltage_dip_pct).toBeCloseTo(100 * (1 - 2 / Math.sqrt(4 + 0.0225)), 9);
    expect(r.voltage_dip_pct).toBeCloseTo(0.280069, 6);
  });

  test('the example dip adds the step and motor admittances: 3.3175 %', () => {
    // B = 3 x 1250 = 3750 kVA. Step 400 kW at PF 0.8: 400 + j300. Motor 600 kVA at PF 0.4: 240 + j549.909.
    // g = 640 / 3750, b = 849.909 / 3750; |V| = 1 / sqrt((1 + 0.15 b)^2 + (0.15 g)^2).
    const g = 640 / 3750;
    const b = (300 + 600 * Math.sqrt(1 - 0.16)) / 3750;
    const dip = 100 * (1 - 1 / Math.hypot(1 + 0.15 * b, 0.15 * g));
    expect(ok(CASE).voltage_dip_pct).toBeCloseTo(dip, 9);
    expect(dip).toBeCloseTo(3.3175, 4);
  });

  test('motor starting without its power factor withholds the dip; no motor needs none', () => {
    const { motor_pf, ...args } = CASE;
    const o = out(args);
    expect(o.result.voltage_dip_pct).toBeNull();
    expect(o.result.units_running).toBe(3);
    expect(o.warnings.some(w => w.includes('give motor_pf'))).toBe(true);
    expect(ok({ ...args, motor_starting_kva: 0 }).voltage_dip_pct).toBeGreaterThan(0);
  });

  test.each(['kva_factor', 'motor_pf'])('%s refuses values outside (0, 1] and values that are not numbers', field => {
    for (const bad of [true, false, null, NaN, Infinity, -Infinity, '', '12x50', '0,9', 'NaN', '2026-12-31', 'P1D',
      '1+2j', [0.9], { v: 0.9 }, -0.1, 1.01]) {
      expect(reply({ ...CASE, [field]: bad }).isError).toBe(true);
    }
    expect(reply({ ...CASE, [field]: 0 }).isError).toBe(true);
  });

  test('a power factor or multiplier so small that the kVA or the count overflows is refused, not a failed calculation', () => {
    expect(reply({ ...CASE, power_factor: 5e-324 }).content[0].text).toMatch(/power_factor: too small for these loads/);
    expect(reply({ ...CASE, kva_factor: 5e-324 }).content[0].text).toMatch(/load_profile_kw: the unit count for this peak is not a finite number/);
    // Tiny but finite values still answer: 1800 / 0.87875 / 0.8 / (1250 x 1e-300) = 2.048e300 units.
    expect(ok({ ...CASE, kva_factor: 1e-300 }).units_running / (1800 / 0.87875 / 0.8 / 1250e-300)).toBeCloseTo(1, 9);
  });

  test('a half-given derating pair, a derating that leaves no capacity and an all-zero profile are refused', () => {
    const { derate_above_temp_c, ...half } = CASE;
    expect(reply(half).content[0].text).toMatch(/give both the temperature derating rate and its threshold/);
    expect(reply({ ...CASE, altitude_derate_pct_per_100m: 100 }).content[0].text)
      .toMatch(/altitude derating leaves no capacity at this site/);
    expect(reply({ ...CASE, load_profile_kw: [0, 0] }).content[0].text).toMatch(/must have a positive peak/);
  });
});
