/**
 * fault_current_point_to_point: tests specific to this tool. Shared checks run in mcp-server.test.js.
 *
 * Comparators are the closed forms and the worked example of James Phillips, "Short-circuit calculations using
 * transformer and source impedance", IAEI Magazine, July/August 2018: 1500 kVA, 480Y/277 V, 5.75 % transformer on a
 * 13.2 kV primary with 6740 A utility short-circuit current gives FLA 1804 A, 154,097 kVA, %Z_source 0.97 %,
 * 26,845 A with the source and 31,374 A with an infinite bus (published from rounded intermediates, so 0.1 %).
 * As in tests/power/protection/test_fault_current_8056.py of digitalmodel. No expected value is read from the tool.
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');

const IAEI = { transformer_kva: 1500, transformer_percent_z: 5.75, secondary_volts_ll: 480, primary_volts_ll: 13200, primary_short_circuit_a: 6740 };
const FLA = 1500e3 / (Math.sqrt(3) * 480);
const KVA_SC = Math.sqrt(3) * 13200 * 6740 / 1000;
const Z_SRC = 100 * 1500 / KVA_SC;
const rel = (a, b) => Math.abs(a - b) / Math.abs(b);

describe('fault_current_point_to_point', () => {
  const tool = TOOLS.find(t => t.name === 'fault_current_point_to_point');
  const { call } = server();
  const ok = args => call('fault_current_point_to_point', args).structuredContent;

  test('the tool is listed, ports the digitalmodel screen and its example is the IAEI case', () => {
    expect(tool).toBeDefined();
    expect(tool.example).toEqual(IAEI);
    expect(tool.portedFrom).toEqual(['digitalmodel.power.protection.fault_current.fault_current_point_to_point']);
  });

  test('IAEI July/August 2018: 1804 A, 154,097 kVA, 0.97 %, 26,845 A and 31,374 A', () => {
    const r = ok(IAEI).result;
    expect(rel(r.full_load_current_a, FLA)).toBeLessThan(1e-12);
    expect(Math.abs(r.full_load_current_a - 1804)).toBeLessThan(0.5);
    expect(rel(r.short_circuit_kva, KVA_SC)).toBeLessThan(1e-12);
    expect(Math.abs(r.short_circuit_kva - 154097)).toBeLessThan(1);
    expect(rel(r.source_percent_impedance, Z_SRC)).toBeLessThan(1e-12);
    expect(Math.abs(r.source_percent_impedance - 0.97)).toBeLessThan(0.005);
    expect(rel(r.total_percent_impedance, 5.75 + Z_SRC)).toBeLessThan(1e-12);
    expect(rel(r.fault_current_a, 100 * FLA / (5.75 + Z_SRC))).toBeLessThan(1e-12);
    expect(rel(r.fault_current_infinite_source_a, 100 * FLA / 5.75)).toBeLessThan(1e-12);
    expect(rel(r.fault_current_a, 26845)).toBeLessThan(1e-3);
    expect(rel(r.fault_current_infinite_source_a, 31374)).toBeLessThan(1e-3);
    expect(r.x_over_r).toBeNull();
    expect(r.rating_margin_a).toBeNull();
    expect(r.rating_satisfied).toBeNull();
  });

  test('without the utility current the bus value is the infinite-bus value', () => {
    const out = ok({ transformer_kva: 1500, transformer_percent_z: 5.75, secondary_volts_ll: 480 });
    expect(out.result.source_percent_impedance).toBeNull();
    expect(out.result.short_circuit_kva).toBeNull();
    expect(out.result.fault_current_a).toBe(out.result.fault_current_infinite_source_a);
    expect(out.warnings.join(' ')).toMatch(/source impedance not established/);
  });

  test('the rating check: margin = rating - fault current, by hand', () => {
    const fault = 100 * FLA / (5.75 + Z_SRC);
    const low = ok({ ...IAEI, equipment_rating_a: 25000 }).result;
    expect(Math.abs(low.rating_margin_a - (25000 - fault))).toBeLessThan(1e-9);
    expect(low.rating_satisfied).toBe(false);
    const high = ok({ ...IAEI, equipment_rating_a: 35000 }).result;
    expect(Math.abs(high.rating_margin_a - (35000 - fault))).toBeLessThan(1e-9);
    expect(high.rating_satisfied).toBe(true);
  });

  test('a rating equal to the fault current within rounding is satisfied (digitalmodel#7106 F14)', () => {
    const fault = ok(IAEI).result.fault_current_a;
    // One floating-point step below the computed current: equal to 1e-9 relative, so satisfied.
    const step = fault - Math.pow(2, Math.floor(Math.log2(fault)) - 52);
    const atRounding = ok({ ...IAEI, equipment_rating_a: step }).result;
    expect(atRounding.rating_margin_a).toBeLessThan(0);
    expect(atRounding.rating_satisfied).toBe(true);
    expect(ok({ ...IAEI, equipment_rating_a: fault }).result.rating_satisfied).toBe(true);
    // 1e-6 relative below is beyond rounding and still fails.
    expect(ok({ ...IAEI, equipment_rating_a: fault * (1 - 1e-6) }).result.rating_satisfied).toBe(false);
  });

  test('X/R is reported only from the %R and %X split; a split far from %Z is flagged', () => {
    const r = ok({ ...IAEI, transformer_percent_r: 1, transformer_percent_x: 5.66 }).result;
    expect(r.x_over_r).toBeCloseTo(5.66, 14);
    const out = ok({ ...IAEI, transformer_percent_r: 1, transformer_percent_x: 3 });
    expect(out.warnings.join(' ')).toMatch(/\|Z\| = 3\.162 %, more than 5 % from the 5\.750 %/);
    expect(ok(IAEI).warnings.join(' ')).toMatch(/X\/R not established/);
  });

  test('half a pair is refused', () => {
    const a = call('fault_current_point_to_point', { ...IAEI, primary_short_circuit_a: undefined });
    expect(JSON.stringify(a)).toMatch(/give both primary_volts_ll and primary_short_circuit_a, or neither/);
    const b = call('fault_current_point_to_point', { ...IAEI, transformer_percent_r: 1 });
    expect(JSON.stringify(b)).toMatch(/give both transformer_percent_r and transformer_percent_x, or neither/);
  });
});
