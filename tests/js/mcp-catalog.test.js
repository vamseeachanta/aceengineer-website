/**
 * The tool lists are generated from the tool modules (mcp-server/catalog.js).
 * A new tool edits only its own files, so no shared file may restate the tool
 * count or list the tools by hand.
 */
const fs = require('fs');
const path = require('path');
const { TOOLS, INSTRUCTIONS } = require('../../mcp-server/server');
const catalog = require('../../mcp-server/catalog');

const ROOT = path.join(__dirname, '..', '..');
const read = file => fs.readFileSync(path.join(ROOT, file), 'utf8');
const { statedToolCount } = require('./fixtures/tool-count-text');

// Hand-kept files that used to repeat the count or the list.
const SHARED = [
  'docs/mcp/INSTALL.md', 'docs/mcp/EXPOSURE.md', 'docs/mcp/EXAMPLES.md', 'mcp-server/README.md',
  'plugins/aceengineer/README.md', 'plugins/aceengineer/.claude-plugin/plugin.json', '.claude-plugin/marketplace.json',
  'server.json', 'content/mcp/index.html', 'mcp-server/server.js', 'README.md',
];

test('every tool module supplies the catalog text', () => {
  expect(catalog.catalogProblems(TOOLS)).toEqual([]);
});

test('the registry loads every tool module in tools/ once', () => {
  const files = fs.readdirSync(path.join(ROOT, 'mcp-server', 'tools')).filter(f => f.endsWith('.js') && f !== 'common.js');
  expect(TOOLS).toHaveLength(files.length);
  expect(new Set(TOOLS.map(t => t.name)).size).toBe(TOOLS.length);
  for (const tool of TOOLS) expect(tool.source).toBe(`mcp-server/tools/${path.basename(tool.source)}`);
});

test('instructions point to tools/list and keep the shared reporting rules', () => {
  expect(INSTRUCTIONS).toContain('tools/list');
  expect(INSTRUCTIONS).toContain('warnings, assumptions, method references and edition basis');
  expect(INSTRUCTIONS).toContain('oil, gas and water totals together with the source file and retrieval date');
  expect(INSTRUCTIONS).toContain('Never fill in the review block');
});

test('list helpers', () => {
  expect(catalog.joinList(['a'])).toBe('a');
  expect(catalog.joinList(['a', 'b'])).toBe('a and b');
  expect(catalog.joinList(['a', 'b', 'c'], 'or')).toBe('a, b or c');
});

