/**
 * Issue #374: every tool that cites an API or DNV standard states which edition it follows
 * (method.edition_basis), in one of two fixed forms, and docs/mcp/EXAMPLES.md shows the same line.
 */
const fs = require('fs');
const path = require('path');
const { TOOLS, createHandler } = require('../../mcp-server/server');
const { EDITION_NOT_ESTABLISHED, followsEdition } = require('../../mcp-server/tools/common');

const FOLLOWS = /^Follows \S.* \S+\. A later edition \(.+\) exists and was not checked\.$/;
const EXAMPLES = fs.readFileSync(path.join(__dirname, '..', '..', 'docs', 'mcp', 'EXAMPLES.md'), 'utf8');

const citesApiOrDnv = citations => (citations || [])
  .some(c => /^(api|dnv)/i.test(c.code_id || '') || /^(API|DNV)\b/.test(c.publisher || ''));

const validBasis = text => text === EDITION_NOT_ESTABLISHED || FOLLOWS.test(text || '');

// Names of tools that cite API or DNV and lack a valid edition_basis in their reply.
function missingEditionBasis(tools, call) {
  return tools
    .filter(tool => citesApiOrDnv(tool.compute(tool.example).citations))
    .filter(tool => !validBasis(call(tool).method.edition_basis))
    .map(tool => tool.name);
}

function callerFor() {
  const handle = createHandler({ env: {} });
  return tool => {
    const reply = handle({
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', 'mcp-protocol-version': '2025-11-25' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: tool.name, arguments: tool.example } }),
    });
    return JSON.parse(reply.body).result.structuredContent;
  };
}

test('every tool that cites an API or DNV standard returns edition_basis', () => {
  const call = callerFor();
  expect(missingEditionBasis(TOOLS, call)).toEqual([]);
  expect(TOOLS.filter(t => citesApiOrDnv(t.compute(t.example).citations)).length).toBeGreaterThan(0);
});

test('the check fails for a tool that cites a standard without edition_basis', () => {
  const tool = TOOLS.find(t => t.editionBasis);
  const bare = { ...tool };
  delete bare.editionBasis;
  const call = t => ({ method: { ...(t.editionBasis ? { edition_basis: t.editionBasis } : {}) } });
  expect(missingEditionBasis([bare], call)).toEqual([tool.name]);
  expect(missingEditionBasis([{ ...bare, editionBasis: 'Follows DNV-RP-X 2020.' }], call)).toEqual([tool.name]);
});

test('the two fixed forms', () => {
  expect(validBasis(EDITION_NOT_ESTABLISHED)).toBe(true);
  expect(validBasis(followsEdition('DNV-RP-C203', '2011-10', '2024-10'))).toBe(true);
  expect(validBasis('Follows DNV-RP-C203 2011-10.')).toBe(false);
});

test('docs/mcp/EXAMPLES.md shows the same edition basis for each tool', () => {
  const rows = new Map([...EXAMPLES.matchAll(/^\| `([a-z0-9_]+)` \| (.+) \| (.+) \|$/gm)].map(m => [m[1], m[3]]));
  const expected = TOOLS.filter(t => t.editionBasis).map(t => [t.name, t.editionBasis]);
  expect([...rows.entries()].sort()).toEqual(expected.sort());
});
