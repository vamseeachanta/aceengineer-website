/**
 * server.json: the MCP Registry entry for the live server. Submission is an owner
 * step (docs/mcp/EXPOSURE.md). The field rules follow the registry schema named
 * in the file's $schema, read on 19 Dec 2026.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const read = file => fs.readFileSync(path.join(ROOT, file), 'utf8');
const entry = JSON.parse(read('server.json'));

const expected = {
  version: JSON.parse(read('package.json')).version,
  pluginUrl: JSON.parse(read('plugins/aceengineer/.mcp.json')).mcpServers.aceengineer.url,
  installUrl: (/^Server URL: `([^`]+)`/m.exec(read('docs/mcp/INSTALL.md')) || [])[1],
};

function problems(doc) {
  const found = [];
  const need = (ok, message) => { if (!ok) found.push(message); };
  const text = (value, max) => typeof value === 'string' && value.length > 0 && value.length <= max;
  need(/^https:\/\/static\.modelcontextprotocol\.io\/schemas\/\d{4}-\d\d-\d\d\/server\.schema\.json$/.test(doc.$schema), '$schema');
  need(doc.name === 'io.github.vamseeachanta/deckhand', 'name');
  need(text(doc.title, 100), 'title');
  need(text(doc.description, 100), 'description');
  need(doc.version === expected.version, 'version differs from package.json');
  need(Array.isArray(doc.remotes) && doc.remotes.length === 1, 'one remote');
  const remote = (doc.remotes || [])[0] || {};
  need(remote.type === 'streamable-http', 'remote type');
  need(remote.url === expected.pluginUrl, 'URL differs from plugins/aceengineer/.mcp.json');
  need(remote.url === expected.installUrl, 'URL differs from docs/mcp/INSTALL.md');
  return found;
}

const changed = edit => {
  const doc = JSON.parse(JSON.stringify(entry));
  edit(doc);
  return problems(doc);
};

test('server.json has the required fields, the live URL and the package version', () => {
  expect(expected.installUrl).toBeTruthy();
  expect(problems(entry)).toEqual([]);
  expect(entry.$schema).toBe('https://static.modelcontextprotocol.io/schemas/2025-12-11/server.schema.json');
  expect(entry.title).toBe('Deckhand by AceEngineer');
  expect(entry.websiteUrl).toBe('https://www.aceengineer.com/mcp/');
  expect(entry.repository).toMatchObject({ source: 'github', url: 'https://github.com/vamseeachanta/aceengineer-website' });
  expect(entry.remotes).toEqual([{ type: 'streamable-http', url: 'https://www.aceengineer.com/api/mcp' }]);
  expect(read('docs/mcp/EXPOSURE.md')).toContain(entry.name);
});

test.each([
  ['a wrong URL', d => { d.remotes[0].url = 'https://aceengineer.com/mcp'; },
    ['URL differs from plugins/aceengineer/.mcp.json', 'URL differs from docs/mcp/INSTALL.md']],
  ['an older version', d => { d.version = '0.9.0'; }, ['version differs from package.json']],
  ['a missing name', d => { delete d.name; }, ['name']],
  ['another namespace', d => { d.name = 'io.github.example/deckhand'; }, ['name']],
  ['a description over 100 characters', d => { d.description = 'x'.repeat(101); }, ['description']],
  ['the SSE transport', d => { d.remotes[0].type = 'sse'; }, ['remote type']],
])('%s is reported', (_label, edit, message) => {
  expect(changed(edit)).toEqual(message);
});

test('the registry entry, the extension, the plugin and the marketplace describe the same scope', () => {
  const scope = 'offshore, pipeline, mooring, fatigue, cost and production screening';
  const marketplace = JSON.parse(read('.claude-plugin/marketplace.json')).plugins[0];
  for (const doc of [entry, marketplace, ...['gemini-extension.json', '.claude-plugin/plugin.json']
    .map(f => JSON.parse(read(`plugins/aceengineer/${f}`)))]) {
    expect(doc.description).toMatch(/read-only/i);
    expect(doc.description).toContain(scope);
  }
});

test('the server and client listings use the registry display name and link to Deckhand help', () => {
  const { SERVER_INFO } = require('../../mcp-server/server');
  const { title, description, version, websiteUrl } = entry;
  expect(SERVER_INFO).toMatchObject({ name: 'aceengineer', title, description, version, websiteUrl });
  const plugin = JSON.parse(read('plugins/aceengineer/.claude-plugin/plugin.json'));
  expect(plugin.displayName).toBe(title);
  expect(JSON.parse(read('.claude-plugin/marketplace.json')).plugins[0].displayName).toBe(title);
  expect(JSON.parse(read('plugins/aceengineer/gemini-extension.json')).description).toContain(title);
  expect(plugin.termsOfServiceUrl).toBe(websiteUrl + 'terms/');
  expect(plugin.supportUrl).toBe(websiteUrl + '#support');
  expect(plugin.documentationUrl).toBe(websiteUrl + '#add');
});
