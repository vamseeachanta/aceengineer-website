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
    for (const [key, unit] of Object.entries(ovalityUnits)) expect(ovality.properties[key].description).toContain(`[${unit}]`);
  });

  test('the server instructions name the tool', () => {
    const { json } = server().post({ jsonrpc: '2.0', id: 1, method: 'initialize',
      params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } } });
    expect(json.result.instructions).toContain('unfactored collapse pressure with initial ovality');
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
});
