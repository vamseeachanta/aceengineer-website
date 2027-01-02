'use strict';

// Use the HTTP handler so the count includes the JSON-RPC wrapper and protocol metadata.
const path = require('node:path');

function discover(createHandler, modern) {
  const handle = createHandler({ env: {} });
  const params = modern ? { _meta: {
    'io.modelcontextprotocol/protocolVersion': '2026-07-28',
    'io.modelcontextprotocol/clientCapabilities': {},
  } } : {};
  const post = method => handle({
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  }).body;
  const list = post('tools/list');
  const { instructions } = JSON.parse(post(modern ? 'server/discover' : 'initialize')).result;
  const sizes = { list: list.length, instructions: instructions.length, total: list.length + instructions.length };
  return { tools: JSON.parse(list).result.tools, instructions, sizes };
}

// Keep every schema keyword except presentation text. Extract the unit and any stated
// default from the label. Required fields, item bounds and nested objects stay distinct.
function fields(schema, { includeLabels = false } = {}) {
  const rows = {};
  // Index anchors on both shared rules and whole fields in this input schema.
  const anchors = new Map();
  function index(node, key) {
    const { properties, items, $defs, $anchor } = node;
    if ($anchor) {
      const ref = '#' + $anchor;
      if (!/^[a-z][a-z0-9]*$/.test($anchor) || anchors.has(ref)) {
        throw new Error(`Invalid or duplicate anchor at ${key}`);
      }
      anchors.set(ref, node);
    }
    for (const [name, field] of Object.entries($defs || {})) index(field, key + '.$defs.' + name);
    for (const [name, field] of Object.entries(properties || {})) index(field, key + '.' + name);
    if (items) index(items, key + '[]');
  }
  index(schema, '$');

  function resolve(node, key) {
    const { $ref, $anchor, $defs, ...local } = node;
    if (!$ref) return local;
    // Older snapshots use JSON Pointers to definitions at the schema root.
    const match = /^#\/\$defs\/(\w+)$/.exec($ref);
    const target = match ? schema.$defs?.[match[1]] : anchors.get($ref);
    if (!target) throw new Error(`Unknown reference ${$ref} at ${key}`);
    const shared = resolve(target, key);
    if (Object.keys(local).some(k => Object.hasOwn(shared, k))) {
      throw new Error(`Overlapping reference keywords at ${key}`);
    }
    return { ...shared, ...local };
  }

  function walk(node, key) {
    const { properties, items, title, description, ...rules } = resolve(node, key);
    const label = title ?? description ?? '';
    if (includeLabels) rules.label = label;
    const unit = label.match(/\[([^\]]+)\]/);
    if (unit) rules.unit = unit[1];
    const value = label.match(/\bdefault (\d+(?:\.\d+)?(?:e-?\d+)?|B|friction_angle_deg|seismic)\b/i)?.[1];
    if (value) rules.statedDefault = Number.isFinite(Number(value)) ? Number(value) : value;
    if (label.includes('Omit for zero credit')) rules.statedDefault = 0;
    if (label.includes('from 1 (default)')) rules.statedDefault = 1;
    rows[key] = rules;
    for (const [name, field] of Object.entries(properties || {})) walk(field, `${key}.${name}`);
    if (items) walk(items, `${key}[]`);
  }
  walk(schema, '$');
  return rows;
}

