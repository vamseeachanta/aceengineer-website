/**
 * tool_details: tests specific to this tool. Shared checks run in mcp-server.test.js.
 * Issue #582 (pilot P198): the catalogue entry of a tool plus one worked example.
 */
const { server, TOOLS, toolNamed } = require('./mcp-tools/_helpers');
const catalogue = require('../../mcp-server/catalogue.json');

describe('tool_details', () => {
  const { call } = server();
  const details = tool => call('tool_details', { tool });

  test('returns the catalogue entry of the named tool, unchanged', () => {
    const { result } = details('pipe_burst').structuredContent;
    expect(result.entry).toEqual(catalogue.tools.find(entry => entry.name === 'pipe_burst'));
  });

  test('the worked example is the tool example and the reply of the tool to it', () => {
    const tool = toolNamed('wave_number');
    const { result } = details('wave_number').structuredContent;
    const own = call('wave_number', tool.example).structuredContent;
    expect(result.worked_example.prompt).toBe(tool.catalog.page.example);
    expect(result.worked_example.arguments).toEqual(tool.example);
    expect(result.worked_example.result).toEqual(own.result);
    expect(result.worked_example.warnings).toEqual(own.warnings);
  });

  test('every tool of this release has details with a worked example', () => {
    for (const tool of TOOLS) {
      const reply = details(tool.name);
      expect(reply.isError).toBe(false);
      expect(reply.structuredContent.result.entry.name).toBe(tool.name);
      expect(reply.structuredContent.result.worked_example.arguments).toEqual(tool.example);
    }
  });

  test('a name that is not a tool is refused with a pointer to find_tool, not a guess', () => {
    const reply = details('pipe_bursting');
    expect(reply.isError).toBe(true);
    expect(reply.content[0].text).toMatch(/tool: no Deckhand tool named pipe_bursting; call find_tool/);
  });
});
