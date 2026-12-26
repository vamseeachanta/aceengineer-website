#!/usr/bin/env node
'use strict';

// Samples arguments for each tool across its input schema and runs them through the Node
// MCP server. Prints one JSON row per call for sweep.py, which runs the same arguments
// through digitalmodel. The sequence is fixed by the seed.
//   node scripts/mcp-parity/sweep.js [--calls 300] [--seed 1] [--tool name]

const { createHandler, TOOLS } = require('../../mcp-server/server');
const { WITHHELD_WARNING } = require('../../mcp-server/unit-check');
const { residualTolerances } = require('./tolerances');
const { loadToolDir } = require('../../tests/parity/fixture');

const fixture = loadToolDir(require('node:path').join(__dirname, '..', '..', 'tests', 'parity', 'mcp-parity'));

function generator(seed) { // mulberry32
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Half the numbers stay near the parity case. The rest are the limits of the range,
// log-spaced values and evenly spaced values.
function number(schema, base, rnd) {
  const lo = schema.exclusiveMinimum ?? schema.minimum;
  const hi = schema.exclusiveMaximum ?? schema.maximum;
  if (lo === undefined || hi === undefined) return base;
  const pick = rnd();
  let v;
  if (pick < 0.5 && typeof base === 'number' && base !== 0) v = base * Math.exp((rnd() - 0.5) * 2.5);
  else if (pick < 0.6) v = lo;
  else if (pick < 0.7) v = hi;
  else if (pick < 0.85 && lo >= 0) {
    const floor = Math.max(lo, hi * 1e-6);
    v = floor * (hi / floor) ** rnd();
  } else v = lo + rnd() * (hi - lo);
  const margin = (hi - lo) * 1e-6;
  v = Math.min(hi - (schema.exclusiveMaximum === undefined ? 0 : margin),
    Math.max(lo + (schema.exclusiveMinimum === undefined ? 0 : margin), Number(v.toPrecision(7))));
  return schema.type === 'integer' ? Math.round(v) : v;
}

// A property may allow several types. Keep the one the parity case uses.
function member(schema, base) {
  if (!Array.isArray(schema.type)) return schema;
  const used = Array.isArray(base) ? 'array' : typeof base;
  return { ...schema, type: schema.type.includes(used) ? used : schema.type[0] };
}

function value(declared, base, rnd) {
  const schema = member(declared, base);
  if (schema.enum) return schema.enum[Math.floor(rnd() * schema.enum.length)];
  if (schema.type === 'number' || schema.type === 'integer') return number(schema, base, rnd);
  if (schema.type === 'boolean') return rnd() < 0.5;
  if (schema.type === 'object' && base) return mutate(schema, base, 0.4, rnd);
  // Arrays keep their length, so paired arrays stay paired.
  if (schema.type === 'array' && Array.isArray(base)) return base.map(x => (rnd() < 0.3 ? value(schema.items, x, rnd) : x));
  return base;
}

function mutate(schema, base, share, rnd) {
  const out = { ...base };
  for (const [key, property] of Object.entries(schema.properties || {})) {
    if (rnd() >= share) continue;
    if (!(key in base) && rnd() < 0.6) continue;
    const v = value(property, base[key], rnd);
    if (v !== undefined) out[key] = v;
  }
  return out;
}

function sweep({ calls = 300, seed = 1, tool } = {}) {
  const handle = createHandler({ env: {}, callsPerMinute: Number.MAX_SAFE_INTEGER });
  const rows = [];
  for (const { name, inputSchema, verdicts = [], compute } of TOOLS) {
    if (!(name in fixture.tools) || (tool && tool !== name)) continue;
    const rnd = generator(seed);
    const { cases } = fixture.tools[name];
    for (let i = 0; i < calls; i += 1) {
      const args = mutate(inputSchema, cases[i % cases.length].arguments, [0.25, 0.5, 1][i % 3], rnd);
      const reply = handle({
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          accept: 'application/json, text/event-stream',
          'mcp-protocol-version': '2025-11-25',
        },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }),
      });
      const body = JSON.parse(reply.body);
      if (body.error) throw new Error(`${name}: JSON-RPC error ${JSON.stringify(body.error)}`);
      const { isError, content, structuredContent } = body.result;
      const message = isError ? content.map(x => x.text).join(' ') : null;
      // Any other error text means that the calculation itself failed.
      const refused = isError && message.startsWith('Input refused.');
      // A passing verdict withheld for a doubtful unit: the engine must still say it passes. A verdict that is null
      // before the unit check (no limit given, or not resolved) was not withheld and is compared as it is.
      const withheld = !isError && structuredContent.warnings.includes(WITHHELD_WARNING)
        ? Object.fromEntries(verdicts.filter(v => [null, 'CHECK_UNITS'].includes(structuredContent.result[v.field])
          && compute(args).result[v.field] === v.pass).map(v => [v.field, v.pass])) : {};
      rows.push({
        tool: name,
        arguments: args,
        residuals: residualTolerances(name, args),
        refusal: refused ? message : null,
        failure: isError && !refused ? message : null,
        result: isError ? null : structuredContent.result,
        withheld,
      });
    }
  }
  return rows;
}

module.exports = { sweep };

if (require.main === module) {
  const option = name => {
    const i = process.argv.indexOf(`--${name}`);
    return i < 0 ? undefined : process.argv[i + 1];
  };
  const rows = sweep({
    calls: Number(option('calls') ?? 300), seed: Number(option('seed') ?? 1), tool: option('tool'),
  });
  process.stdout.write(rows.map(r => JSON.stringify(r)).join('\n') + '\n');
}
