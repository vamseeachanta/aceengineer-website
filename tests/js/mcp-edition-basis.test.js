/**
 * Issue #374: every tool that cites a standard states which edition it follows
 * (method.edition_basis), in one of two fixed forms, and docs/mcp/EXAMPLES.md shows the same line.
 */
const fs = require('fs');
const path = require('path');
const { TOOLS, createHandler } = require('../../mcp-server/server');
const { PUBLISHER_EDITIONS } = require('../../mcp-server/editions');
const {
  EDITION_NOT_ESTABLISHED, STANDARD_BODIES: BODIES, STANDARD_DESIGNATION: DESIGNATION, followsEdition, editionBasisFor,
} = require('../../mcp-server/tools/common');

const FOLLOWS = /^Follows \S.* \S+\. A later edition \(.+\) exists and was not checked\.$/;
const EXAMPLES = fs.readFileSync(path.join(__dirname, '..', '..', 'docs', 'mcp', 'EXAMPLES.md'), 'utf8');

// A standard is cited through the citation's code_id or publisher, or through a reference that opens with
// the designation of a standards body. Papers, textbooks and the calculation library are not standards.
const CODE_ID = new RegExp(`^(${BODIES})-`, 'i');
const citesStandard = outcome => (outcome.citations || [])
  .some(c => CODE_ID.test(c.code_id || '') || DESIGNATION.test(c.publisher || ''))
  || (outcome.references || []).some(text => DESIGNATION.test(text));

// The line for the tool's example. Some tools choose the line from the inputs.
const exampleBasis = tool => editionBasisFor(tool, tool.example);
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
  const call = t => ({ method: { ...(t.editionBasis ? { edition_basis: exampleBasis(t) } : {}) } });
  expect(missingEditionBasis([bare], call)).toEqual([tool.name]);
  expect(missingEditionBasis([{ ...bare, editionBasis: 'Follows DNV-RP-X 2020.' }], call)).toEqual([tool.name]);
});

test('the two fixed forms', () => {
  expect(validBasis(EDITION_NOT_ESTABLISHED)).toBe(true);
  expect(validBasis(followsEdition('DNV-RP-C203', '2011-10'))).toBe(true);
  expect(validBasis('Follows DNV-RP-C203 2011-10.')).toBe(false);
  // Without a publisher page the later edition cannot be named.
  // A renumbered standard names its successor as the later edition.
  expect(followsEdition('DNV-OS-F101', '2013-10', 'DNV-ST-F101')).toMatch(/^Follows DNV-OS-F101 2013-10\. A later edition \(DNV-ST-F101 2021-08/);
  expect(() => followsEdition('PIANC WG33', '2002')).toThrow(/No publisher edition/);
});

test.each([
  ['pipe_burst', {}, /^Follows API RP 1111 2009\./],
  ['pipe_burst', { burst_design_factor: 0.9, net_internal_pressure_mpa: 20, pressure_type: 'design_pressure' }, /^Follows API RP 1111 2009\./],
  ['slay_strain', {}, /^Follows API RP 1111 2009\./],
  ['cathodic_protection_anode_design', { b401_edition: '2005' }, /^Follows DNV-RP-B401 2005-01, amended 2008-04\./],
  ['cathodic_protection_anode_design', { b401_edition: '2010' }, /^Follows DNV-RP-B401 2010-10, amended 2011-04\./],
  ['cathodic_protection_anode_design', { b401_edition: '2017' }, null],
  ['cathodic_protection_anode_design', { b401_edition: '2021' }, null],
  ['pipe_pressure_containment_dnv', { safety_class: 'normal' }, /^Follows DNV-OS-F101 2013-10\./],
  ['pipe_pressure_containment_dnv', { safety_class: 'high' }, /^Follows DNV-OS-F101 2013-10\./],
  ['pipe_pressure_containment_dnv', { safety_class: 'low' }, /^Follows DNV-OS-F101 2013-10\./],
])('%s with %j claims an edition only where the clause was checked', (name, inputs, follows) => {
  const tool = TOOLS.find(t => t.name === name);
  const basis = callerFor()({ name, example: { ...tool.example, ...inputs } }).method.edition_basis;
  if (follows) expect(basis).toMatch(follows);
  else expect(basis).toBe(EDITION_NOT_ESTABLISHED);
});

test('docs/mcp/EXAMPLES.md shows the same edition basis for each tool', () => {
  const rows = new Map([...EXAMPLES.matchAll(/^\| `([a-z0-9_]+)` \| (.+) \| (.+) \|$/gm)].map(m => [m[1], m[3]]));
  const expected = TOOLS.filter(t => t.editionBasis).map(t => [t.name, exampleBasis(t)]);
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
  const established = TOOLS.filter(t => FOLLOWS.test(exampleBasis(t) || ''));
  expect(established.length).toBeGreaterThan(0);
  for (const tool of established) {
    const [revision] = tool.compute(tool.example).citations[0].revision.match(/^\d{4}(-\d\d)?/);
    expect([tool.name, exampleBasis(tool).split('. A later')[0].includes(revision)]).toEqual([tool.name, true]);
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

test('the common instructions cover screening and missing inputs for every tool', () => {
  const { INSTRUCTIONS, NOTICE } = require('../../mcp-server/server');
  // A client runs what it can at once, asks for every missing input in one question and never guesses one. The text of
  // PR #925 ("call tool_details ... then ask") made assistants stop before any calculation in a simulated test.
  expect(INSTRUCTIONS).toContain('Run now what the given inputs allow. Name every missing input together in one question');
  expect(INSTRUCTIONS).toContain('Never guess a value.');
  expect(INSTRUCTIONS).not.toContain('then ask for all in one question');
  expect(INSTRUCTIONS).not.toContain('Ask the user for a missing input. Do not guess it.');
  expect(INSTRUCTIONS).toContain(`Show this notice word for word: "${NOTICE}"`);
  expect(NOTICE).toContain('Screening result');
  for (const tool of TOOLS) {
    expect(tool.description.trim()).not.toBe('');
    expect(Object.keys(tool.inputSchema.properties).length).toBeGreaterThan(0);
  }
});
