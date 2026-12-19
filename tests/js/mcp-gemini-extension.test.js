/**
 * plugins/aceengineer/gemini-extension.json: the Gemini CLI extension for the live
 * server. Field rules follow the Gemini CLI extension reference, read on 19 Dec 2026:
 * https://github.com/google-gemini/gemini-cli/blob/main/docs/extensions/reference.md
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const FOLDER = 'plugins/aceengineer';
const readJson = file => JSON.parse(fs.readFileSync(path.join(ROOT, file), 'utf8'));
const manifest = readJson(`${FOLDER}/gemini-extension.json`);
const version = readJson('package.json').version;
const liveUrl = readJson(`${FOLDER}/.mcp.json`).mcpServers.aceengineer.url;

function problems(doc) {
  const found = [];
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(doc.name)) found.push('name must be lowercase letters, digits and dashes');
  if (doc.name !== path.basename(FOLDER)) found.push('name differs from the folder');
  if (doc.version !== version) found.push('version differs from package.json');
  const servers = Object.entries(doc.mcpServers || {});
  if (servers.length !== 1 || servers[0][0] !== 'aceengineer') found.push('one server named aceengineer');
  for (const [, server] of servers) {
    if (server.httpUrl !== liveUrl) found.push('httpUrl differs from .mcp.json');
    // url alone selects SSE, which the server does not offer; extensions may not set trust.
    for (const key of Object.keys(server)) if (key !== 'httpUrl') found.push(`unexpected key ${key}`);
  }
  return found;
}

test('the manifest names the live server and the package version', () => {
  expect(liveUrl).toMatch(/^https:\/\//);
  expect(problems(manifest)).toEqual([]);
});

test.each([
  ['a wrong URL', d => { d.mcpServers.aceengineer.httpUrl = 'https://aceengineer.com/api/mcp'; }, ['httpUrl differs from .mcp.json']],
  ['the SSE key', d => { d.mcpServers.aceengineer = { url: liveUrl }; }, ['httpUrl differs from .mcp.json', 'unexpected key url']],
  ['a trust setting', d => { d.mcpServers.aceengineer.trust = true; }, ['unexpected key trust']],
  ['an older version', d => { d.version = '0.9.0'; }, ['version differs from package.json']],
  ['another name', d => { d.name = 'Ace_Engineer'; }, ['name must be lowercase letters, digits and dashes', 'name differs from the folder']],
  ['no server', d => { delete d.mcpServers; }, ['one server named aceengineer']],
])('%s is reported', (_label, edit, message) => {
  const doc = JSON.parse(JSON.stringify(manifest));
  edit(doc);
  expect(problems(doc)).toEqual(message);
});
