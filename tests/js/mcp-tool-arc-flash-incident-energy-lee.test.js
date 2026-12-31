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
const { answer } = require('../../scripts/mcp/report-answer');
const { validate } = require('../../mcp-server/validate');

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

  test('Lee uses bolted current for energy and calls for checking clearing time at arcing current', () => {
    const args = { ...CASE, system_voltage_kv: 33, working_distance_mm: 1000 };
    const { assumptions, result } = ok(args);
    expect(result.incident_energy_cal_per_cm2).toBeCloseTo(33.789, 3);
    expect(ok({ ...args, clearing_time_s: 0.5 }).result.incident_energy_cal_per_cm2).toBeCloseTo(168.944, 3);
    expect(assumptions.join(' ')).toMatch(/maximum-power.*bolted fault current.*verify clearing time.*arcing current/i);
    expect(assumptions.join(' ')).not.toMatch(/arc in open air at the bolted fault current/i);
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
    expect(at.warnings.join(' ')).toMatch(/within the voltage range of the IEEE 1584-2018 empirical model/);
    expect(ok({ ...CASE, system_voltage_kv: 15.000001 }).result.in_ieee_1584_voltage_range).toBe(false);
    expect(ok({ ...CASE, system_voltage_kv: 8.66025403784439 * Math.sqrt(3) }).result.in_ieee_1584_voltage_range).toBe(true);
    expect(ok(CASE).warnings.join(' ')).not.toMatch(/IEEE 1584-2018/);
    expect(ok(CASE).warnings.join(' ')).toMatch(/PPE category not established/);
  });

  // #648 after-merge read, point 1: IEEE 1584-2018 starts at 208 V (digitalmodel 04fe28ae, #8339).
  test('below 0.208 kV the voltage is outside the IEEE 1584-2018 range and says so', () => {
    const low = ok({ ...CASE, system_voltage_kv: 0.12 });
    expect(low.result.in_ieee_1584_voltage_range).toBe(false);
    expect(low.warnings.join(' ')).toMatch(/below the IEEE 1584-2018 empirical range/);
    expect(low.warnings.join(' ')).not.toMatch(/within the voltage range/);
    expect(ok({ ...CASE, system_voltage_kv: 0.207999 }).result.in_ieee_1584_voltage_range).toBe(false);
    expect(ok({ ...CASE, system_voltage_kv: 0.208 }).result.in_ieee_1584_voltage_range).toBe(true);
    // limits.js tolerance, as math.isclose(rel_tol=1e-9) in digitalmodel: 1e-10 below is at the edge, 1e-6 below is not.
    expect(ok({ ...CASE, system_voltage_kv: 0.208 * (1 - 1e-10) }).result.in_ieee_1584_voltage_range).toBe(true);
    expect(ok({ ...CASE, system_voltage_kv: 0.208 * (1 - 1e-6) }).result.in_ieee_1584_voltage_range).toBe(false);
    expect(ok({ ...CASE, system_voltage_kv: 0.001 }).result.in_ieee_1584_voltage_range).toBe(false);
    const said = report({ ...CASE, system_voltage_kv: 0.12 });
    expect(said).toMatch(/below the IEEE 1584-2018 range/);
    expect(said).not.toMatch(/inside/);
  });

  // Point 2: the NFPA 70E arc flash boundary is at 1.2 cal/cm2; another boundary energy gives another distance.
  test('a boundary energy other than 1.2 cal/cm2 is not called the arc flash boundary', () => {
    const four = { ...CASE, boundary_energy_cal_per_cm2: 4 };
    // sqrt(147,798,000 / (4 x 4.184)) = sqrt(147,798,000 / 16.736) = sqrt(8,831,142.4) = 2971.72 mm.
    expect(rel(ok(four).result.arc_flash_boundary_mm, 2971.72)).toBeLessThan(1e-5);
    // At 4000 mm: 147,798,000 / 4000^2 = 9.2374 J/cm2 = 2.2078 cal/cm2, above 1.2, so 4000 mm is inside the boundary.
    expect(rel(ok({ ...four, working_distance_mm: 4000 }).result.incident_energy_cal_per_cm2, 2.20778)).toBeLessThan(1e-5);
    expect(ok(four).warnings.join(' ')).toMatch(/boundary energy is 4 cal\/cm2, not the 1\.2 cal\/cm2 of the NFPA 70E arc flash boundary/);
    const said = report(four);
    expect(said).toMatch(/the energy falls to 4 cal\/cm2 at 2972 mm; this is not the arc flash boundary/);
    expect(said).not.toMatch(/arc flash boundary .*is 2972/);
    // The default and an explicit 1.2 are the arc flash boundary: sqrt(147,798,000 / 5.0208) = 5425.60 mm.
    expect(report(CASE)).toMatch(/the arc flash boundary \(1\.2 cal\/cm2\) is 5426 mm/);
    expect(report({ ...CASE, boundary_energy_cal_per_cm2: 1.2 })).toMatch(/the arc flash boundary \(1\.2 cal\/cm2\) is 5426 mm/);
    expect(ok(CASE).warnings.join(' ')).not.toMatch(/boundary energy is/);
    expect(ok({ ...CASE, boundary_energy_cal_per_cm2: 1.2 }).warnings.join(' ')).not.toMatch(/boundary energy is/);
    const label = require('../../scripts/mcp/report-tools/arc_flash_incident_energy_lee.js').labels.arc_flash_boundary_mm[0];
    expect(label).toMatch(/only at 1\.2 cal\/cm2/);
  });

  // Point 3: 0.48 kV with 0.1 kA is inside the voltage range but below the 0.5 kA the model needs at that voltage.
  test('inside the voltage range the warning claims voltage eligibility only and marks the Lee comparison assumed', () => {
    const small = ok({ ...CASE, system_voltage_kv: 0.48, bolted_fault_current_ka: 0.1 });
    expect(small.result.in_ieee_1584_voltage_range).toBe(true);
    const text = [...small.warnings, ...tool.compute({ ...CASE, system_voltage_kv: 0.48 }).validity_range].join(' ');
    expect(text).not.toMatch(/governs/);
    expect(text).not.toMatch(/published comparisons/);
    expect(small.warnings.join(' ')).toMatch(/bolted fault current, electrode gap and working distance ranges, which are not checked here/);
    expect(small.warnings.join(' ')).toMatch(/assumed, not shown by a cited comparison/);
    expect(report({ ...CASE, system_voltage_kv: 0.48, bolted_fault_current_ka: 0.1 })).toMatch(/current, gap and distance ranges are not checked/);
    const page = require('fs').readFileSync(require('path').join(__dirname, '../../docs/mcp/tools/arc_flash_incident_energy_lee.md'), 'utf8');
    expect(page).not.toMatch(/governs/);
    expect(page).toMatch(/assumed, not shown by a cited comparison/);
  });

  // Accepted domain: JSON numbers inside the schema bounds, checked by mcp-server/validate.js before compute runs.
  test.each(['system_voltage_kv', 'bolted_fault_current_ka', 'clearing_time_s', 'working_distance_mm', 'boundary_energy_cal_per_cm2'])(
    'unusual values of %s are refused, never computed', field => {
      for (const bad of [NaN, Infinity, -Infinity, null, true, false, 'about 0.12', '', [0.12], {}, 1e400]) {
        const out = call('arc_flash_incident_energy_lee', { ...CASE, [field]: bad });
        expect(out.isError).toBe(true);
        expect(out.content[0].text).toMatch(new RegExp(`Input refused\\..*${field}`));
        // The same schema check without the JSON round trip, so NaN and Infinity reach it as numbers.
        expect(validate(tool.inputSchema, { ...CASE, [field]: bad })).toMatch(new RegExp(`Input refused\\..*${field}`));
      }
    });

  test('a fully missing required input is refused', () => {
    for (const field of ['system_voltage_kv', 'bolted_fault_current_ka', 'clearing_time_s', 'working_distance_mm']) {
      const args = { ...CASE };
      delete args[field];
      const out = call('arc_flash_incident_energy_lee', args);
      expect(out.isError).toBe(true);
      expect(out.content[0].text).toMatch(new RegExp(`${field}: field required`));
    }
  });
});

function report(args) {
  const { server: s } = require('./mcp-tools/_helpers');
  const r = s().call('arc_flash_incident_energy_lee', args).structuredContent.result;
  return answer({ tool: 'arc_flash_incident_energy_lee', inputs: args, result: r, pass: undefined });
}
