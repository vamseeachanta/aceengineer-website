/**
 * slay_strain: tests specific to this tool. Shared checks run in mcp-server.test.js.
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');

describe('slay_strain', () => {
  test('tools/list asks for the check inputs and gives them no default', () => {
    const { json } = server().post({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
    const listed = json.result.tools.find(t => t.name === 'slay_strain');
    expect(listed.description).toMatch(/S-lay.*overbend and sagbend.*Section 4\.3\.2\.2.*no verdict: ask the user/);
    expect(listed.description).not.toMatch(/0\.5 %/);
    const { required, properties } = listed.inputSchema;
    expect(required).toEqual(['outside_diameter_m', 'sagbend_radius_m', 'overbend_radius_m']);
    for (const key of required) expect(properties[key].description).toContain('[m]');
    expect(properties.bending_safety_factor.description).toContain('No default');
  });

  test('the server instructions name the tool', () => {
    const { json } = server().post({ jsonrpc: '2.0', id: 1, method: 'initialize',
      params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } } });
    expect(json.result.instructions).toContain('S-lay overbend and sagbend bending strain');
  });

  test('radii alone give the geometry, a warning and no verdict or allowable', () => {
    const reply = server().call('slay_strain', { outside_diameter_m: 0.32385, sagbend_radius_m: 200, overbend_radius_m: 150 }).structuredContent;
    expect(reply.result).toEqual({ sagbend_strain: 0.32385 / 400, overbend_strain: 0.32385 / 300 });
    expect(reply.warnings).toEqual([expect.stringMatching(/^No verdict: .*wall_thickness_m.*bending_safety_factor\.$/)]);
    expect(reply.method.citations).toEqual([]);
    expect(JSON.stringify(reply)).not.toMatch(/6\.2\.1|RP 1111/);
  });

  test('the check cites 4.3.2.2 and the old 0.5 % limit no longer passes', () => {
    const tool = TOOLS.find(t => t.name === 'slay_strain');
    const { call } = server();
    const envelope = call(tool.name, tool.example).structuredContent;
    expect(envelope.code.ported_from.functions).toEqual(['digitalmodel.subsea.pipeline.api_rp_1111_installation.slay_bending_check']);
    expect(envelope.method.citations[0]).toMatchObject({ code_id: 'api-rp-1111-4t', revision: '2009', section: expect.stringMatching(/^4\.3\.2\.2/) });
    expect([envelope.result.pass_fail, envelope.result.governing_region]).toEqual(['PASS', 'sagbend']);
    const over = call(tool.name, { ...tool.example, sagbend_radius_m: 100 }).structuredContent.result;
    expect(over.sagbend_strain).toBe(0.00254); // below 0.005
    expect(over.pass_fail).toBe('FAIL');
    const deep = call(tool.name, { ...tool.example, sagbend_water_depth_m: 600 }).structuredContent;
    expect([deep.result.sagbend_allowable_strain, deep.result.pass_fail]).toEqual([0, 'FAIL']);
    expect(deep.warnings.join(' ')).toMatch(/pressure alone uses the whole limit/);
    expect(() => tool.compute({ ...tool.example, outside_diameter_m: NaN })).toThrow(/numeric range/);
  });

  test('the same pipe, strain and pressure give the utilisation of pipe_bending_external_pressure', () => {
    const { call } = server();
    const { example } = TOOLS.find(t => t.name === 'slay_strain');
    const lay = call('slay_strain', { ...example, bending_safety_factor: 3.33, sagbend_radius_m: 400 }).structuredContent.result;
    const bend = call('pipe_bending_external_pressure', {
      outside_diameter_m: 0.508, wall_thickness_m: 0.0127, smys_mpa: 448.16, internal_pressure_mpa: 0, ovality_percent: 0.5,
      external_pressure_mpa: lay.sagbend_external_pressure_mpa, bending_strain_percent: 100 * lay.sagbend_strain,
      manufacturing: 'seamless', load_condition: 'installation',
    }).structuredContent.result;
    expect(lay.sagbend_utilisation).toBeCloseTo(bend.utilisation, 12);
  });
});
