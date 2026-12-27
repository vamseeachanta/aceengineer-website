/**
 * line_pressure_drop: tests specific to this tool. Shared checks run in mcp-server.test.js.
 *
 * Comparators are hand calculations, not values read from the tool:
 * - laminar: f = 64/Re (Hagen-Poiseuille), so h_f = 32 nu L V / (g D^2);
 * - turbulent: the Colebrook-White equation 1/sqrt(f) = -2 log10(eps/(3.7 D) + 2.51/(Re sqrt(f)))
 *   must hold at the returned f, and Swamee and Jain (1976) f = 0.25 / log10(eps/(3.7 D) + 5.74/Re^0.9)^2;
 * - minor loss K V^2 / (2 g) and pressure rho g h, with g = 9.80665 m/s2 as in digitalmodel.
 */
const { renderReport } = require('../../scripts/mcp-report');
const { server, TOOLS } = require('./mcp-tools/_helpers');

const G = 9.80665;
const EXAMPLE = {
  flow_m3_h: 360, inner_diameter_m: 0.2, length_m: 150, roughness_m: 0.000045,
  density_kg_m3: 1025, kinematic_viscosity_m2_s: 1.05e-6, minor_loss_k: 4.5, elevation_change_m: 12,
  velocity_limit_m_s: 3.5,
};

describe('line_pressure_drop', () => {
  const tool = TOOLS.find(t => t.name === 'line_pressure_drop');
  const { call } = server();
  const ok = args => call('line_pressure_drop', args).structuredContent;

  test('the tool is listed and ports the digitalmodel floater screen', () => {
    expect(tool).toBeDefined();
    expect(tool.example).toEqual(EXAMPLE);
    expect(tool.portedFrom).toEqual(['digitalmodel.process_piping.floater_screen.line_pressure_drop']);
  });

  test('turbulent line: Colebrook-White holds at the returned f, Swamee-Jain is the explicit check', () => {
    const r = ok(EXAMPLE).result;
    const area = Math.PI * 0.2 ** 2 / 4;
    const v = 0.1 / area;
    const re = v * 0.2 / 1.05e-6;
    expect(r.velocity_m_s).toBeCloseTo(v, 12);
    expect(r.reynolds).toBeCloseTo(re, 6);
    expect(r.regime).toBe('turbulent');
    const rr = 0.000045 / 0.2;
    const x = 1 / Math.sqrt(r.friction_factor);
    expect(Math.abs(x + 2 * Math.log10(rr / 3.7 + 2.51 * x / re))).toBeLessThan(1e-10);
    const sj = 0.25 / Math.log10(rr / 3.7 + 5.74 / re ** 0.9) ** 2;
    expect(r.swamee_jain_friction_factor).toBeCloseTo(sj, 14);
    const vh = v * v / (2 * G);
    expect(r.friction_head_m).toBeCloseTo(r.friction_factor * 150 / 0.2 * vh, 12);
    expect(r.minor_head_m).toBeCloseTo(4.5 * vh, 12);
    expect(r.total_head_m).toBeCloseTo(r.head_loss_m + 12, 12);
    expect(r.pressure_drop_kpa).toBeCloseTo(1025 * G * r.head_loss_m / 1000, 10);
    expect(r.velocity_check_status).toBe('within');
    expect(r.velocity_utilisation).toBeCloseTo(v / 3.5, 12);
  });

  test('laminar line: f = 64/Re and the Hagen-Poiseuille head', () => {
    const r = ok({ ...EXAMPLE, flow_m3_h: 0.36, kinematic_viscosity_m2_s: 1e-4, minor_loss_k: 0 }).result;
    const v = 1e-4 / (Math.PI * 0.04 / 4);
    expect(r.regime).toBe('laminar');
    expect(r.friction_factor).toBeCloseTo(64 / (v * 0.2 / 1e-4), 14);
    expect(r.friction_head_m).toBeCloseTo(32 * 1e-4 * 150 * v / (G * 0.04), 12);
  });

  const smallLine = {
    flow_m3_h: 5, inner_diameter_m: 0.05, length_m: 100, roughness_m: 0.000045,
    density_kg_m3: 1000, kinematic_viscosity_m2_s: 1e-6, velocity_limit_m_s: 2,
  };

  test('a flow unit warning withholds a velocity pass but preserves an exceedance', () => {
    const args = { ...smallLine, flow_m3_h: 0.01 };
    const held = ok(args);
    const failed = ok({ ...args, velocity_limit_m_s: 0.001 });
    expect(held.result.velocity_check_status).toBe('CHECK_UNITS');
    expect(renderReport(JSON.stringify(held))).toContain('Verdict withheld');
    expect(failed.result.velocity_check_status).toBe('exceeds');
    expect(renderReport(JSON.stringify(failed))).toContain('Limit exceeded');
    expect(ok({ ...args, flow_m3_h: 0.01 * 3600 }).result.velocity_check_status).toBe('exceeds');
  });

  test('5 mm roughness on a 50 mm bore is excluded even when division rounds down', () => {
    const reply = call(tool.name, { ...smallLine, roughness_m: 0.005 });
    expect(reply.isError).toBe(true);
    expect(reply.content[0].text).toMatch(/roughness_m must be below/);
    expect(ok({ ...smallLine, roughness_m: 0.004999 }).result.velocity_check_status).toBe('within');
  });

  test('laminar flow has no independent Swamee-Jain factor or spread', () => {
    const { result, method } = ok({ ...smallLine, flow_m3_h: 0.15, length_m: 50, density_kg_m3: 850,
      kinematic_viscosity_m2_s: 1e-5 });
    expect(result.reynolds).toBeCloseTo(106.103295, 6);
    expect(result.friction_factor).toBeCloseTo(64 / result.reynolds, 12);
    expect(result.swamee_jain_friction_factor).toBeNull();
    expect(result.swamee_jain_spread_percent).toBeNull();
    expect(method.description).toMatch(/Hagen-Poiseuille/);
  });

  test('no velocity limit: the check is not established; above the limit it exceeds', () => {
    const { velocity_limit_m_s: _, ...noLimit } = EXAMPLE;
    const r = ok(noLimit).result;
    expect(r.velocity_check_status).toBe('not established');
    expect(r.velocity_limit_m_s).toBeNull();
    expect(r.velocity_utilisation).toBeNull();
    expect(ok({ ...EXAMPLE, velocity_limit_m_s: 2 }).result.velocity_check_status).toBe('exceeds');
  });

  test('transitional flow carries the engine warning', () => {
    const out = ok({ ...EXAMPLE, flow_m3_h: 36, kinematic_viscosity_m2_s: 2e-5 });
    expect(out.result.regime).toBe('transitional');
    expect(out.warnings).toContain('transitional flow (2300 <= Re < 4000): turbulent correlation used');
  });
});
