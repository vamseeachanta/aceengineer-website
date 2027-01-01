/**
 * ovality_collapse: tests specific to this tool. Shared checks run in mcp-server.test.js.
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');

describe('ovality_collapse', () => {
  test('tools/list states the method and the unit of every input', () => {
    const { json } = server().post({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
    const listed = json.result.tools.find(t => t.name === 'ovality_collapse');
    expect(listed.description).toMatch(/unfactored.*collapse pressure in MPa.*ovality.*EPRG 2022/i);
    const ovality = listed.inputSchema;
    const ovalityUnits = {
      outside_diameter_m: 'm', wall_thickness_m: 'm', smys_mpa: 'MPa', youngs_modulus_mpa: 'MPa',
      poisson_ratio: 'dimensionless', ovality_fraction: 'dimensionless',
    };
    expect(ovality.required).toEqual(Object.keys(ovalityUnits));
    for (const [key, unit] of Object.entries(ovalityUnits)) expect(ovality.properties[key].title).toContain(`[${unit}]`);
  });

  test('ovality_collapse solves the cubic root and falls back to the lower component at zero ovality', () => {
    const tool = TOOLS.find(t => t.name === 'ovality_collapse');
    const { call } = server();
    const envelope = call(tool.name, tool.example).structuredContent;
    expect(envelope.code.ported_from.functions).toEqual(['digitalmodel.subsea.pipeline.pipeline_pressure_dnv.dnv_collapse_pressure']);
    expect(envelope.method.citations[0]).toMatchObject({ code_id: 'digitalmodel', section: 'dnv_collapse_pressure' });
    expect(envelope.warnings.join(' ')).toMatch(/Unfactored/);
    const r = envelope.result;
    // The root satisfies (p - p_el)(p^2 - p_p^2) = p p_el p_p f0 (D/t) and lies below both components.
    const lhs = (r.collapse_pressure_mpa - r.elastic_collapse_pressure_mpa)
      * (r.collapse_pressure_mpa ** 2 - r.plastic_collapse_pressure_mpa ** 2);
    const rhs = r.collapse_pressure_mpa * r.elastic_collapse_pressure_mpa * r.plastic_collapse_pressure_mpa * 0.005 * r.d_over_t;
    expect(Math.abs(lhs - rhs)).toBeLessThan(1e-9 * Math.abs(rhs));
    expect(r.collapse_pressure_mpa).toBeLessThan(Math.min(r.elastic_collapse_pressure_mpa, r.plastic_collapse_pressure_mpa));
    const round = call(tool.name, { ...tool.example, ovality_fraction: 0 }).structuredContent.result;
    expect(round.collapse_pressure_mpa).toBe(Math.min(round.elastic_collapse_pressure_mpa, round.plastic_collapse_pressure_mpa));
    const more = call(tool.name, { ...tool.example, ovality_fraction: 0.02 }).structuredContent.result;
    expect(more.collapse_pressure_mpa).toBeLessThan(r.collapse_pressure_mpa);
    expect(() => tool.compute({ ...tool.example, smys_mpa: NaN })).toThrow(/numeric range/);
  });

  // Issue #510: p_p = f_y 2t/D with f_y = 0.96 SMYS (alpha_U 0.96, assumed; DNV-OS-F101 2013 Eq. 5.4).
  // Expected roots solved by hand with the trigonometric cubic formula, not by bisection.
  test.each([
    ['typical', 0.3239, 0.0159, 0.005, 36.294655],
    ['round', 0.3239, 0.0159, 0, 42.413090],
    ['max ovality', 0.3239, 0.0159, 0.05, 20.159115],
    ['thin elastic', 0.6, 0.01, 0.01, 1.933435],
    ['thick plastic', 0.2, 0.02, 0.01, 81.299991],
    ['tiny ovality', 0.3239, 0.0159, 1e-9, 42.413088],
  ])('plastic term uses f_y = 0.96 SMYS: %s', (_label, d, t, f0, expected) => {
    const tool = TOOLS.find(x => x.name === 'ovality_collapse');
    const args = { outside_diameter_m: d, wall_thickness_m: t, smys_mpa: 450, youngs_modulus_mpa: 207000, poisson_ratio: 0.3, ovality_fraction: f0 };
    const r = server().call(tool.name, args).structuredContent.result;
    expect(r.plastic_collapse_pressure_mpa).toBeCloseTo(0.96 * 450 * 2 * t / d, 9);
    expect(Math.abs(r.collapse_pressure_mpa - expected)).toBeLessThan(2e-6);
  });

  test('refuses booleans, null, numeric text with words, NaN and Infinity for every input', () => {
    const tool = TOOLS.find(x => x.name === 'ovality_collapse');
    const { call } = server();
    for (const key of Object.keys(tool.example)) {
      for (const bad of [true, null, 'about 450', NaN, Infinity, -Infinity]) {
        const out = call(tool.name, { ...tool.example, [key]: bad });
        expect(out.isError).toBe(true);
      }
    }
  });
});
