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
  ? { ...r, catalogue_tools: null, matches: Array.isArray(r.matches) ? r.matches.map(({ score, ...m }) => m) : r.matches } : r);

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
    const reference = golden.cases.find(c => c.tool === name && c.outcome);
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

// The find_tool page dates its tool count and scores: "the catalogue of <date>, which lists N tools besides
// `find_tool`". The page must agree with a run on the committed catalogue on everything but those, and on those
// too while the catalogue still lists N tools. A page that names no catalogue, or one larger than the committed
// one, is reported.
const CATALOGUE_NOTE = /catalogue of (\d{1,2} [A-Z][a-z]+ \d{4}), which lists (\d+) tools besides `find_tool`/;
const findTool = TOOLS.find(tool => tool.name === 'find_tool');

function findToolPage(text) {
  const example = examples(new Map([['find_tool', text]])).get('find_tool');
  const live = findTool.compute(example.args).result;
  const note = CATALOGUE_NOTE.exec(text);
  if (!note) return ['find_tool: the page does not name the catalogue its tool count and scores come from'];
  const count = Number(note[2]);
  const found = [];
  if (example.result.catalogue_tools !== count) found.push(`find_tool: the note gives ${count} tools, the result ${example.result.catalogue_tools}`);
  if (count > live.catalogue_tools) found.push(`find_tool: the note gives ${count} tools, the catalogue lists ${live.catalogue_tools}`);
  if (!isDeepStrictEqual(unpinned('find_tool', example.result), unpinned('find_tool', live))) found.push('find_tool: matches differ from a run on the catalogue');
  else if (count === live.catalogue_tools && !isDeepStrictEqual(example.result, live)) found.push('find_tool: scores differ from a run on the catalogue');
  return found;
}

test('the find_tool page dates its count and scores, and equals a run while the catalogue has that count', () => {
  expect(findToolPage(pages.get('find_tool'))).toEqual([]);
});

// The meta-tests below must not depend on whether the page is current: they read the count and the first score
// from the page itself, and the cases that need a current page first build one from it, with the note's count
// and the Result block set to a run on the committed catalogue. A tool landing on main then leaves them green.
const live = findTool.compute({ job: 'Burst pressure of a subsea pipeline' }).result;
const RESULT_BLOCK = /(Result:\n\n```json\n)[\s\S]*?(^```$)/m;
function currentPage(text, count = live.catalogue_tools, result = live) {
  const shown = CATALOGUE_NOTE.exec(text)[2];
  return text.split(`lists ${shown} tools`).join(`lists ${count} tools`)
    .replace(RESULT_BLOCK, (_m, head, tail) => `${head}${JSON.stringify(result, null, 2)}\n${tail}`);
}
const page = pages.get('find_tool');
const shownCount = Number(CATALOGUE_NOTE.exec(page)[2]);
const shownScore = examples(new Map([['find_tool', page]])).get('find_tool').result.matches[0].score;
const current = currentPage(page);
const liveCount = live.catalogue_tools;

test('the synthesized current find_tool page holds the live run and passes', () => {
  const example = examples(new Map([['find_tool', current]])).get('find_tool');
  expect(example.result).toEqual(live);
  expect(Number(CATALOGUE_NOTE.exec(current)[2])).toBe(liveCount);
  expect(findToolPage(current)).toEqual([]);
});

test.each([
  ['no catalogue note', page, [/catalogue of [^,]+, which lists \d+ tools besides `find_tool`/, 'committed catalogue'],
    ['find_tool: the page does not name the catalogue its tool count and scores come from']],
  ['a changed score', current, [`"score": ${live.matches[0].score}`, '"score": 26.073'], ['find_tool: scores differ from a run on the catalogue']],
  ['a note and count that disagree', current, [`"catalogue_tools": ${liveCount}`, `"catalogue_tools": ${liveCount - 1}`],
    [`find_tool: the note gives ${liveCount} tools, the result ${liveCount - 1}`, 'find_tool: scores differ from a run on the catalogue']],
  ['a count above the catalogue', page, [`lists ${shownCount} tools`, `lists ${liveCount + 1} tools`],
    [`find_tool: the note gives ${liveCount + 1} tools, the result ${shownCount}`, `find_tool: the note gives ${liveCount + 1} tools, the catalogue lists ${liveCount}`]],
  ['a changed match', page, ['"tool": "pipe_burst"', '"tool": "pipe_burst_x"'], ['find_tool: matches differ from a run on the catalogue']],
])('find_tool page with %s is reported', (_label, text, [before, after], expected) => {
  expect(text).toMatch(before);
  const changed = text.replace(before, after);
  expect(changed).not.toEqual(text);
  expect(findToolPage(changed)).toEqual(expected);
});

test('an older dated find_tool page passes on its count and match order alone', () => {
  // As tools land the page keeps its dated count and scores; only what the tool decides is checked.
  // Start from a current page, date it one tool back with a different score; every edit must hit the page.
  const older = { ...live, catalogue_tools: liveCount - 1, matches: live.matches.map((m, i) => (i ? m : { ...m, score: 26.073 })) };
  const text = currentPage(current, liveCount - 1, older);
  expect(text).toContain(`lists ${liveCount - 1} tools`);
  expect(text).toContain(`"catalogue_tools": ${liveCount - 1}`);
  expect(text).toContain('"score": 26.073');
  expect(text).not.toEqual(current);
  expect(findToolPage(text)).toEqual([]);
});

test('the page shows a count and a first score of its own (read from the page, not the live run)', () => {
  expect(Number.isInteger(shownCount) && shownCount > 0 && shownCount <= liveCount).toBe(true);
  expect(typeof shownScore === 'number' && shownScore > 0).toBe(true);
});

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
