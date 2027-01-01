/**
 * nodal_analysis: tests specific to this tool. Shared checks run in mcp-server.test.js.
 *
 * The gas-free example has an independent Swamee-Jain hand check. The other inflow equation
 * checks test consistency at the returned pressure, without independently solving the traverse.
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
    // Keep the unrounded density for the static column and friction calculations.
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
    expect(lo).toBeCloseTo(835.560571, 6);
    expect(lo - r.q_bopd).toBeCloseTo(0.015014, 6);
    expect(r.q_bopd).toBeCloseTo(835.546, 3);
    expect(r.pwf_psi).toBeCloseTo(4000 - r.q_bopd, 9);
    expect(r.liquid_holdup).toBe(1);
    expect(r.aof_bopd).toBe(4000);
    expect([r.confidence, r.q_uncertainty_fraction]).toEqual(['Amber', 0.15]);

    const { entry } = call('tool_details', { tool: tool.name }).structuredContent.result;
    const published = require('../../mcp-server/catalogue.json').tools.find(t => t.name === tool.name);
    const { comparator } = entry.checked_against;
    expect(published.checked_against).toEqual(entry.checked_against);
    expect(comparator).toContain(`Pr ${EXAMPLE.pr_psi} psi`);
    expect(comparator).toContain(`${(200 + rho * 8000 / 144).toFixed(3)} psi`);
    expect(comparator).toContain(`${r.q_bopd.toFixed(3)} bbl/d`);
    expect(comparator).toContain(`${r.pwf_psi.toFixed(3)} psi`);
    expect(comparator).toContain(`${lo.toFixed(6)} bbl/d`);
    expect(comparator).toContain(`${(lo - r.q_bopd).toFixed(6)} bbl/d`);
  });

  test('Vogel with gas: the answer lies on the Vogel curve', () => {
    const { result: r } = ok(VOGEL);
    const x = r.pwf_psi / 4000;
    expect(Math.abs(2000 * (1 - 0.2 * x - 0.8 * x * x) - r.q_bopd)).toBeLessThan(1e-6);
    expect(r.liquid_holdup).toBeLessThan(1);
  });

  test('Vogel requires some oil, including when watercut is sent as numeric text', () => {
    for (const watercut of [1, '1']) {
      const reply = run({ ...VOGEL, watercut });
      expect(reply.isError).toBe(true);
      expect(reply.content[0].text).toMatch(/watercut:.*less than 1.*Vogel/i);
    }
    expect(ok({ ...VOGEL, watercut: 1 - Number.EPSILON }).result.q_bopd).toBeGreaterThan(0);
    expect(ok({ ...EXAMPLE, watercut: 1 }).result.q_bopd).toBeGreaterThan(0);
  });

  test('direct calculation also refuses an all-water Vogel well', () => {
    expect(() => tool.compute({ ...VOGEL, watercut: 1 })).toThrow(/watercut:.*Vogel/);
  });

  test('direct calls reject invalid scalars by name before doing arithmetic', () => {
    const fetkovich = { ...VOGEL, ipr_model: 'fetkovich', c_coeff: 1e-4, n_exponent: 1 };
    delete fetkovich.qmax_bopd;
    for (const inputs of [EXAMPLE, VOGEL, fetkovich]) {
      for (const key of [...Object.keys(inputs), 'test_quality_score']) {
        for (const value of [NaN, Infinity, true, false, null, [], [null], '2 psi', '2026-01-01', 'P1D', '2+3i']) {
          const args = { ...inputs, [key]: value };
          expect(tool.crossCheck(args)).toContain(key);
          expect(() => tool.compute(args)).toThrow(key);
        }
      }
    }
  });

  test('Vogel distinguishes the published oil rate from the gross-liquid assumption with water', () => {
    const wet = ok(VOGEL);
    expect(wet.validity_range.join(' ')).toMatch(/Vogel.*oil rate.*excludes.*oil, gas and water/i);
    expect(wet.assumptions.join(' ')).toMatch(/qmax_bopd.*gross liquid.*zero flowing pressure/i);
    expect(wet.warnings.join(' ')).toMatch(/Vogel.*outside.*published.*gross liquid/i);
    expect(wet.result.q_bopd).toBe(wet.result.q_liquid_bopd);
    expect(wet.result.aof_bopd).toBe(VOGEL.qmax_bopd);
    expect(ok({ ...VOGEL, watercut: 0 }).warnings.join(' ')).not.toMatch(/outside.*published/i);
    expect(tool.inputSchema.properties.qmax_bopd.description).toMatch(/gross liquid.*Pwf = 0/i);
    expect(tool.inputSchema.properties.watercut.description).toMatch(/Vogel < 1/);
    expect(tool.evidence.known_limits.join(' ')).toMatch(/Vogel.*qmax_bopd.*gross liquid/i);
  });

  test('the method gives the capped search bracket and the integer fallback scan', () => {
    const { description } = ok(EXAMPLE).method;
    expect(description).toContain('AOF is the rate at zero flowing pressure');
    expect(description).toContain('H = min(10000, 1.1 * AOF)');
    expect(description).toContain('min(1e-10, H/2)');
    expect(description).toMatch(/from 10 .*below trunc\(H\).*max\(1, trunc\(H\/20\)\)/);
  });

  test('the citation distinguishes generated cases, the hand check and the Vogel consistency check', () => {
    const { note } = ok(VOGEL).method.citations[0];
    expect(note).toMatch(/tool generated the golden cases/i);
    expect(note).toMatch(/only the gas-free linear example.*hand calculation/i);
    expect(note).toMatch(/Vogel.*inflow.*only/i);
    expect(tool.catalog.page.example).toContain(`${EXAMPLE.pr_psi} psi`);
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
