/**
 * The usage log's client field: one value of a short fixed list, from the
 * x-ace-client header or the User-Agent product name. The raw headers are never logged.
 */
const fs = require('fs');
const path = require('path');
const { createHandler, TOOLS } = require('../../mcp-server/server');
const { CLIENTS, MAX_HEADER_CHARS, MAX_AGENT_CHARS, clientClass } = require('../../mcp-server/client-class');

const TOOL = TOOLS.find(t => t.name === 'pipe_burst');
const CALL = { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: TOOL.name, arguments: TOOL.example } };

function loggedClient(headers) {
  const lines = [];
  const handle = createHandler({ env: {}, log: entry => lines.push(entry) });
  const reply = handle({
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(CALL),
    clientIp: '192.0.2.10',
  });
  expect(reply.status).toBe(200);
  const calls = lines.filter(l => l.event === 'mcp_tool_call');
  expect(calls).toHaveLength(1);
  return { client: calls[0].client, text: JSON.stringify(lines) };
}

describe('client field of the usage log', () => {
  test('the list is exactly ci, desk, claude, codex, gemini and other', () => {
    expect(CLIENTS).toEqual(['ci', 'desk', 'claude', 'codex', 'gemini', 'other']);
  });

  test.each(CLIENTS)('x-ace-client: %s is logged as itself', name => {
    expect(loggedClient({ 'x-ace-client': name }).client).toBe(name);
    expect(clientClass({ 'x-ace-client': ` ${name.toUpperCase()} ` })).toBe(name);
  });

  test.each([
    ['claude-code/2.1.0 (external, cli)', 'claude'],
    ['Claude-User', 'claude'],
    ['codex_cli_rs/0.80.0 (Ubuntu 24.04; x86_64)', 'codex'],
    ['GeminiCLI/0.20.0 (linux; x64)', 'gemini'],
    ['node', 'other'],
    ['Mozilla/5.0 (compatible; claude)', 'other'],
    ['python-httpx/0.28.1', 'other'],
  ])('User-Agent %j gives %s', (agent, expected) => {
    expect(loggedClient({ 'user-agent': agent }).client).toBe(expected);
  });

  test('an unknown x-ace-client value is other, or the User-Agent class when one is known', () => {
    expect(loggedClient({ 'x-ace-client': 'my-own-bot' }).client).toBe('other');
    expect(loggedClient({ 'x-ace-client': 'my-own-bot', 'user-agent': 'codex_cli_rs/0.80.0' }).client).toBe('codex');
  });

  test('a listed x-ace-client value wins over the User-Agent', () => {
    expect(loggedClient({ 'x-ace-client': 'ci', 'user-agent': 'claude-code/2.1.0' }).client).toBe('ci');
  });

  test('no header at all is other', () => {
    expect(loggedClient({}).client).toBe('other');
    expect(clientClass()).toBe('other');
    expect(clientClass({ 'user-agent': '' })).toBe('other');
  });

  test('an over-long header is not read and counts as other', () => {
    expect(loggedClient({ 'x-ace-client': `ci${' '.repeat(MAX_HEADER_CHARS)}` }).client).toBe('other');
    expect(loggedClient({ 'user-agent': `claude-code/${'9'.repeat(MAX_AGENT_CHARS)}` }).client).toBe('other');
  });

  test('a repeated header uses its first value only', () => {
    expect(clientClass({ 'x-ace-client': ['desk', 'ci'] })).toBe('desk');
  });

  test('the raw header values are never written to the log', () => {
    const agent = 'claude-code/2.1.0-QZXJMARK (external; host QZXJHOST)';
    const custom = 'QZXJCUSTOM-client';
    for (const headers of [{ 'user-agent': agent }, { 'x-ace-client': custom }, { 'x-ace-client': custom, 'user-agent': agent }]) {
      const { client, text } = loggedClient(headers);
      expect(CLIENTS).toContain(client);
      expect(text).not.toMatch(/QZXJ|2\.1\.0|external|-client/);
    }
  });

  test('the live check scripts mark their calls as ci', () => {
    for (const script of ['scripts/mcp-smoke.mjs', 'scripts/mcp-live-check.js']) {
      const source = fs.readFileSync(path.join(__dirname, '..', '..', script), 'utf8');
      expect(source).toMatch(/'x-ace-client': 'ci'/);
    }
  });
});
