/**
 * pipe_pressure_containment_dnv: tests specific to this tool. Shared checks run in mcp-server.test.js.
 */
const { server } = require('./mcp-tools/_helpers');

describe('pipe_pressure_containment_dnv', () => {
  test('tools/list describes the DNV-OS-F101 (October 2013) basis and its limits', () => {
    const { json } = server().post({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
    const tool = json.result.tools.find(t => t.name === 'pipe_pressure_containment_dnv');
    expect(tool.description).toMatch(/DNV-OS-F101 Section 5.*burst resistance.*MAOP.*safety class.*No external pressure/i);
  });
});
