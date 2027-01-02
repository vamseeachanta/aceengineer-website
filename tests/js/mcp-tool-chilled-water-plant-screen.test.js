/**
 * chilled_water_plant_screen: tests specific to this tool. Shared checks run in mcp-server.test.js.
 *
 * Comparators are hand arithmetic as digitalmodel tests/thermal/test_chilled_water_plant_8043.py states it:
 * NIST WebBook water at 10 degC (0.101325 MPa) 999.702 kg/m3 and 4.19516 J/(g K); m = Q / (cp dT); bore from
 * 4Q / (pi D^2); head loss (f L / D + K) V^2 / (2g); power rho g Q H / eta. No expected value is read from the
 * tool or the digitalmodel port.
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');

const G = 9.80665;

describe('chilled_water_plant_screen', () => {
  const tool = TOOLS.find(t => t.name === 'chilled_water_plant_screen');
  const { call } = server();
  const out = args => call('chilled_water_plant_screen', args);
  const ok = args => out(args).structuredContent;

  test('the tool is listed and ports the digitalmodel function', () => {
    expect(tool).toBeDefined();
    expect(tool.portedFrom).toEqual(['digitalmodel.thermal.chilled_water_plant.chilled_water_plant_screen']);
  });

  test('hand check: 1000 kW at 7 to 13 degC, 350 kW chillers N+1, fixed f on a 0.2 m main', () => {
    const r = ok(tool.example).result;
    const rho = 999.702;
    const cp = 4195.16;
    const m = 1.0e6 / (cp * 6.0);
    const q = m / rho;
    expect(r.flow.mass_flow_kg_s).toBeCloseTo(m, 10);
    expect(r.flow.volume_flow_l_s).toBeCloseTo(39.740, 3);
    expect(r.flow.volume_flow_gpm).toBeCloseTo(q / (3.785411784e-3 / 60), 8);
    // ceil(1000 / 350) = 3 chillers, N+1 installs 4: 400 kW spare, 50 kW with one out.
    expect([r.chillers.required, r.chillers.installed]).toEqual([3, 4]);
    expect(r.chillers.spare_capacity_one_unit_out).toBeCloseTo(50, 9);
    // ceil(0.03974 / 0.025) = 2 pumps, N+1 installs 3.
    expect([r.pumps.required, r.pumps.installed]).toEqual([2, 3]);
    // 2.249 m/s at 0.15 m is over 2 m/s; 1.265 m/s at 0.2 m.
    expect(r.main.bore_m).toBe(0.2);
    const v = q / (Math.PI * 0.2 ** 2 / 4);
    const hl = (0.02 * 200 / 0.2 + 10) * v * v / (2 * G);
    expect(r.main.head_loss_m).toBeCloseTo(hl, 10);
    expect(r.pump_head_m).toBeCloseTo(hl + 15, 10);
    expect(r.pump_power.shaft_power_w).toBeCloseTo(rho * G * q * (hl + 15) / 0.75, 6);
    expect(out(tool.example).structuredContent.warnings).toEqual([]);
  });

  test('Colebrook-White main: f satisfies the implicit equation at the reported Re', () => {
    const r = ok({ ...tool.example, main: { length_m: 200, roughness_m: 4.6e-5, minor_loss_k: 10 } }).result;
    const { friction_factor: f, reynolds: re } = r.main;
    const rhs = -2 * Math.log10(4.6e-5 / 0.2 / 3.7 + 2.51 / (re * Math.sqrt(f)));
    expect(1 / Math.sqrt(f)).toBeCloseTo(rhs, 10);
    // Re = V D / nu with nu = 1.30590e-3 / 999.702 at 10 degC.
    expect(re).toBeCloseTo(r.main.velocity_m_s * 0.2 / (1.30590e-3 / 999.702), 4);
  });

  test('a quarter-flow branch takes the smallest bore and adds its loss to the pump head', () => {
    const branch = { length_m: 50, friction_factor: 0.025, minor_loss_k: 5 };
    const r = ok({ ...tool.example, branch, branch_flow_fraction: 0.25 }).result;
    expect(r.branch.bore_m).toBe(0.15);
    const qb = r.flow.volume_flow_l_s / 1000 * 0.25;
    const vb = qb / (Math.PI * 0.15 ** 2 / 4);
    const hb = (0.025 * 50 / 0.15 + 5) * vb * vb / (2 * G);
    expect(r.branch.head_loss_m).toBeCloseTo(hb, 10);
    expect(r.pump_head_m).toBeCloseTo(r.main.head_loss_m + hb + 15, 10);
  });

  test('no bore within the limit is reported, not refused', () => {
    const s = ok({ ...tool.example, candidate_bores_m: [0.1] });
    // 0.0397 m3/s in 0.1 m: 4Q / (pi D^2) = 5.060 m/s; the engine prints the floats as Python str().
    expect(s.warnings).toEqual(['no candidate bore keeps 0.0397402 m3/s at or below 2.0 m/s (largest 0.1 m gives 5.059874884477837 m/s)']);
    expect(s.result.main.status).toBe('not established');
    expect(s.result.pump_head_m).toBeNull();
    expect(s.result.pump_power.status).toBe('not established');
  });

  test('2N installs twice the units; an exact multiple needs no extra unit', () => {
    const r = ok({ ...tool.example, redundancy: '2N' }).result;
    expect([r.chillers.required, r.chillers.installed]).toEqual([3, 6]);
    expect([r.pumps.required, r.pumps.installed]).toEqual([2, 4]);
    expect(ok({ ...tool.example, it_load_kw: 1050, redundancy: 'N' }).result.chillers.installed).toBe(3);
  });

  test('a laminar main takes f = 64 / Re', () => {
    const r = ok({ ...tool.example, it_load_kw: 1, candidate_bores_m: [0.02], main: { length_m: 20, roughness_m: 0, minor_loss_k: 0 } }).result;
    expect(r.main.reynolds).toBeLessThan(2300);
    expect(r.main.friction_factor).toBeCloseTo(64 / r.main.reynolds, 12);
  });

  test('a temperature off the NIST rows, a return at or below supply, both friction bases and a lone branch share are refused', () => {
    expect(out({ ...tool.example, return_c: 16 }).isError).toBe(true);
    expect(out({ ...tool.example, return_c: 7 }).content[0].text).toMatch(/return_c: must be above supply_c/);
    expect(out({ ...tool.example, main: { length_m: 200, friction_factor: 0.02, roughness_m: 1e-5, minor_loss_k: 0 } }).content[0].text)
      .toMatch(/main: give one of roughness_m or friction_factor/);
    expect(out({ ...tool.example, branch_flow_fraction: 0.5 }).content[0].text).toMatch(/branch_flow_fraction: give it with branch/);
  });
});
