'use strict';

// Adding an MCP tool is a files-only change (PRO-153, #460): every tool brings its own test files, and the
// shared tests read counts, words and the list limit from those files. This suite names a missing file.
const fs = require('fs');
const path = require('path');
const { TOOLS } = require('../../mcp-server/server');
const { loadQuestions } = require('../mcp-acceptance/questions.js');
const {
  PER_TOOL_LIMIT, TEXT_ALLOWANCE, CEILING, FIXED_ALLOWANCE, EXCEPTIONS, BASE_TOOLS, formatCount, entrySize,
  skeleton, skeletonSize, ownLimit, toolLimit, listLimit, toolProblems, totalProblem,
} = require('../mcp-acceptance/list-limit');
const { createHandler } = require('../../mcp-server/server');
const { discover } = require('../mcp-acceptance/discovery');

const ROOT = path.join(__dirname, '..', '..');
const names = TOOLS.map(t => t.name);
const exists = rel => fs.existsSync(path.join(ROOT, rel));
const read = rel => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const asked = new Set(loadQuestions().flatMap(q => q.tools));

describe('each tool has its own test files', () => {
  test.each(names)('%s', name => {
    const missing = [];
    if (!asked.has(name)) missing.push(`an acceptance question (tests/mcp-acceptance/questions/${name}.json)`);
    if (!exists(`tests/js/fixtures/mcp-golden/${name}.json`)) missing.push(`golden cases (tests/js/fixtures/mcp-golden/${name}.json)`);
    const discovery = `tests/js/fixtures/mcp-discovery/${name}.json`;
    if (!exists(discovery)) missing.push(`a discovery baseline with guidance phrases (${discovery})`);
    else if (!(JSON.parse(read(discovery)).guidance || []).length) missing.push(`guidance phrases in ${discovery}`);
    if (!exists(`tests/js/mcp-properties/${name}.js`)) missing.push(`a property spec or lookup note (tests/js/mcp-properties/${name}.js)`);
    expect(missing).toEqual([]);
  });

  test('no per-tool file is left for a tool that does not exist', () => {
    const strays = [
      ['tests/js/fixtures/mcp-golden', '.json', f => f !== '_fixture.json'],
      ['tests/js/fixtures/mcp-discovery', '.json', () => true],
      ['tests/js/mcp-properties', '.js', f => !f.startsWith('_')],
      ['tests/js/mcp-tools', '.js', f => !f.startsWith('_')],
      ['scripts/mcp/report-tools', '.js', f => !f.startsWith('_')],
    ].flatMap(([dir, ext, keep]) => fs.readdirSync(path.join(ROOT, dir)).filter(f => f.endsWith(ext) && keep(f))
      .filter(f => !names.includes(f.slice(0, -ext.length))).map(f => `${dir}/${f}`));
    expect(strays).toEqual([]);
  });
});

