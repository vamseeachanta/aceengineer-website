/**
 * arc_flash_incident_energy_lee: tests specific to this tool. Shared checks run in mcp-server.test.js.
 *
 * Comparators are the Ralph Lee closed form (R. H. Lee, IEEE Trans. Industry Applications IA-18(3), 1982) in the
 * cal/cm2 form of C. Inshaw and R. A. Wilson, "Arc Flash Hazard Analysis and Mitigation", 2004, eqs (9) and (11):
 * E = 5.12e5 V I_bf t / D^2 and D_B = sqrt(5.12e5 V I_bf t / E_B), and the hand-worked case of
 * tests/power/protection/test_arc_flash_lee_8056.py in digitalmodel: 34.5 kV, 20 kA, 0.1 s, 914.4 mm gives
 * 176.765 J/cm2 and a 5425.60 mm boundary at 1.2 cal/cm2. No expected value is read from the tool.
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');

const CASE = { system_voltage_kv: 34.5, bolted_fault_current_ka: 20, clearing_time_s: 0.1, working_distance_mm: 914.4 };
const rel = (a, b) => Math.abs(a - b) / Math.abs(b);

describe('arc_flash_incident_energy_lee', () => {
  const tool = TOOLS.find(t => t.name === 'arc_flash_incident_energy_lee');
  const { call } = server();
  const ok = args => call('arc_flash_incident_energy_lee', args).structuredContent;

  test('the tool is listed, ports the digitalmodel screen and its example is the hand-worked case', () => {
    expect(tool).toBeDefined();
    expect(tool.example).toEqual(CASE);
    expect(tool.portedFrom).toEqual(['digitalmodel.power.protection.arc_flash.arc_flash_incident_energy_lee']);
  });

  test('hand-worked case: 176.765 J/cm2 and a 5425.60 mm boundary', () => {
    const r = ok(CASE).result;
    expect(rel(r.incident_energy_j_per_cm2, 176.765)).toBeLessThan(1e-5);
    expect(rel(r.incident_energy_cal_per_cm2, 176.765 / 4.184)).toBeLessThan(1e-5);
    expect(rel(r.arc_flash_boundary_mm, 5425.60)).toBeLessThan(1e-5);
    expect(rel(r.boundary_energy_j_per_cm2, 5.0208)).toBeLessThan(1e-12);
    expect(r.in_ieee_1584_voltage_range).toBe(false);
    expect(r.ppe_category).toBeNull();
  });

  test('Inshaw and Wilson (2004) eqs (9) and (11), cal/cm2 form, within 0.1 %', () => {
    const r = ok(CASE).result;
    expect(rel(r.incident_energy_cal_per_cm2, 5.12e5 * 34.5 * 20 * 0.1 / 914.4 ** 2)).toBeLessThan(1e-3);
    expect(rel(r.arc_flash_boundary_mm, Math.sqrt(5.12e5 * 69 / 1.2))).toBeLessThan(1e-3);
  });

  test('at the boundary distance the energy equals the boundary level', () => {
    const b = ok(CASE).result.arc_flash_boundary_mm;
    expect(rel(ok({ ...CASE, working_distance_mm: b }).result.incident_energy_cal_per_cm2, 1.2)).toBeLessThan(1e-9);
    const four = ok({ ...CASE, boundary_energy_cal_per_cm2: 4 }).result;
    expect(rel(four.arc_flash_boundary_mm, Math.sqrt(2.142e6 * 69 / (4 * 4.184)))).toBeLessThan(1e-12);
  });

  test('inside the IEEE 1584-2018 range the Lee value is a flagged fallback; 15 kV is on the edge', () => {
    const at = ok({ ...CASE, system_voltage_kv: 15 });
    expect(at.result.in_ieee_1584_voltage_range).toBe(true);
    expect(at.warnings.join(' ')).toMatch(/IEEE 1584-2018 empirical range/);
    expect(ok({ ...CASE, system_voltage_kv: 15.000001 }).result.in_ieee_1584_voltage_range).toBe(false);
    expect(ok({ ...CASE, system_voltage_kv: 8.66025403784439 * Math.sqrt(3) }).result.in_ieee_1584_voltage_range).toBe(true);
    expect(ok(CASE).warnings.join(' ')).not.toMatch(/IEEE 1584-2018 empirical range/);
    expect(ok(CASE).warnings.join(' ')).toMatch(/PPE category not established/);
  });

  test('0.208 kV is the bottom of the IEEE 1584-2018 range; below it the flag is false and a warning says so', () => {
    const bottom = ok({ ...CASE, system_voltage_kv: 0.208 });
    expect(bottom.result.in_ieee_1584_voltage_range).toBe(true);
    expect(bottom.warnings.join(' ')).toMatch(/within the IEEE 1584-2018 empirical range/);
    for (const kv of [0.12, 0.207999]) {
      const low = ok({ ...CASE, system_voltage_kv: kv });
      expect(low.result.in_ieee_1584_voltage_range).toBe(false);
      expect(low.warnings.join(' ')).not.toMatch(/within the IEEE 1584-2018 empirical range/);
      expect(low.warnings.join(' ')).toMatch(/below the IEEE 1584-2018 empirical range \(0\.208 kV to 15 kV\)/);
    }
    expect(ok(CASE).warnings.join(' ')).not.toMatch(/below the IEEE 1584-2018/);
  });
});
