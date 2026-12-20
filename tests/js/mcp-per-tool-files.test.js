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
