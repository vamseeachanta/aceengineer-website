/**
 * liquid_cooling_loop_screen: tests specific to this tool. Shared checks run in mcp-server.test.js.
 *
 * Comparators are worked by hand, not read from the tool: the NIST SRD 69 water row at 35 degC
 * (994.033 kg/m3, 4.17926 J/(g K), 0.000719126 Pa s, as tabulated in digitalmodel thermal/liquid_cooling_loop.py,
 * #8058), the energy balance m = Q / (cp dT), the Colebrook-White equation checked by its residual,
 * Darcy-Weisbach dp = (f L/D + K) rho V^2 / 2 and the ASHRAE TC9.9 class names (class number = upper supply degC).
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');

describe('liquid_cooling_loop_screen', () => {
  const tool = TOOLS.find(t => t.name === 'liquid_cooling_loop_screen');
  const { call } = server();
  const run = args => call('liquid_cooling_loop_screen', args);
  const ok = args => run(args).structuredContent;
  const seg = (L, d, k = 1.5e-6) => ({ length_m: L, diameter_m: d, roughness_m: k });
  const refusal = args => {
    const reply = run(args);
    expect(reply.isError).toBe(true);
    return reply.content.map(c => c.text).join(' ');
  };

  test('the tool is listed, ported from liquid_cooling_loop_screen, with a 100 kW two-branch loop', () => {
    expect(tool).toBeDefined();
    expect(tool.portedFrom).toEqual(['digitalmodel.thermal.liquid_cooling_loop.liquid_cooling_loop_screen']);
    expect(tool.example.it_load_kw).toBe(100);
  });

  test('100 kW, 30 degC + 10 K: water at 35 degC, m = 100,000 / (4,179.26 x 10), split in half, Darcy-Weisbach dp', () => {
    const r = ok(tool.example).result;
    const [rho, cp, mu] = [994.033, 4179.26, 0.000719126];
    expect(r.density_kg_m3).toBeCloseTo(rho, 9);
    expect(r.cp_j_kgk).toBeCloseTo(cp, 9);
    expect(r.dynamic_viscosity_pa_s).toBeCloseTo(mu, 15);
    const m = 100000 / (cp * 10);
    const q = m / rho;
    expect(r.mass_flow_kg_s).toBeCloseTo(m, 12);
    expect(r.total_flow_lpm).toBeCloseTo(q * 60000, 9);
    expect(r.branches.map(b => b.flow_fraction)).toEqual([expect.closeTo(0.5, 12), expect.closeTo(0.5, 12)]);
    expect(r.flow_imbalance_ratio).toBeCloseTo(1, 9);
    const v = q / 2 / (Math.PI * 0.025 ** 2 / 4);
    const re = rho * v * 0.025 / mu;
    const s = r.branches[0].segments[0];
    expect(s.velocity_m_s).toBeCloseTo(v, 9);
    expect(s.reynolds).toBeCloseTo(re, 6);
    expect(s.regime).toBe('turbulent');
    // Colebrook-White residual: 1/sqrt(f) + 2 log10(k/D / 3.7 + 2.51 / (Re sqrt(f))) = 0.
    const f = s.friction_factor;
    expect(1 / Math.sqrt(f) + 2 * Math.log10(1.5e-6 / 0.025 / 3.7 + 2.51 / (re * Math.sqrt(f)))).toBeCloseTo(0, 10);
    const dp = (f * 10 / 0.025 + 5) * rho * v * v / 2 / 1000;
    expect(s.pressure_drop_kpa).toBeCloseTo(dp, 9);
    expect(r.loop_pressure_drop_kpa).toBeCloseTo(dp, 6);
    expect(r.ashrae_class).toBe('W32');
    expect(r.ashrae_temperature_basis).toBe('supply_temp_c');
  });

  test('junction T_j = 40 + 0.02 x 1,000 = 60 degC, 25 K headroom to 85 degC; approach 32 - 25 = 7 K; class W27', () => {
    const r = ok({
      it_load_kw: 60, supply_temp_c: 32, target_dt_c: 8,
      branches: [{ segments: [seg(6, 0.032), seg(3, 0.02)], k_factor: 4 }],
      facility_supply_temp_c: 25, coldplate_thermal_resistance_c_per_w: 0.02, chip_power_w: 1000, junction_limit_c: 85,
    }).result;
    expect(r.return_temp_c).toBe(40);
    expect(r.junction_temp_c).toBeCloseTo(60, 12);
    expect(r.junction_headroom_k).toBeCloseTo(25, 12);
    expect(r.approach_temp_k).toBe(7);
    expect(r.ashrae_class).toBe('W27');
    // One branch: the loop drop is the sum of its two segments.
    expect(r.loop_pressure_drop_kpa).toBeCloseTo(r.branches[0].segments[0].pressure_drop_kpa + r.branches[0].segments[1].pressure_drop_kpa, 9);
  });

  test('parallel branches share one pressure drop and their flows sum to the total', () => {
    const r = ok({
      it_load_kw: 150, supply_temp_c: 40, target_dt_c: 10,
      branches: [{ segments: [seg(8, 0.03)], k_factor: 6 }, { segments: [seg(12, 0.03)], k_factor: 6 },
        { segments: [seg(10, 0.025, 1e-5)], k_factor: 3 }],
      pump_curve: [[0, 250], [200, 220], [400, 150], [600, 40]],
    }).result;
    const drops = r.branches.map(b => b.pressure_drop_kpa);
    for (const d of drops) expect(d).toBeCloseTo(r.loop_pressure_drop_kpa, 6);
    expect(r.branches.reduce((s, b) => s + b.flow_lpm, 0)).toBeCloseTo(r.total_flow_lpm, 9);
    expect(r.branches[0].flow_lpm).toBeGreaterThan(r.branches[1].flow_lpm);
    expect(r.pump_meets_required_flow).toBe(true);
    expect(r.pump_flow_lpm).toBeGreaterThan(r.total_flow_lpm);
  });

  test('identical branches at Re 2300 establish a split and pump point within the catalogue tolerance', () => {
    // Set the heat load from Re = rho V D / mu and the flow through both tubes.
    const v = 2300 * 0.000719126 / (994.033 * 0.025);
    const q = v * (Math.PI * 0.025 ** 2 / 4);
    const load = 2 * q * 994.033 * 4179.26 * 10 / 1000;
    const r = ok({ ...tool.example, it_load_kw: load, pump_curve: [[0, 10], [35, 0]] }).result;
    for (const branch of r.branches) {
      expect(branch.segments[0].reynolds).toBe(2300);
      expect(branch.flow_lpm).toBeCloseTo(q * 60000, 12);
      expect(branch.pressure_drop_kpa).toBe(r.loop_pressure_drop_kpa);
    }
    expect(r.split_max_residual_kpa).toBe(0);
    expect(r.split_established).toBe(true);
    expect(r.pump_flow_lpm).toBeCloseTo(28.52626, 5);
    const entry = require('../../mcp-server/catalogue.json').tools.find(t => t.name === tool.name);
    expect(entry.known_limits).toContainEqual(expect.stringMatching(/Re 2300.*can prevent.*residual exceeds.*tolerance/i));
  });

  test.each([
    // 23 + 5 = 28 degC return; 28 + 0.07 x 1,100 = 28 + 77 = 105 degC, which is 105.00000000000001 in floating point.
    [23, 0.07, 1100, 105],
    // 20 + 5 = 25 degC return; 25 + 0.14 x 700 = 25 + 98 = 123 degC.
    [20, 0.14, 700, 123],
  ])('a junction exactly at its limit (supply %i degC, R %d, P %i W) has zero headroom and passes', (supply, rCp, power, limit) => {
    const loop = ok({ ...tool.example, branches: tool.example.branches.slice(0, 1), supply_temp_c: supply, target_dt_c: 5,
      coldplate_thermal_resistance_c_per_w: rCp, chip_power_w: power, junction_limit_c: limit });
    expect(loop.result.junction_temp_c).toBe(limit);
    expect(loop.result.junction_headroom_k).toBe(0);
    expect(loop.warnings.join(' ')).not.toMatch(/exceeds/);
    const report = call('write_report', { results: [loop] }).structuredContent.result;
    for (const text of [report.markdown, report.html]) expect(text).not.toContain('at least one check failed');
    // A real excess of 1e-4 K is still flagged.
    const hot = ok({ ...tool.example, branches: tool.example.branches.slice(0, 1), supply_temp_c: supply, target_dt_c: 5,
      coldplate_thermal_resistance_c_per_w: rCp, chip_power_w: power, junction_limit_c: limit - 0.0001 });
    expect(hot.result.junction_headroom_k).toBeLessThan(0);
    expect(hot.warnings.join(' ')).toMatch(/exceeds/);
  });

  test('reports flag an unresolved equal-drop split at the Re 2300 jump', () => {
    const loop = ok({ ...tool.example, it_load_kw: 2.11,
      branches: [10, 20].map(length => ({ segments: [seg(length, 0.025)], k_factor: 0 })),
      pump_curve: [[0, 10], [35, 0]] });
    expect(loop.result.split_established).toBe(false);
    expect(loop.result.loop_pressure_drop_kpa).toBeNull();
    expect(loop.result.pump_flow_lpm).toBeNull();
    const report = call('write_report', { results: [loop] }).structuredContent.result;
    for (const text of [report.markdown, report.html]) {
      expect(text).toContain('split_established = false');
      expect(text).toContain('at least one check failed or remains unresolved');
    }
    const { answer } = require('../../scripts/mcp/report-answer');
    expect(answer(loop)).toMatch(/split.*not established/i);
  });

  test('a weak pump is flagged, and a curve that does not cross leaves the pump point not established', () => {
    const weak = ok({ ...tool.example, pump_curve: [[0, 30], [100, 20], [300, 0]] });
    expect(weak.result.pump_meets_required_flow).toBe(false);
    expect(weak.warnings.join(' ')).toMatch(/pump delivers .* L\/min required/);
    const none = ok({ it_load_kw: 40, supply_temp_c: 25, target_dt_c: 5,
      branches: [{ segments: [seg(5, 0.025)], k_factor: 2 }], pump_curve: [[0, 500], [20, 480]] });
    expect(none.result.pump_flow_lpm).toBeNull();
    expect(none.result.not_established.join(' ')).toMatch(/curves do not cross/);
  });

  test('inputs the engine refuses are refused', () => {
    const ex = tool.example;
    expect(refusal({ ...ex, target_dt_c: 40 })).toMatch(/target_dt_c/);
    expect(refusal({ ...ex, supply_temp_c: 55, target_dt_c: 12 })).toMatch(/15 to 60 degC/);
    expect(refusal({ ...ex, coolant: 'stated' })).toMatch(/unknown field/);
    expect(refusal({ ...ex, branches: [{ segments: [seg(5, 0.025)] }] })).toMatch(/k_factor/);
    expect(refusal({ ...ex, branches: [{ segments: [seg(5, 0.02, 0.005)], k_factor: 1 }] })).toMatch(/roughness \/ diameter/);
    expect(refusal({ ...ex, pump_curve: [[0, 100], [50, 120]] })).toMatch(/must not rise with flow/);
  });
});
