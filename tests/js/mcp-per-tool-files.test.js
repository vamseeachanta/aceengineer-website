'use strict';

// Adding an MCP tool is a files-only change (PRO-153, #460): every tool brings its own test files, and the
// shared tests read counts, words and the list limit from those files. This suite names a missing file.
const fs = require('fs');
const path = require('path');
const { TOOLS } = require('../../mcp-server/server');
const { loadQuestions } = require('../mcp-acceptance/questions.js');
const {
  PER_TOOL_LIMIT, FIXED_ALLOWANCE, EXCEPTIONS, BASE_TOOLS, formatCount, entrySize, listLimit, toolProblems, totalProblem,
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
  // A tool entry of exactly `size` characters, padded in its description.
  const toolOf = (name, size) => {
    const entry = { ...legacy.tools.find(t => !Object.hasOwn(EXCEPTIONS, t.name)), name, description: '' };
    entry.description = 'x'.repeat(size - entrySize(entry));
    expect(entrySize(entry)).toBe(size);
    return entry;
  };
  // The reply grows by the entry and one comma when the tool is added at the end of the list.
  const withTool = entry => ({ tools: [...legacy.tools, entry], total: legacy.sizes.total + entrySize(entry) + 1 });

  test('is 1,300 characters per tool, an exception list that only shrinks, and the sum of the per-tool limits', () => {
    expect([PER_TOOL_LIMIT, FIXED_ALLOWANCE]).toEqual([1300, 1500]);
    expect(BASE_TOOLS).toHaveLength(39);
    expect(new Set(BASE_TOOLS).size).toBe(BASE_TOOLS.length);
    expect(BASE_TOOLS.filter(name => !names.includes(name))).toEqual([]);
    for (const size of Object.values(EXCEPTIONS)) expect(size).toBeGreaterThan(PER_TOOL_LIMIT);
    expect(listLimit(['a', 'b'])).toBe(1500 + 2 * 1301);
    expect(listLimit(['fire_water_demand'])).toBe(1500 + EXCEPTIONS.fire_water_demand + 1);
    expect(formatCount(154393)).toBe('154,393');
  });

  test('a new tool of 1,299 characters passes on the full list', () => {
    const { tools, total } = withTool(toolOf('a_new_tool', 1299));
    expect(toolProblems(tools)).toEqual([]);
    expect(totalProblem(tools, total)).toBe('');
  });

  test('a new tool of 1,301 characters fails and the message says what to shorten', () => {
    const { tools } = withTool(toolOf('a_new_tool', 1301));
    const problems = toolProblems(tools);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(/^a_new_tool uses 1,301 characters in tools\/list, above its limit of 1,300: shorten it by 1\. /);
    expect(problems[0]).toMatch(/Largest parts: inputSchema rules and names \d+, description \d+, field titles \d+; longest field titles: /);
    expect(problems[0]).toContain('keep every unit, range, stated default, warning and edition');
  });

  test('an excepted tool that grows by one character fails; one that shrinks must lower its number', () => {
    const [name, size] = Object.entries(EXCEPTIONS)[0];
    const others = legacy.tools.filter(t => t.name !== name);
    expect(toolProblems([...others, toolOf(name, size)])).toEqual([]);
    expect(toolProblems([...others, toolOf(name, size + 1)])).toEqual([
      expect.stringMatching(new RegExp(`^${name} uses ${formatCount(size + 1)} characters in tools/list, above its recorded size of ${formatCount(size)}: shorten it by 1\\.`)),
    ]);
    expect(toolProblems([...others, toolOf(name, size - 1)])).toEqual([
      `${name} shrank to ${formatCount(size - 1)} characters: lower its EXCEPTIONS size from ${formatCount(size)} to ${formatCount(size - 1)} in tests/mcp-acceptance/list-limit.js.`,
    ]);
    expect(toolProblems([...others, toolOf(name, 1300)])[0]).toMatch(/delete its line from EXCEPTIONS/);
  });

  test('the whole reply fails when the wrapper and instructions outgrow the fixed allowance', () => {
    const fixed = legacy.sizes.total - legacy.tools.reduce((s, t) => s + entrySize(t) + 1, 0);
    expect(fixed).toBeLessThanOrEqual(FIXED_ALLOWANCE);
    const limit = listLimit(names);
    expect(totalProblem(legacy.tools, limit)).toBe('');
    expect(totalProblem(legacy.tools, limit + 1)).toMatch(/uses [\d,]+ of [\d,]+ characters/);
  });

  // The prose states the rule, never the current value, so that a new tool does not edit it.
  test.each(['mcp-server/README.md', 'tests/mcp-acceptance/README.md'])('%s states the rule and points to list-limit.js', file => {
    const text = read(file).replace(/\s+/g, ' ');
    expect(text).toContain(`${formatCount(PER_TOOL_LIMIT)} characters per tool`);
    expect(text).toContain('sum of the per-tool limits');
    expect(text).toContain('list-limit.js');
    expect(text).not.toMatch(/48,000|for each tool added after|at least 1,000 characters free/);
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