describe('the list limit', () => {
  const legacy = discover(createHandler, false);
  // A small live tool, whose own limit is PER_TOOL_LIMIT.
  const small = legacy.tools.find(t => !Object.hasOwn(EXCEPTIONS, t.name) && skeletonSize(t) < 900);
  // A tool entry of exactly `size` characters, padded in its description; `fields` extra numeric inputs widen
  // its skeleton.
  const build = (name, fields = 0, base = small) => {
    const extra = Object.fromEntries(Array.from({ length: fields }, (_, i) => [`input_${i}`, { type: 'number', minimum: i, title: '[m]' }]));
    const inputSchema = { ...base.inputSchema, properties: { ...base.inputSchema.properties, ...extra } };
    return { ...base, name, description: '', inputSchema };
  };
  const toolOf = (name, size, fields = 0, base = small) => {
    const entry = build(name, fields, base);
    entry.description = 'x'.repeat(size - entrySize(entry));
    expect(entrySize(entry)).toBe(size);
    return entry;
  };
  // The fewest extra inputs that bring the skeleton of `small` to at least `size`.
  const fieldsFor = size => {
    let n = 0;
    while (skeletonSize(build('probe', n)) < size) n++;
    return n;
  };
  // The reply grows by the entry and one comma when the tool is added at the end of the list.
  const withTool = entry => ({ tools: [...legacy.tools, entry], total: legacy.sizes.total + entrySize(entry) + 1 });

  test('is the larger of 1,300 and skeleton + 250, at most 1,800, a shrinking exception list and the sum of the limits', () => {
    expect([PER_TOOL_LIMIT, TEXT_ALLOWANCE, CEILING, FIXED_ALLOWANCE]).toEqual([1300, 250, 1800, 1500]);
    expect(BASE_TOOLS).toHaveLength(39);
    expect(new Set(BASE_TOOLS).size).toBe(BASE_TOOLS.length);
    expect(BASE_TOOLS.filter(name => !names.includes(name))).toEqual([]);
    for (const [name, size] of Object.entries(EXCEPTIONS)) {
      expect(size).toBeGreaterThan(ownLimit(legacy.tools.find(t => t.name === name)));
    }
    expect(ownLimit(small)).toBe(1300);
    const wide = toolOf('wide', 1700, fieldsFor(1200));
    expect(skeletonSize(wide)).toBeGreaterThanOrEqual(1200);
    expect(ownLimit(wide)).toBe(skeletonSize(wide) + 250);
    const a = toolOf('a', 1000);
    const b = toolOf('b', 1000);
    expect(listLimit([a, b])).toBe(1500 + 2 * 1301);
    const fire = legacy.tools.find(t => t.name === 'fire_water_demand');
    expect(toolLimit(fire)).toBe(EXCEPTIONS.fire_water_demand);
    expect(listLimit([fire])).toBe(1500 + EXCEPTIONS.fire_water_demand + 1);
    expect(formatCount(154393)).toBe('154,393');
  });

  test('the skeleton empties every title and description but keeps input names and rules', () => {
    const entry = {
      name: 'n', title: 'T', description: 'D',
      inputSchema: { type: 'object', properties: { title: { type: 'string', title: 'Title [-]' }, x: { items: { minimum: 0, description: 'v' } } } },
    };
    expect(skeleton(entry)).toEqual({
      name: 'n', title: '', description: '',
      inputSchema: { type: 'object', properties: { title: { type: 'string', title: '' }, x: { items: { minimum: 0, description: '' } } } },
    });
    expect(entry.title).toBe('T');
  });

  test('a new tool of 1,299 characters passes on the full list', () => {
    const { tools, total } = withTool(toolOf('a_new_tool', 1299));
    expect(toolProblems(tools)).toEqual([]);
    expect(totalProblem(tools, total)).toBe('');
  });

  test('a new tool of 1,301 characters with few inputs fails and the message says what to shorten', () => {
    const { tools } = withTool(toolOf('a_new_tool', 1301));
    const problems = toolProblems(tools);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(/^a_new_tool uses 1,301 characters in tools\/list, above its limit of 1,300 \(skeleton [\d,]+\): shorten it by 1\. /);
    expect(problems[0]).toMatch(/Largest parts: .*description \d+.*; longest field titles: /);
    expect(problems[0]).toContain('keep every unit, range, stated default, warning and edition');
  });

  test('a tool with many inputs has its skeleton + 250 and fails one character above it', () => {
    const n = fieldsFor(1300);
    const limit = skeletonSize(build('a_wide_tool', n)) + 250;
    expect(limit).toBeGreaterThan(1300);
    expect(limit).toBeLessThanOrEqual(1800);
    const within = withTool(toolOf('a_wide_tool', limit, n));
    expect(toolProblems(within.tools)).toEqual([]);
    expect(totalProblem(within.tools, within.total)).toBe('');
    expect(toolProblems(withTool(toolOf('a_wide_tool', limit + 1, n)).tools)).toEqual([
      expect.stringMatching(new RegExp(`^a_wide_tool uses ${formatCount(limit + 1)} characters in tools/list, above its limit of ${formatCount(limit)} \\(skeleton ${formatCount(limit - 250)}\\): shorten it by 1\\.`)),
    ]);
  });

  test('a tool whose skeleton alone is above 1,800 must be split', () => {
    const entry = toolOf('a_huge_tool', 2200, fieldsFor(1801));
    expect(skeletonSize(entry)).toBeGreaterThan(1800);
    expect(ownLimit(entry)).toBe(1800);
    expect(toolProblems([...legacy.tools, entry])).toEqual([
      expect.stringMatching(/^a_huge_tool uses 2,200 characters in tools\/list; its JSON rules and input names alone take [\d,]+, above the ceiling of 1,800 with no text at all: split it into smaller tools\.$/),
    ]);
  });

  // Rule 2 as written: the ceiling caps the limit; a skeleton + 250 above 1,800 leaves less text, it is not refused
  // while the entry fits within 1,800 (main's ballast_list_trim: entry 1,794, skeleton 1,623). Such a tool can still
  // fit by cutting text, so at 1,801 it is told to shorten by 1, not to split.
  test('a tool whose skeleton + 250 is above 1,800 passes up to 1,800 and is told to shorten at 1,801', () => {
    const n = fieldsFor(1551);
    const bones = skeletonSize(build('a_dense_tool', n));
    expect(bones + 250).toBeGreaterThan(1800);
    expect(bones).toBeLessThan(1800);
    expect(ownLimit(toolOf('a_dense_tool', 1800, n))).toBe(1800);
    expect(toolProblems(withTool(toolOf('a_dense_tool', 1800, n)).tools)).toEqual([]);
    expect(toolProblems(withTool(toolOf('a_dense_tool', 1801, n)).tools)).toEqual([
      expect.stringMatching(new RegExp(`^a_dense_tool uses 1,801 characters in tools/list, above its limit of 1,800 \\(skeleton ${formatCount(bones)}\\): shorten it by 1\\. `)),
    ]);
  });

  test('an excepted tool that grows by one character fails; one that shrinks must lower its number', () => {
    // An excepted tool that could shrink to its own limit by its description alone.
    const entryOf = name => legacy.tools.find(t => t.name === name);
    const [name, size] = Object.entries(EXCEPTIONS).find(([n]) => entrySize({ ...entryOf(n), description: '' }) < ownLimit(entryOf(n)));
    const live = entryOf(name);
    const others = legacy.tools.filter(t => t.name !== name);
    const sized = n => toolOf(name, n, 0, live);
    expect(toolProblems([...others, sized(size)])).toEqual([]);
    expect(toolProblems([...others, sized(size + 1)])).toEqual([
      expect.stringMatching(new RegExp(`^${name} uses ${formatCount(size + 1)} characters in tools/list, above its recorded size of ${formatCount(size)} `)),
    ]);
    expect(toolProblems([...others, sized(size - 1)])).toEqual([
      `${name} shrank to ${formatCount(size - 1)} characters: lower its EXCEPTIONS size from ${formatCount(size)} to ${formatCount(size - 1)} in tests/mcp-acceptance/list-limit.js.`,
    ]);
    expect(toolProblems([...others, sized(ownLimit(live))])[0]).toMatch(/within its own limit of [\d,]+: delete its line from EXCEPTIONS/);
  });

  test('the whole reply fails when the wrapper and instructions outgrow the fixed allowance', () => {
    const fixed = legacy.sizes.total - legacy.tools.reduce((s, t) => s + entrySize(t) + 1, 0);
    expect(fixed).toBeLessThanOrEqual(FIXED_ALLOWANCE);
    const limit = listLimit(legacy.tools);
    expect(totalProblem(legacy.tools, limit)).toBe('');
    expect(totalProblem(legacy.tools, limit + 1)).toMatch(/uses [\d,]+ of [\d,]+ characters/);
  });

  // The prose states the rule, never the current value, so that a new tool does not edit it.
  test.each(['mcp-server/README.md', 'tests/mcp-acceptance/README.md'])('%s states the rule and points to list-limit.js', file => {
    const text = read(file).replace(/\s+/g, ' ');
    expect(text).toContain(`larger of ${formatCount(PER_TOOL_LIMIT)} characters and its skeleton + ${formatCount(TEXT_ALLOWANCE)}`);
    expect(text).toContain(`${formatCount(CEILING)}`);
    expect(text).toContain('sum of the per-tool limits');
    expect(text).toContain('list-limit.js');
    expect(text).not.toMatch(/48,000|for each tool added after|at least 1,000 characters free/);
    // The text states what the gate does: the limit is capped at 1,800, and only a tool that cannot fit is split.
    expect(text).toContain(`at most ${formatCount(CEILING)}, even when the skeleton + ${formatCount(TEXT_ALLOWANCE)} is larger`);
    expect(text).not.toMatch(/skeleton \+ 250 is (larger|above 1,800) must be split/);
    expect(text).not.toMatch(/questions\.json|mcp-discovery\.json/);
  });
});

