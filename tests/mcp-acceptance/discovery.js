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
  return { tools: JSON.parse(list).result.tools, sizes };
}

// Keep every schema keyword except presentation text. Extract the unit and any stated
// default from the label. Required fields, item bounds and nested objects stay distinct.
function fields(schema, { includeLabels = false } = {}) {
  const rows = {};
  // Discovery puts an anchor on the first occurrence and references it later.
  // Older snapshots use JSON Pointers to definitions at the schema root.
  const anchors = new Map();
  function walk(node, key) {
    if (node.$ref) {
      const match = /^#\/\$defs\/(\w+)$/.exec(node.$ref);
      const target = match ? schema.$defs[match[1]] : anchors.get(node.$ref);
      if (!target || Object.keys(node).length !== 1) throw new Error(`Unexpected reference at ${key}`);
      return walk(target, key);
    }
    const { properties, items, $defs, $anchor, title, description, ...rules } = node;
    if ($anchor) {
      const ref = '#' + $anchor;
      if (!/^[a-z][a-z0-9]*$/.test($anchor) || (anchors.has(ref) && anchors.get(ref) !== node)) {
        throw new Error(`Invalid or duplicate anchor at ${key}`);
      }
      anchors.set(ref, node);
    }
    const label = title ?? description ?? '';
    if (includeLabels) rules.label = label;
    const unit = label.match(/\[([^\]]+)\]/);
    if (unit) rules.unit = unit[1];
    const value = label.match(/\bdefault (\d+(?:\.\d+)?(?:e-?\d+)?|B|friction_angle_deg)\b/i)?.[1];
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
  const legacy = discover(createHandler, false);
  const only = args.find(a => a.startsWith('--fields'));
  if (only) {
    // --fields prints every tool's field lines; --fields=<tool> prints the file for one tool with empty guidance.
    const name = only.split('=')[1];
    const tools = legacy.tools.filter(tool => !name || tool.name === name);
    if (!tools.length) throw new Error(`No tool ${name}`);
    for (const tool of tools) process.stdout.write(name ? format([], fields(tool.inputSchema)) : `${tool.name}\n${format([], fields(tool.inputSchema))}`);
  } else {
    const { listLimit, addedTools, formatCount, BASE_COMMIT } = require('./list-limit');
    const names = legacy.tools.map(tool => tool.name);
    const limit = listLimit(names);
    const modern = discover(createHandler, true);
    console.table({ legacy: legacy.sizes, modern: modern.sizes });
    // Remove only top-level tool titles. Field titles carry units.
    const withoutTitles = legacy.tools.map(({ title, ...tool }) => tool);
    const titles = JSON.stringify(legacy.tools).length - JSON.stringify(withoutTitles).length;
    const bytes = Buffer.byteLength(JSON.stringify(legacy.tools)) - Buffer.byteLength(JSON.stringify(withoutTitles));
    console.log(`Tool titles add ${formatCount(titles)} characters (${formatCount(bytes)} UTF-8 bytes) to each reply.`);
    console.log(`${names.length} tools, ${addedTools(names).length} added after ${BASE_COMMIT}: limit ${formatCount(limit)} characters.`);
    const over = [legacy, modern].filter(d => d.sizes.total >= limit);
    if (over.length) {
      console.error(`Over the limit: ${over.map(d => formatCount(d.sizes.total)).join(', ')}`);
      process.exitCode = 1;
    }
  }
}

module.exports = { discover, fields, format };
