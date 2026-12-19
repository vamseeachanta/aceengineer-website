/**
 * Issue #374: every tool that cites a standard states which edition it follows
 * (method.edition_basis), in one of two fixed forms, and docs/mcp/EXAMPLES.md shows the same line.
 */
const fs = require('fs');
const path = require('path');
const { TOOLS, createHandler } = require('../../mcp-server/server');
const { PUBLISHER_EDITIONS } = require('../../mcp-server/editions');
const { EDITION_NOT_ESTABLISHED, followsEdition } = require('../../mcp-server/tools/common');

const FOLLOWS = /^Follows \S.* \S+\. A later edition \(.+\) exists and was not checked\.$/;
const EXAMPLES = fs.readFileSync(path.join(__dirname, '..', '..', 'docs', 'mcp', 'EXAMPLES.md'), 'utf8');

// A standard is cited through the citation's code_id or publisher, or through a reference that opens with
// the designation of a standards body. Papers, textbooks and the calculation library are not standards.
const BODIES = 'API|DNV|DNVGL|DET NORSKE VERITAS|ISO|EN|BS|IEC|ASME|ASTM|AISC|AWS|AGA|ABS|NORSOK|NACE|AMPP|PIANC';
const CODE_ID = new RegExp(`^(${BODIES})-`, 'i');
const DESIGNATION = new RegExp(`^(${BODIES})\\b`, 'i');
const citesStandard = outcome => (outcome.citations || [])
  .some(c => CODE_ID.test(c.code_id || '') || DESIGNATION.test(c.publisher || ''))
  || (outcome.references || []).some(text => DESIGNATION.test(text));

const validBasis = text => text === EDITION_NOT_ESTABLISHED || FOLLOWS.test(text || '');

// Names of tools that cite a standard and lack a valid edition_basis in their reply.
function missingEditionBasis(tools, call) {
  return tools
    .filter(tool => citesStandard(tool.compute(tool.example)))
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

test('every tool that cites a standard returns edition_basis, and no other tool does', () => {
  const call = callerFor();
  expect(missingEditionBasis(TOOLS, call)).toEqual([]);
  const citing = TOOLS.filter(t => citesStandard(t.compute(t.example))).map(t => t.name);
  expect(citing).toEqual(TOOLS.filter(t => t.editionBasis).map(t => t.name));
  expect(citing).toEqual(expect.arrayContaining(['pipe_wall_thickness', 'berthing_energy', 'sn_fatigue_life']));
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
  expect(validBasis(followsEdition('DNV-RP-C203', '2011-10'))).toBe(true);
  expect(validBasis('Follows DNV-RP-C203 2011-10.')).toBe(false);
  // Without a publisher page the later edition cannot be named.
  expect(() => followsEdition('PIANC WG33', '2002')).toThrow(/No publisher edition/);
});

test('docs/mcp/EXAMPLES.md shows the same edition basis for each tool', () => {
  const rows = new Map([...EXAMPLES.matchAll(/^\| `([a-z0-9_]+)` \| (.+) \| (.+) \|$/gm)].map(m => [m[1], m[3]]));
  const expected = TOOLS.filter(t => t.editionBasis).map(t => [t.name, t.editionBasis]);
  expect([...rows.entries()].sort()).toEqual(expected.sort());
});

test.each([
  [{ citations: [{ code_id: 'iso-19901-4' }] }, true],
  [{ references: ['EN 13852-1 crane loads'] }, true],
  [{ citations: [{ code_id: 'asme-b31-3', publisher: 'ASME' }] }, true],
  [{ citations: [{ code_id: 'digitalmodel', publisher: 'digitalmodel' }], references: ['Arps, Trans. AIME 160 (1945)'] }, false],
])('a cited standard is recognised: %j', (outcome, expected) => {
  expect(citesStandard(outcome)).toBe(expected);
});

test('an established edition is the edition of the citation, with its record named in the tool module', () => {
  const established = TOOLS.filter(t => FOLLOWS.test(t.editionBasis || ''));
  expect(established.length).toBeGreaterThan(0);
  for (const tool of established) {
    const [revision] = tool.compute(tool.example).citations[0].revision.match(/^\d{4}(-\d\d)?/);
    expect([tool.name, tool.editionBasis.split('. A later')[0].includes(revision)]).toEqual([tool.name, true]);
    const source = fs.readFileSync(path.join(__dirname, '..', '..', tool.source), 'utf8');
    expect([tool.name, /Issue #374 record: /.test(source)]).toEqual([tool.name, true]);
  }
});

test('docs/mcp/EXAMPLES.md shows the publisher edition, page and date of each standard', () => {
  const expected = Object.entries(PUBLISHER_EDITIONS).map(([standard, p]) => (p.edition
    ? `| ${standard} | ${p.edition} | [page](${p.url}), ${p.checked} |`
    : `| ${standard} | later edition not checked | no publisher page could be read |`));
  for (const row of expected) expect(EXAMPLES).toContain(`\n${row}\n`);
  for (const p of Object.values(PUBLISHER_EDITIONS).filter(x => x.edition)) {
    expect(p.url).toMatch(/^https:\/\/www\.(apiwebstore\.org|asme\.org|dnv\.com)\//);
    expect(p.checked).toMatch(/^\d{4}-\d\d-\d\d$/);
  }
});

test('every description says what to supply, names a unit and says the result is a screening result', () => {
  const UNIT = /\b(in|and|or) (m|m2|mm|s|kN|MPa|psi|kg\/m3?|degrees|inches|hours|percent|tonnes-force|bbl\/day|years|USD(\/kW)?|N\/m|kJ|t|1\/°C)(?![\w/])|\((bbl|Mcf)\)/;
  for (const tool of TOOLS) {
    expect([tool.name, /\bSupply /.test(tool.description), /Screening result only\./.test(tool.description), UNIT.test(tool.description)])
      .toEqual([tool.name, true, true, true]);
  }
});
