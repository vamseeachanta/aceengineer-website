/**
 * docs/mcp/EXAMPLES.md: every listed tool has a worked example, and each example
 * equals the first result case of that tool in mcp-golden.json.
 */
const fs = require('fs');
const path = require('path');
const { isDeepStrictEqual } = require('util');
const { TOOLS } = require('../../mcp-server/server');
const golden = require('./fixtures/mcp-golden.json');

const DOCS = path.join(__dirname, '..', '..', 'docs', 'mcp');
const page = fs.readFileSync(path.join(DOCS, 'EXAMPLES.md'), 'utf8');
const names = TOOLS.map(tool => tool.name);

function examples(markdown) {
  const found = new Map();
  for (const part of markdown.split(/^## /m).slice(1)) {
    const blocks = [...part.matchAll(/^```json\n([\s\S]*?)^```$/gm)].map(m => JSON.parse(m[1]));
    found.set(part.slice(0, part.indexOf('\n')).trim(), {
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

function problems(markdown, tools) {
  const found = [];
  const shown = examples(markdown);
  for (const name of shown.keys()) if (!tools.includes(name)) found.push(`${name}: not a listed tool`);
  for (const name of tools) {
    const example = shown.get(name);
    if (!example) {
      found.push(`${name}: no example`);
      continue;
    }
    const reference = golden.cases.find(c => c.tool === name && c.outcome);
    if (!isDeepStrictEqual(example.args, reference.arguments)) found.push(`${name}: arguments differ`);
    if (!isDeepStrictEqual(example.result, reference.outcome.result)) found.push(`${name}: result differs`);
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

test('every tool has an example that equals its reference case', () => {
  expect(problems(page, names)).toEqual([]);
});

test('a tool without an example is reported', () => {
  expect(problems(page, [...names, 'new_tool'])).toEqual(['new_tool: no example']);
});

test.each([
  ['a changed result', '"burst_pressure_mpa": 35.96546938775511', '"burst_pressure_mpa": 35.97', ['pipe_burst: result differs']],
  ['a changed argument', '"smts_mpa": 530.9', '"smts_mpa": 531', ['pipe_burst: arguments differ']],
  ['a changed prompt', 'SMTS of 530.9 MPa', 'SMTS of 531 MPa',
    ['pipe_burst: prompt gives 531, not an input', 'pipe_burst: prompt lacks smts_mpa']],
])('%s is reported', (_label, before, after, expected) => {
  expect(page).toContain(before);
  expect(problems(page.replace(before, after), names)).toEqual(expected);
});

test('INSTALL.md links to the examples', () => {
  expect(fs.readFileSync(path.join(DOCS, 'INSTALL.md'), 'utf8')).toContain('](EXAMPLES.md)');
});