describe('report entries of a tool added later', () => {
  const later = extra => ({
    a_new_tool: {
      labels: { a_new_input_m: ['A new input', 'x', 'm'], a_new_result_kn: ['A new result', 'F', 'kN'], ...extra },
      plot: ({ q }) => ({ checked: i => `A check for ${q(i, 'a_new_input_m')}`, still: 's', limit: { none: 'n' }, sweep: { none: 'n' } }),
      primary: 'a_new_result_kn',
    },
  });
  const load = files => {
    jest.resetModules();
    jest.doMock('../../scripts/mcp/report-tool-files', () => ({ reportToolFiles: () => files }));
    return {
      labels: require('../../scripts/mcp/report-labels'),
      plots: require('../../scripts/mcp/report-plots'),
      answer: require('../../scripts/mcp/report-answer').answer,
    };
  };
  afterEach(() => {
    jest.dontMock('../../scripts/mcp/report-tool-files');
    jest.resetModules();
  });

  test('come from scripts/mcp/report-tools/<tool>.js, not the shared tables', () => {
    const { labels, plots, answer } = load(later({ utilisation: ['Utilisation', 'U'] }));
    expect(labels.a_new_input_m).toEqual(['A new input', 'x', 'm']);
    expect(plots.a_new_tool.checked({ a_new_input_m: 2 })).toBe('A check for 2 m');
    expect(answer({ tool: 'a_new_tool', inputs: {}, result: { a_new_result_kn: 12.5 } })).toBe('The a new result is 12.5 kN.');
  });

  test('a label that gives a shared field another meaning is refused', () => {
    expect(() => load(later({ utilisation: ['Usage', 'U', '%'] }))).toThrow(/report-tools\/a_new_tool\.js: label utilisation differs/);
  });

  test('a second plot entry for a tool in the shared table is refused', () => {
    expect(() => load({ cash_flow_value: later().a_new_tool })).toThrow(/cash_flow_value already has a plot entry/);
  });
});