test('a tool without ranks follows the ranked tools by name', () => {
  const tool = (name, rank) => ({ name, compute() {}, catalog: rank ? { order: rank } : {} });
  const dir = fs.mkdtempSync(path.join(require('os').tmpdir(), 'mcp-tools-'));
  try {
    for (const [file, t] of [['b.js', tool('b_tool')], ['z.js', tool('z_tool', 1)], ['a.js', tool('a_tool')], ['c.js', tool('c_tool', 2)]]) {
      fs.writeFileSync(path.join(dir, file), `module.exports = { name: '${t.name}', compute() {}, catalog: ${JSON.stringify(t.catalog)} };`);
    }
    fs.writeFileSync(path.join(dir, 'common.js'), 'module.exports = { SITE: 1 };');
    expect(catalog.loadTools(dir).map(t => t.name)).toEqual(['z_tool', 'c_tool', 'a_tool', 'b_tool']);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test.each(SHARED)('%s does not restate the tool count', file => {
  expect([file, statedToolCount(read(file))]).toEqual([file, null]);
});

test('the built /mcp/ page states no tool count outside the rows each tool writes', () => {
  // A row is one tool's own text ("Four live pipe tools in one call: ..." counts its own checks).
  const locals = catalog.pageLocals(TOOLS);
  const built = read('dist/mcp/index.html');
  expect(built).toContain(locals.toolRows);
  expect(statedToolCount(built.replace(locals.toolRows, '').replace(locals.exampleRows, ''))).toBeNull();
});

test.each([
  ['80 tools', '80 tools'],
  ['fifty-six tools', 'fifty-six tools'],
  ['Eighty read-only MCP tools for x', 'Eighty read-only MCP tools'],
  ['one hundred tools', 'one hundred tools'],
  ['1,000 tools', '1,000 tools'],
  ['100+ tools', '100+ tools'],
  ['fifty-six\ntools', 'fifty-six tools'],
  ['fifty-six&nbsp;tools', 'fifty-six tools'],
  ['fifty-six\u00a0tools', 'fifty-six tools'],
  ['fifty-six calculation tools', 'fifty-six calculation tools'],
  ['All <strong>80</strong> tools', '80 tools'],
  ['<meta name="description" content="Ninety-nine read-only MCP tools">', 'Ninety-nine read-only MCP tools'],
  ['forty calculators', 'forty calculators'],
])('a stated count is found: %j', (text, found) => {
  expect(statedToolCount(text)).toBe(found);
});

test.each([
  '', 'one of the tools', 'twenty tool', '<code>tools/list</code> gives the current list',
  'All tools are read-only', 'two of these tools', 'the {{{ mcp.labels }}} tools', 'tools/list returns 80', 'skip section 2 to avoid duplicate tools',
])('no count is found in %j', text => {
  expect(statedToolCount(text)).toBeNull();
});

test('pageLocals works at any tool count, so a new tool never fails the build', () => {
  const stubs = n => Array.from({ length: n }, (_, i) => ({ name: `stub_${i}`, compute() {} }));
  for (const n of [0, 1, 99, 100, 101, 999, 1000]) expect(() => catalog.pageLocals(stubs(n))).not.toThrow();
  expect(Object.keys(catalog.pageLocals(stubs(100))).sort()).toEqual(['exampleRows', 'intro', 'labels', 'toolRows']);
});

test.each([
  ['undefined', undefined], ['null', null], ['true', true], ['NaN', NaN], ['100', 100], ['text', 'tools'],
  ['an object', { length: 100 }], ['a null entry', [null]], ['a boolean entry', [false]], ['a NaN entry', [NaN]],
  ['a number entry', [7]], ['a text entry', ['sling_tension']], ['an array entry', [[]]],
  ['a function entry', [function sling_tension() {}]], ['a Date entry', [new Date(0)]],
  ['an entry with no name', [{}]], ['a null name', [{ name: null }]], ['a boolean name', [{ name: true }]],
  ['a NaN name', [{ name: NaN }]], ['a number name', [{ name: 3 }]], ['a Date name', [{ name: new Date(0) }]],
  ['a malformed name', [{ name: 'Sling Tension' }]], ['an empty name', [{ name: '' }]], ['a name with markup', [{ name: '<b>x</b>' }]],
])('pageLocals refuses %s', (_, tools) => {
  expect(() => catalog.pageLocals(tools)).toThrow(/^pageLocals: Input refused\./);
});

test('every live tool name passes the pageLocals check', () => {
  expect(TOOLS.map(t => t.name).filter(name => !/^[a-z][a-z0-9_]*$/.test(name))).toEqual([]);
});

test('the /mcp/ page source lists no tool by hand; the build fills the lists', () => {
  const source = read('content/mcp/index.html');
  for (const tool of TOOLS) expect(source).not.toContain(`<code>${tool.name}</code>`);
  for (const key of ['labels', 'intro', 'toolRows', 'exampleRows']) expect(source).toContain(`mcp.${key} }}}`);
  expect(source).not.toMatch(/mcp\.[Cc]ount\b/);
  const built = read('dist/mcp/index.html');
  expect(built).not.toContain('{{');
  const locals = catalog.pageLocals(TOOLS);
  expect(built).toContain(locals.toolRows);
  expect(built).toContain(locals.exampleRows);
  expect(built).toContain(`<meta name="description" content="Read-only MCP tools for ${locals.labels}.">`);
});

test('the shared docs name no individual tool list', () => {
  for (const file of ['docs/mcp/INSTALL.md', 'docs/mcp/EXPOSURE.md', 'plugins/aceengineer/README.md', 'README.md']) {
    const named = TOOLS.filter(t => read(file).includes(`\`${t.name}\``));
    expect([file, named.length <= 3]).toEqual([file, true]);
  }
});
