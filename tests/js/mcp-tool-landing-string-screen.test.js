/**
 * landing_string_screen: tests specific to this tool. Shared checks run in mcp-server.test.js.
 * Comparators use Math only and do not reuse the tool's equations (as digitalmodel tests/drilling_riser/test_landing_string.py).
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');

const G = 9.80665;
const areas = (od, t) => {
  const ao = Math.PI * od * od / 4;
  const ai = Math.PI * (od - 2 * t) ** 2 / 4;
  return { ao, ai, as: ao - ai };
};
const section = (od, t, length, rho = 7850, e = 2.07e11) => ({
  od_m: od, wall_m: t, length_m: length, steel_kg_m3: rho, modulus_pa: e,
});
const inAir = (sections, extra = {}) => ({
  sections, payload_n: 0, bore_kg_m3: 0,
  annulus_kg_m3: 0, bore_pressure_pa: 0, overpull_n: 0, g_m_s2: G, ...extra,
});

describe('landing_string_screen', () => {
  const tool = TOOLS.find(t => t.name === 'landing_string_screen');
  const { call } = server();
  const run = args => call('landing_string_screen', args);
  const ok = args => run(args).structuredContent;

  test('a bar hanging in air stretches P L/(E A) + w L^2/(2 E A)', () => {
    const [od, t, L, rho, e, p] = [0.168275, 0.0127, 1500, 7850, 2.07e11, 2e5];
    const { result } = ok(inAir([section(od, t, L, rho, e)], { payload_n: p }));
    const { as } = areas(od, t);
    const w = rho * G * as;
    expect(result.axial_stretch_m).toBeCloseTo(p * L / (e * as) + w * L * L / (2 * e * as), 12);
    expect(result.hook_load_n).toBeCloseTo(p + w * L, 6);
    expect(result.sections[0].axial_stress_top_pa / ((p + w * L) / as)).toBeCloseTo(1, 12);
    expect(result.sections[0].axial_stress_bottom_pa / (p / as)).toBeCloseTo(1, 12);
  });

  test('the hand value of digitalmodel: A_s = 0.01 m2, 100 m, 1,000 N end load', () => {
    const od = Math.sqrt(4 * 0.02 / Math.PI);
    const t = (od - Math.sqrt(4 * 0.01 / Math.PI)) / 2;
    const { result } = ok(inAir([section(od, t, 100, 1000, 1e9)], { payload_n: 1000 }));
    expect(result.hook_load_n).toBeCloseTo(10806.65, 6);
    expect(result.axial_stretch_m).toBeCloseTo(0.05903325, 9);
  });

  test('the hook load is the weight in air less the Archimedes buoyancy, plus payload and overpull', () => {
    const [od, t, L, rhoS, rhoI, rhoO, payload, overpull] = [0.168275, 0.0127, 2000, 7850, 1030, 1250, 1.5e5, 4e5];
    const { result } = ok(inAir([section(od, t, L, rhoS)], {
      payload_n: payload, bore_kg_m3: rhoI, annulus_kg_m3: rhoO,
      bore_pressure_pa: 3e7, overpull_n: overpull,
    }));
    const { ao, ai, as } = areas(od, t);
    const expected = G * L * (rhoS * as + rhoI * ai) - rhoO * G * ao * L + payload + overpull;
    expect(result.hook_load_n / expected).toBeCloseTo(1, 12);
  });

  test('the example: wall tension marched up the steel with the shoulder pressure step at the section change', () => {
    const { result } = ok(tool.example);
    const [up, lo] = [areas(0.168275, 0.0127), areas(0.1397, 0.0092)];
    const [rhoS, rhoI, rhoO, ps, payload] = [7850, 1100, 1300, 2e7, 1.2e5];
    const po = z => rhoO * G * z;
    const pi = z => ps + rhoI * G * z;
    const twBottom = payload - po(2000) * lo.ao + pi(2000) * lo.ai;
    const twJointLower = twBottom + rhoS * G * lo.as * 800;
    // Shoulder: external pressure lifts the downward-facing annulus; bore pressure pushes the bore step down.
    const twJointUpper = twJointLower - po(1200) * (up.ao - lo.ao) + pi(1200) * (up.ai - lo.ai);
    const twTop = twJointUpper + rhoS * G * up.as * 1200;
    const [s1, s2] = result.sections;
    expect(s2.wall_tension_bottom_n / twBottom).toBeCloseTo(1, 12);
    expect(s2.wall_tension_top_n / twJointLower).toBeCloseTo(1, 12);
    expect(s1.wall_tension_bottom_n / twJointUpper).toBeCloseTo(1, 12);
    expect(s1.wall_tension_top_n / twTop).toBeCloseTo(1, 12);
    // Effective tension is continuous at the change; the wall tension steps.
    expect(s1.effective_tension_bottom_n).toBeCloseTo(s2.effective_tension_top_n, 6);
    expect(s1.depth_bottom_m).toBe(1200);
    expect(result.hook_load_n / (twTop - ps * up.ai)).toBeCloseTo(1, 12);
    expect(result.hook_load_n).toBeCloseTo(736404.386, 2);
  });

  test('the two pressure forces can cancel at a change of diameter', () => {
    const { result, method } = ok(inAir([section(0.18, 0.01, 500), section(0.14, 0.01, 500)], {
      bore_kg_m3: 1200, annulus_kg_m3: 1050, payload_n: 100000, g_m_s2: 9.81,
    }));
    const [upper, lower] = result.sections;
    expect(upper.wall_tension_bottom_n).toBeCloseTo(231828.375, 3);
    expect(lower.wall_tension_top_n).toBeCloseTo(upper.wall_tension_bottom_n, 6);
    expect(upper.axial_stress_bottom_pa / 1e6).toBeCloseTo(43.408, 3);
    expect(lower.axial_stress_top_pa / 1e6).toBeCloseTo(56.764, 3);
    expect(method.description).toContain('can change by p_i ΔA_i - p_o ΔA_o');
  });

  test('a zero length or modulus is refused, as digitalmodel refuses it', () => {
    const reply = run({ ...tool.example, sections: [{ ...tool.example.sections[0], modulus_pa: 0 }] });
    expect(reply.isError).toBe(true);
    expect(reply.content[0].text).toMatch(/sections\.0\.modulus_pa: must be above 0/);
  });

  test('a wall of half the diameter or more is refused', () => {
    const reply = run({ ...tool.example, sections: [section(0.1, 0.05, 100)] });
    expect(reply.isError).toBe(true);
    expect(reply.content[0].text).toMatch(/sections\.0\.wall_m: must be less than half od_m/);
  });

  test('a wall in compression is warned about, and the Poisson strain is not established', () => {
    const light = ok(inAir([section(0.168275, 0.0127, 100)], {
      annulus_kg_m3: 1300, bore_kg_m3: 0,
    }));
    expect(light.result.sections[0].wall_tension_bottom_n).toBeLessThan(0);
    expect(light.warnings.join(' ')).toMatch(/compression/);
    expect(ok(tool.example).validity_range.join(' ')).toMatch(/Poisson/);
    expect(ok(tool.example).validity_range.join(' ')).toMatch(/approves no design/);
  });
});
