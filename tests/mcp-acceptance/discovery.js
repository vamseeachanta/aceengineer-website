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
  function walk(node, key) {
    if (node.$ref) {
      const match = /^#\/\$defs\/(\w+)$/.exec(node.$ref);
      if (!match || Object.keys(node).length !== 1) throw new Error(`Unexpected reference at ${key}`);
      return walk(schema.$defs[match[1]], key);
    }
    const { properties, items, $defs, title, description, ...rules } = node;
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

if (require.main === module) {
  const { createHandler } = require(path.resolve(process.argv[2] || '.', 'mcp-server/server'));
  const legacy = discover(createHandler, false);
  if (process.argv.includes('--fields')) {
    const tools = legacy.tools.map(tool => {
      const rows = Object.entries(fields(tool.inputSchema)).map(([key, rules]) =>
        `    "${key}": ${JSON.stringify(rules)}`);
      return `  "${tool.name}": {\n${rows.join(',\n')}\n  }`;
    });
    console.log(`{\n${tools.join(',\n')}\n}`);
  } else {
    console.table({ legacy: legacy.sizes, modern: discover(createHandler, true).sizes });
  }
}

module.exports = { discover, fields };
