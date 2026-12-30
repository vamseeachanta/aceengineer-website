/**
 * line_sizing: tests specific to this tool. Shared checks run in mcp-server.test.js.
 * Expected values are worked by hand from continuity, Darcy-Weisbach with Swamee-Jain (1976) and
 * API RP 14E eq. (2.14), with ASME B36.10M bores, as in digitalmodel.process_piping.line_sizing; not from the tool.
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');

const IN = 0.0254;
const WATER = {
  phase: 'liquid', flow_m3_s: 0.01, density_kg_m3: 998, viscosity_pa_s: 1e-3, length_m: 100,
  roughness_m: 4.5e-5, velocity_limit_m_s: 3.048,
};
const GAS = {
  phase: 'gas', flow_m3_s: 0.5, density_kg_m3: 50, viscosity_pa_s: 1.2e-5, length_m: 1000,
  roughness_m: 4.5e-5, inlet_pressure_pa_abs: 5e6, velocity_limit_m_s: 20,
};
const TWO_PHASE = {
  phase: 'two_phase', flow_m3_s: 0.05, density_kg_m3: 200, length_m: 100, roughness_m: 4.5e-5,
  erosional_c_us: 100, erosional_c_basis: 'continuous service, C = 100 chosen by the user', velocity_limit_m_s: 20,
};
const call = args => server().call('line_sizing', args);
const result = args => call(args).structuredContent.result;
const area = d => Math.PI * d * d / 4;
const swameeJain = (re, rr) => 0.25 / Math.log10(rr / 3.7 + 5.74 / re ** 0.9) ** 2;

describe('line_sizing', () => {
  test('water at 0.01 m3/s and 3.048 m/s: NPS 2-1/2 Sch 40 is too fast, NPS 3 Sch 40 is chosen', () => {
    const d25 = (2.875 - 2 * 0.203) * IN; // NPS 2-1/2 Sch 40 bore, 2.469 in
    expect(0.01 / area(d25)).toBeGreaterThan(3.048); // 3.238 m/s, rejected
    const d = (3.5 - 2 * 0.216) * IN; // NPS 3 Sch 40 bore, 3.068 in = 0.0779272 m
    const v = 0.01 / area(d);
    const re = 998 * v * d / 1e-3;
    const f = swameeJain(re, 4.5e-5 / d);
    const r = result(WATER);
    expect(r.nps).toBe(3);
    expect(r.schedule).toBe('40');
    expect(r.inner_diameter_m).toBeCloseTo(d, 12);
    expect(r.wall_thickness_m).toBeCloseTo(0.216 * IN, 12);
    expect(r.velocity_m_s).toBeCloseTo(v, 9); // 2.0967 m/s
    expect(r.reynolds).toBeCloseTo(re, 3);
    expect(r.regime).toBe('turbulent');
    expect(r.friction_factor).toBeCloseTo(f, 12);
    expect(r.pressure_drop_pa).toBeCloseTo(f * 100 / d * 998 * v * v / 2, 6); // 55,407 Pa
    expect(r.method).toBe('darcy_weisbach');
    expect(r.within_velocity_limit).toBe(true);
  });

  test('gas below 10 % drop keeps the inlet density and reports the outlet velocity', () => {
    const d = (8.625 - 2 * 0.322) * IN; // NPS 8 Sch 40 bore, 7.981 in
    const v1 = 0.5 / area(d);
    const re = 50 * v1 * d / 1.2e-5;
    const f = swameeJain(re, 4.5e-5 / d);
    const dp = f * 1000 / d * 50 * v1 * v1 / 2;
    expect(dp / 5e6).toBeLessThan(0.1);
    const r = result(GAS);
    expect(r.nps).toBe(8);
    expect(r.method).toBe('inlet_density');
    expect(r.pressure_drop_pa).toBeCloseTo(dp, 6); // 418,294 Pa
    expect(r.outlet_pressure_pa_abs).toBeCloseTo(5e6 - dp, 6);
    expect(r.velocity_m_s).toBeCloseTo(v1 * 5e6 / (5e6 - dp), 9); // 16.906 m/s
  });

  test('two-phase: the API RP 14E erosional velocity governs, NPS 3-1/2 Sch 40 is chosen', () => {
    const ve = 0.3048 * 100 / Math.sqrt(200 / 16.01846337396); // 8.626 m/s
    const d3 = (3.5 - 2 * 0.216) * IN;
    expect(0.05 / area(d3)).toBeGreaterThan(ve); // NPS 3 at 10.48 m/s, rejected
    const d = (4.0 - 2 * 0.226) * IN; // NPS 3-1/2 Sch 40 bore, 3.548 in
    const r = result(TWO_PHASE);
    expect(r.nps).toBe(3.5);
    expect(r.erosional_velocity_m_s).toBeCloseTo(ve, 12);
    expect(r.velocity_m_s).toBeCloseTo(0.05 / area(d), 9); // 7.839 m/s
    expect(r.pressure_drop_pa).toBeNull();
    expect(r.method).toBe('homogeneous_velocity_only');
  });

  test('refuses a two-phase pressure-drop budget, gas elevation and no feasible size', () => {
    expect(call({ ...TWO_PHASE, maximum_pressure_drop_pa: 1e5 }).isError).toBe(true);
    expect(call({ ...GAS, elevation_change_m: 10 }).isError).toBe(true);
    const out = call({ ...WATER, candidate_nps: [2] });
    expect(out.isError).toBe(true);
    expect(JSON.stringify(out.content)).toMatch(/no candidate meets/);
  });

  test('names its engine and states its limits', () => {
    const tool = TOOLS.find(t => t.name === 'line_sizing');
    expect(tool.portedFrom).toEqual(['digitalmodel.process_piping.line_sizing.size_line']);
    expect(tool.evidence.known_limits.length).toBeGreaterThan(0);
  });
});
