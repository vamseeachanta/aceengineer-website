/**
 * docs/mcp/tools/<tool>.md: every tool has a page with a worked example, and each
 * example equals the first result case of that tool in mcp-golden/<tool>.json.
 */
const fs = require('fs');
const path = require('path');
const { isDeepStrictEqual } = require('util');
const { TOOLS } = require('../../mcp-server/server');
const golden = require('./fixtures/mcp-golden');

const DOCS = path.join(__dirname, '..', '..', 'docs', 'mcp');
const TOOL_DOCS = path.join(DOCS, 'tools');
const names = TOOLS.map(tool => tool.name);
// One page per tool; the file name is the tool name.
const pages = new Map(fs.readdirSync(TOOL_DOCS).filter(f => f.endsWith('.md'))
  .map(f => [f.slice(0, -3), fs.readFileSync(path.join(TOOL_DOCS, f), 'utf8')]));

function examples(docs) {
  const found = new Map();
  for (const [name, part] of docs) {
    const blocks = [...part.matchAll(/^```json\n([\s\S]*?)^```$/gm)].map(m => JSON.parse(m[1]));
    found.set(name, {
      title: (/^# `([a-z0-9_]+)`$/m.exec(part) || [])[1],
      prompt: (/^> (.+)$/m.exec(part) || [])[1] || '',
      args: blocks[0],
      result: blocks[1],
      warnings: [...part.matchAll(/^Warning: (.+)$/gm)].map(m => m[1]),
    });
  }
  return found;
}

const leaves = value => (value && typeof value === 'object' ? Object.values(value).flatMap(leaves) : [value]);
const numbersIn = text => (text.match(/\d[\d,]*(?:\.\d+)?/g) || []).map(n => Number(n.replace(/,/g, '')));
const has = (list, n) => list.some(x => Math.abs(x - n) <= 1e-9 * Math.abs(n));

// find_tool's tool count and scores move with every new tool; the record is checked against the catalogue
// in mcp-server.test.js, so the page must agree with it on everything else, including the match order.
const unpinned = (name, r) => (name === 'find_tool' && r
  ? { ...r, catalogue_tools: null, matches: (r.matches || []).map(({ score, ...m }) => m) } : r);

function problems(docs, tools) {
  const found = [];
  const shown = examples(docs);
  for (const name of shown.keys()) if (!tools.includes(name)) found.push(`${name}: not a listed tool`);
  for (const name of tools) {
    const example = shown.get(name);
    if (!example) {
      found.push(`${name}: no example`);
      continue;
    }
    if (example.title !== name) found.push(`${name}: page title differs`);
    const reference = golden.storedCases.find(c => c.tool === name && c.outcome);
    if (!isDeepStrictEqual(example.args, reference.arguments)) found.push(`${name}: arguments differ`);
    if (!isDeepStrictEqual(unpinned(name, example.result), unpinned(name, reference.outcome.result))) found.push(`${name}: result differs`);
    if (!isDeepStrictEqual(example.warnings, reference.outcome.warnings)) found.push(`${name}: warnings differ`);

    // Standard names such as DNV-RP-C203 carry digits that are not inputs.
    const inPrompt = numbersIn(example.prompt.replace(/DNV-RP-\w+/g, ''));
    const allowed = leaves(reference.arguments).flatMap(v => (typeof v === 'string' ? numbersIn(v) : [v]));
    for (const n of inPrompt) if (!has(allowed, n)) found.push(`${name}: prompt gives ${n}, not an input`);
    for (const [key, value] of Object.entries(reference.arguments)) {
      if (typeof value === 'number' && !has(inPrompt, value)) found.push(`${name}: prompt lacks ${key}`);
    }
  }
  return found;
}

const edited = (name, before, after) => new Map([...pages].map(([n, text]) => [n, n === name ? text.replace(before, after) : text]));

test('every tool has a page with an example that equals its reference case', () => {
  expect(problems(pages, names)).toEqual([]);
});

test('a tool without an example is reported', () => {
  expect(problems(pages, [...names, 'new_tool'])).toEqual(['new_tool: no example']);
});

test.each([
  ['a changed result', '"burst_pressure_mpa": 35.96546938775511', '"burst_pressure_mpa": 35.97', ['pipe_burst: result differs']],
  ['a changed argument', '"smts_mpa": 530.9', '"smts_mpa": 531', ['pipe_burst: arguments differ']],
  ['a changed prompt', 'SMTS of 530.9 MPa', 'SMTS of 531 MPa',
    ['pipe_burst: prompt gives 531, not an input', 'pipe_burst: prompt lacks smts_mpa']],
])('%s is reported', (_label, before, after, expected) => {
  expect(pages.get('pipe_burst')).toContain(before);
  expect(problems(edited('pipe_burst', before, after), names)).toEqual(expected);
});

test('INSTALL.md links to the examples and EXAMPLES.md to the tool pages', () => {
  expect(fs.readFileSync(path.join(DOCS, 'INSTALL.md'), 'utf8')).toContain('](EXAMPLES.md)');
  expect(fs.readFileSync(path.join(DOCS, 'EXAMPLES.md'), 'utf8')).toContain('](tools/)');
});