// Compare the actual HTTP replies with an exported base revision. A shorter
// label may change the wording, but never a unit, default or validation rule.
function compare(base, current) {
  const assert = require('node:assert/strict');
  const changes = new Map();
  for (const modern of [false, true]) {
    const before = discover(base, modern);
    const after = discover(current, modern);
    assert.equal(after.instructions, before.instructions);
    assert.deepEqual(after.tools.map(t => t.name), before.tools.map(t => t.name));
    let count = 0;
    for (const [i, { inputSchema, ...tool }] of after.tools.entries()) {
      const { inputSchema: oldSchema, ...oldTool } = before.tools[i];
      assert.deepEqual(tool, oldTool);
      assert.deepEqual(fields(inputSchema), fields(oldSchema), tool.name);
      const old = fields(oldSchema, { includeLabels: true });
      const rows = fields(inputSchema, { includeLabels: true });
      for (const [key, { label }] of Object.entries(rows)) {
        count++;
        if (old[key].label === label) continue;
        const field = tool.name + key.slice(1);
        assert.ok(label, `Missing label for ${field}`);
        changes.set(field, [old[key].label, label]);
      }
    }
    console.log(`${modern ? 'server/discover' : 'initialize'}: ${after.tools.length} tools, ${count} matching schema nodes. `
      + `${before.sizes.total} -> ${after.sizes.total} characters.`);
  }
  console.log('\n| Field | Before | After |\n| --- | --- | --- |');
  for (const [field, oldAndNew] of changes) {
    console.log('| ' + [field, ...oldAndNew].map(s => s.replaceAll('|', '\\|')).join(' | ') + ' |');
  }
}

// One baseline file per tool, tests/js/fixtures/mcp-discovery/<tool>.json: the method references and
// warnings the description must keep (`guidance`) and one line per schema field (`fields`).
function format(guidance, rows) {
  const lines = Object.entries(rows).map(([key, rules]) => `    ${JSON.stringify(key)}: ${JSON.stringify(rules)}`);
  return `{\n  "guidance": ${JSON.stringify(guidance)},\n  "fields": {\n${lines.join(',\n')}\n  }\n}\n`;
}

if (require.main === module) {
  const args = process.argv.slice(2);
  const source = args[0] && !args[0].startsWith('--') ? args[0] : '.';
  const { createHandler } = require(path.resolve(source, 'mcp-server/server'));
  const only = args.find(a => a.startsWith('--fields'));
  if (args.includes('--compare')) {
    if (source === '.') throw new Error('Pass the base revision directory before --compare');
    compare(createHandler, require('../../mcp-server/server').createHandler);
  } else if (only) {
    const legacy = discover(createHandler, false);
    // --fields prints every tool's field lines; --fields=<tool> prints the file for one tool with empty guidance.
    const name = only.split('=')[1];
    const tools = legacy.tools.filter(tool => !name || tool.name === name);
    if (!tools.length) throw new Error(`No tool ${name}`);
    for (const tool of tools) process.stdout.write(name ? format([], fields(tool.inputSchema)) : `${tool.name}\n${format([], fields(tool.inputSchema))}`);
  } else {
    const { listLimit, formatCount, toolProblems, totalProblem, PER_TOOL_LIMIT, TEXT_ALLOWANCE, CEILING, EXCEPTIONS } = require('./list-limit');
    const legacy = discover(createHandler, false);
    const names = legacy.tools.map(tool => tool.name);
    const modern = discover(createHandler, true);
    console.table({ legacy: legacy.sizes, modern: modern.sizes });
    // Remove only top-level tool titles. Field titles carry units.
    const withoutTitles = legacy.tools.map(({ title, ...tool }) => tool);
    const titles = JSON.stringify(legacy.tools).length - JSON.stringify(withoutTitles).length;
    const bytes = Buffer.byteLength(JSON.stringify(legacy.tools)) - Buffer.byteLength(JSON.stringify(withoutTitles));
    console.log(`Tool titles add ${formatCount(titles)} characters (${formatCount(bytes)} UTF-8 bytes) to each reply.`);
    console.log(`${names.length} tools, each within the larger of ${formatCount(PER_TOOL_LIMIT)} and its skeleton + `
      + `${formatCount(TEXT_ALLOWANCE)} (at most ${formatCount(CEILING)}), ${Object.keys(EXCEPTIONS).length} excepted: `
      + `limit ${formatCount(listLimit(legacy.tools))} characters.`);
    const problems = [...toolProblems(legacy.tools),
      ...[legacy, modern].map((d, i) => totalProblem(d.tools, d.sizes.total, i ? 'server/discover' : 'initialize')).filter(Boolean)];
    if (problems.length) {
      console.error(problems.join('\n'));
      process.exitCode = 1;
    }
  }
}

module.exports = { discover, fields, format };
