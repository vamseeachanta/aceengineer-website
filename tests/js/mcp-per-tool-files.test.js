'use strict';

// Adding an MCP tool is a files-only change (PRO-153, #460): every tool brings its own test files, and the
// shared tests read counts, words and the list limit from those files. This suite names a missing file.
const fs = require('fs');
const path = require('path');
const { TOOLS } = require('../../mcp-server/server');
const { loadQuestions } = require('../mcp-acceptance/questions.js');
const {
  BASE_LIMIT, PER_ADDED_TOOL, BASE_TOOLS, BASE_COMMIT, addedTools, listLimit, formatCount,
} = require('../mcp-acceptance/list-limit');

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
  test('starts from the 39 tools of ebba42f and adds 1,300 for each later tool', () => {
    expect(BASE_COMMIT).toBe('ebba42f');
    expect([BASE_LIMIT, PER_ADDED_TOOL]).toEqual([48000, 1300]);
    expect(BASE_TOOLS).toHaveLength(39);
    expect(new Set(BASE_TOOLS).size).toBe(BASE_TOOLS.length);
    expect(BASE_TOOLS.filter(name => !names.includes(name))).toEqual([]);
    expect(listLimit(BASE_TOOLS)).toBe(48000);
    expect(listLimit([...BASE_TOOLS, 'semisub_stability'])).toBe(49300);
    expect(listLimit([...BASE_TOOLS, 'semisub_stability', 'a_new_tool'])).toBe(50600);
    expect(addedTools(names)).toEqual(names.filter(name => !BASE_TOOLS.includes(name)));
    expect(listLimit()).toBe(48000 + 1300 * addedTools(names).length);
    expect(formatCount(listLimit(BASE_TOOLS))).toBe('48,000');
  });

  // The prose states the rule, never the current value, so that a new tool does not edit it.
  test.each(['mcp-server/README.md', 'tests/mcp-acceptance/README.md'])('%s states the rule and points to list-limit.js', file => {
    const text = read(file).replace(/\s+/g, ' ');
    expect(text).toContain(`${formatCount(BASE_LIMIT)} characters plus ${formatCount(PER_ADDED_TOOL)} for each tool added after #421 (\`${BASE_COMMIT}\`)`);
    expect(text).toContain('list-limit.js');
    const limits = [...text.matchAll(/(?:under|limit is|below) (?:the list limit: )?(\d{2},\d{3}) characters/g)].map(m => m[1]);
    expect(limits.filter(n => n !== formatCount(BASE_LIMIT))).toEqual([]);
    expect(text).not.toMatch(/questions\.json|mcp-discovery\.json/);
  });
});

describe('report entries of a tool added later', () => {
  const later = extra => ({
    a_new_tool: {
      labels: { a_new_input_m: ['A new input', 'x', 'm'], a_new_result_kn: ['A new result', 'F', 'kN'], ...extra },
      plot: ({ q }) => ({
        checked: i => `A check for ${q(i, 'a_new_input_m')}`, checks: ['the new input'], limit: { none: 'n' },
        sweep: { input: 'a_new_input_m', span: [0.5, 1.5], y: 'a_new_result_kn' },
      }),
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
    expect(answer({ tool: 'a_new_tool', inputs: {}, result: { a_new_result_kn: 12.5 } }, plots.a_new_tool)).toBe('The a new result is 12.5 kN.');
  });

  // #487 review round 2, point 1: the files on main gave `still` and `primary`, which the report no longer reads.
  const withPlot = (plot, extra = {}) => {
    const files = later();
    const base = files.a_new_tool.plot;
    files.a_new_tool = { ...files.a_new_tool, plot: helpers => plot(base(helpers)), ...extra };
    return files;
  };
  test.each([
    ['still in place of checks', ({ checks, ...p }) => ({ ...p, still: 's' }), /give the outstanding checks as checks: \[\.\.\.\], not still/],
    ['no checks', ({ checks, ...p }) => p, /checks must list at least one outstanding check/],
    ['empty checks', p => ({ ...p, checks: [] }), /checks must list at least one/],
    ['a blank check', p => ({ ...p, checks: [' '] }), /checks must list at least one/],
    ['a check that is not text', p => ({ ...p, checks: [1] }), /checks must list at least one/],
    ['checks as one string', p => ({ ...p, checks: 'the input' }), /checks must list at least one/],
    ['no sentence and no sweep.y', p => ({ ...p, sweep: { none: 'n' } }), /give answer\(\) or a sweep\.y/],
  ])('a plot entry with %s is refused', (_, change, message) => {
    expect(() => load(withPlot(change))).toThrow(message);
  });

  test('primary is refused, and answer() stands in for a missing sweep', () => {
    expect(() => load(withPlot(p => p, { primary: 'a_new_result_kn' }))).toThrow(/primary is not read/);
    const { answer, plots } = load(withPlot(p => ({ ...p, sweep: { none: 'n' } }), { answer: (i, r, n) => `R ${n(r.a_new_result_kn)}.` }));
    expect(answer({ tool: 'a_new_tool', inputs: {}, result: { a_new_result_kn: 2 } }, plots.a_new_tool)).toBe('R 2.');
  });

  test('every report-tools file on disk gives checks and a result sentence', () => {
    jest.resetModules();
    const plots = require('../../scripts/mcp/report-plots');
    const { reportToolFiles } = require('../../scripts/mcp/report-tool-files');
    const { reviewPlan } = require('../../scripts/mcp/report-figures');
    const files = Object.entries(reportToolFiles()).filter(([, f]) => f.plot);
    expect(files.length).toBeGreaterThanOrEqual(6);
    for (const [tool] of files) {
      const plan = reviewPlan({ warnings: [], inputs: {}, method: {} }, plots[tool]);
      expect(plan.actions.length).toBe(plots[tool].checks.length);
      expect(plan.still).toMatch(/^[A-Z].*\. See Way forward \(Appendix A\)\.$/);
    }
  });

  test('a label that gives a shared field another meaning is refused', () => {
    expect(() => load(later({ utilisation: ['Usage', 'U', '%'] }))).toThrow(/report-tools\/a_new_tool\.js: label utilisation differs/);
  });

  test('a second plot entry for a tool in the shared table is refused', () => {
    expect(() => load({ cash_flow_value: later().a_new_tool })).toThrow(/cash_flow_value already has a plot entry/);
  });
});
