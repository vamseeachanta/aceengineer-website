/**
 * nodal_analysis: tests specific to this tool. Shared checks run in mcp-server.test.js.
 *
 * Comparators are hand calculations, independent of the tool: the gas-free example is solved here with the
 * Swamee-Jain friction factor instead of Churchill's, and each answer must satisfy its own inflow equation.
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');

const EXAMPLE = {
  ipr_model: 'linear', pr_psi: 4000, pi_bopd_psi: 1, depth_ft: 8000, tubing_id_in: 2.441,
  roughness_in: 0.0006, oil_api: 35, gas_gravity: 0.65, temp_f: 150, watercut: 0, gor_scf_bbl: 0, whp_psi: 200,
};
const VOGEL = { ...EXAMPLE, ipr_model: 'vogel', qmax_bopd: 2000, watercut: 0.3, gor_scf_bbl: 500 };
delete VOGEL.pi_bopd_psi;

describe('nodal_analysis', () => {
  const tool = TOOLS.find(t => t.name === 'nodal_analysis');
  const { call } = server();
  const run = a => call('nodal_analysis', a);
  const ok = a => run(a).structuredContent;

  test('the tool is listed, ports the digitalmodel solver, and its example is the gas-free hand check', () => {
    expect(tool).toBeDefined();
    expect(tool.portedFrom[0]).toBe('digitalmodel.production_engineering.nodal_solver.NodalSolver.solve');
    expect(tool.example).toEqual(EXAMPLE);
  });

  test('gas-free oil, linear PI: q = Pr - (WHP + rho D/144 + friction), by hand with Swamee-Jain', () => {
    // rho = 141.5/166.5 x 62.4 = 53.0306 lb/ft3; static column 200 + 53.0306 x 8000/144 = 3146.146 psi.
    const rho = (141.5 / 166.5) * 62.4;
    const d = 2.441 / 12;
    const area = Math.PI * d * d / 4;
    const dpf = q => {
      const v = q * 5.615 / 86400 / area;
      const re = rho * v * d / (2 * 6.72e-4);
      const f = 0.25 / Math.log10(0.0006 / 2.441 / 3.7 + 5.74 / re ** 0.9) ** 2;
      return f * rho * v * v * 8000 / (2 * 32.174 * d * 144);
    };
    let lo = 0;
    let hi = 4000;
    for (let i = 0; i < 200; i += 1) {
      const q = (lo + hi) / 2;
      if (4000 - q > 200 + rho * 8000 / 144 + dpf(q)) lo = q; else hi = q;
    }
    const { result: r } = ok(EXAMPLE);
    expect(rho * 8000 / 144 + 200).toBeCloseTo(3146.146, 3);
    expect(Math.abs(r.q_bopd - lo)).toBeLessThan(1);
    expect(r.q_bopd).toBeCloseTo(835.546, 3);
    expect(r.pwf_psi).toBeCloseTo(4000 - r.q_bopd, 9);
    expect(r.liquid_holdup).toBe(1);
    expect(r.aof_bopd).toBe(4000);
    expect([r.confidence, r.q_uncertainty_fraction]).toEqual(['Amber', 0.15]);
  });

  test('Vogel with gas: the answer lies on the Vogel curve', () => {
    const { result: r } = ok(VOGEL);
    const x = r.pwf_psi / 4000;
    expect(Math.abs(2000 * (1 - 0.2 * x - 0.8 * x * x) - r.q_bopd)).toBeLessThan(1e-6);
    expect(r.liquid_holdup).toBeLessThan(1);
  });

  test('Fetkovich n = 1: q = C (Pr^2 - Pwf^2)', () => {
    const a = { ...EXAMPLE, ipr_model: 'fetkovich', c_coeff: 1e-4, n_exponent: 1 };
    delete a.pi_bopd_psi;
    const { result: r } = ok(a);
    expect(Math.abs(1e-4 * (4000 ** 2 - r.pwf_psi ** 2) - r.q_bopd)).toBeLessThan(1e-6);
  });

  test('a Vogel test point is not offered: test_rate_bopd is an unknown field', () => {
    const reply = run({ ...VOGEL, test_rate_bopd: 500 });
    expect(reply.isError).toBe(true);
    expect(reply.content[0].text).toMatch(/unknown field/);
  });

  test.each([[85, 'Green', 0.05], [60, 'Amber', 0.15], [40, 'Red', 0.3]])('test quality %d gives %s, +/- %d', (s, c, u) => {
    const { result: r } = ok({ ...EXAMPLE, test_quality_score: s });
    expect([r.confidence, r.q_uncertainty_fraction]).toEqual([c, u]);
    expect(r.q_high_bopd).toBeCloseTo(r.q_bopd * (1 + u), 9);
  });

  test('a well whose static column exceeds reservoir pressure does not flow and is refused', () => {
    const reply = run({ ...EXAMPLE, pr_psi: 3000 });
    expect(reply.isError).toBe(true);
    expect(reply.content[0].text).toMatch(/no IPR\/VLP intersection/);
  });

  test('inputs of another IPR and a missing PI are refused by name', () => {
    const a = { ...EXAMPLE, c_coeff: 1 };
    expect(run(a).content[0].text).toMatch(/c_coeff: not an input of the linear IPR/);
    const b = { ...EXAMPLE };
    delete b.pi_bopd_psi;
    expect(run(b).content[0].text).toMatch(/pi_bopd_psi: field required for the linear IPR/);
  });

  test('the outflow curve is named as a simplified traverse, not a published correlation', () => {
    const envelope = ok(EXAMPLE);
    expect(envelope.warnings.join(' ')).toMatch(/not Hagedorn-Brown, Beggs-Brill or any published correlation/);
  });
});
