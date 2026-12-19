/**
 * The tool lists are generated from the tool modules (mcp-server/catalog.js).
 * A new tool edits only its own files, so no shared file may restate the tool
 * count or list the tools by hand.
 */
const fs = require('fs');
const path = require('path');
const { TOOLS, createHandler } = require('../../mcp-server/server');
const catalog = require('../../mcp-server/catalog');

const ROOT = path.join(__dirname, '..', '..');
const read = file => fs.readFileSync(path.join(ROOT, file), 'utf8');
const COUNT_WORDS = /\b(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty)(?:-[a-z]+)? (?:read-only )?(?:AceEngineer )?(?:MCP )?(?:tools|calculators)\b/i;
const COUNT_DIGITS = /\b\d+ (?:read-only )?(?:MCP )?tools\b/i;

// Hand-kept files that used to repeat the count or the list.
const SHARED = [
  'docs/mcp/INSTALL.md', 'docs/mcp/EXPOSURE.md', 'docs/mcp/EXAMPLES.md', 'mcp-server/README.md',
  'plugins/aceengineer/README.md', 'plugins/aceengineer/.claude-plugin/plugin.json', '.claude-plugin/marketplace.json',
  'server.json', 'content/mcp/index.html', 'mcp-server/server.js',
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

test('the server instructions name every tool phrase in rank order', () => {
  const handle = createHandler({ env: {} });
  const reply = JSON.parse(handle({
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize',
      params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } } }),
  }).body);
  const text = reply.result.instructions;
  const phrases = catalog.instructionPhrases(TOOLS);
  expect(phrases).toHaveLength(TOOLS.length);
  expect(text).toContain(`from AceEngineer: ${catalog.joinList(phrases)}. `);
});

test('list helpers', () => {
  expect(catalog.joinList(['a'])).toBe('a');
  expect(catalog.joinList(['a', 'b'])).toBe('a and b');
  expect(catalog.joinList(['a', 'b', 'c'], 'or')).toBe('a, b or c');
  expect([7, 19, 20, 21, 34].map(catalog.numberWord)).toEqual(['seven', 'nineteen', 'twenty', 'twenty-one', 'thirty-four']);
  expect(() => catalog.numberWord(100)).toThrow();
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
  const text = read(file);
  expect(text).not.toMatch(COUNT_WORDS);
  expect(text).not.toMatch(COUNT_DIGITS);
});

test('the /mcp/ page source lists no tool by hand; the build fills the lists', () => {
  const source = read('content/mcp/index.html');
  for (const tool of TOOLS) expect(source).not.toContain(`<code>${tool.name}</code>`);
  for (const key of ['Count', 'labels', 'intro', 'count', 'toolRows', 'exampleRows']) expect(source).toContain(`mcp.${key} }}}`);
  const built = read('dist/mcp/index.html');
  expect(built).not.toContain('{{');
  const locals = catalog.pageLocals(TOOLS);
  expect(built).toContain(locals.toolRows);
  expect(built).toContain(locals.exampleRows);
  expect(built).toContain(`<meta name="description" content="${locals.Count} read-only MCP tools for ${locals.labels}.">`);
});

test('the shared docs name no individual tool list', () => {
  for (const file of ['docs/mcp/INSTALL.md', 'docs/mcp/EXPOSURE.md', 'plugins/aceengineer/README.md']) {
    const named = TOOLS.filter(t => read(file).includes(`\`${t.name}\``));
    expect([file, named.length <= 3]).toEqual([file, true]);
  }
});
