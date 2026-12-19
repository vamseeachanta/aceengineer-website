/**
 * slay_strain: tests specific to this tool. Shared checks run in mcp-server.test.js.
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');

describe('slay_strain', () => {
  test('tools/list states the assumed limit and the unit of every input', () => {
    const { json } = server().post({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
    const listed = json.result.tools.find(t => t.name === 'slay_strain');
    expect(listed.description).toMatch(/S-lay.*overbend and sagbend.*assumed 0\.5 % allowable/);
    const slay = listed.inputSchema;
    expect(slay.required).toEqual(['outside_diameter_m', 'sagbend_radius_m', 'overbend_radius_m']);
    for (const key of slay.required) expect(slay.properties[key].description).toContain('[m]');
  });

  test('the server instructions name the tool', () => {
    const { json } = server().post({ jsonrpc: '2.0', id: 1, method: 'initialize',
      params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } } });
    expect(json.result.instructions).toContain('S-lay overbend and sagbend bending strain');
  });

  test('slay_strain reports both regions, the governing one and the assumed limit', () => {
    const tool = TOOLS.find(t => t.name === 'slay_strain');
    const { call } = server();
    const envelope = call(tool.name, tool.example).structuredContent;
    expect(envelope.code.ported_from.functions).toEqual(['digitalmodel.subsea.pipeline.api_rp_1111_installation.slay_bending_check']);
    expect(envelope.method.citations[0]).toMatchObject({ code_id: 'api-rp-1111', revision: null, section: '6.2.1' });
    expect(envelope.assumptions.join(' ')).toMatch(/assumed 0\.5 %/);
    expect(envelope.warnings.join(' ')).toMatch(/assumed/);
    const r = envelope.result;
    expect(r.sagbend_strain).toBe(0.32385 / 400);
    expect(r.overbend_strain).toBe(0.32385 / 300);
    expect(r.governing_region).toBe('overbend');
    const atLimit = call(tool.name, { outside_diameter_m: 0.5, sagbend_radius_m: 50, overbend_radius_m: 60 }).structuredContent.result;
    expect([atLimit.sagbend_utilisation, atLimit.pass_fail, atLimit.governing_region]).toEqual([1, 'PASS', 'sagbend']);
    const over = call(tool.name, { ...tool.example, overbend_radius_m: 30 }).structuredContent.result;
    expect([over.pass_fail, over.governing_region]).toEqual(['FAIL', 'overbend']);
    expect(() => tool.compute({ ...tool.example, outside_diameter_m: NaN })).toThrow(/numeric range/);
  });
});
