'use strict';

// Runs every case in mcp-parity/<tool>.json through the Node MCP server (tools/call via the
// same handler the Vercel function uses) and compares the result with the values the
// digitalmodel Python engine produced. No dependencies beyond Node's standard library.

const path = require('node:path');
const { createHandler } = require('../../mcp-server/server');

const { residualTolerances } = require('../../scripts/mcp-parity/tolerances');
const { loadToolDir } = require('./fixture');

const FIXTURE = path.join(__dirname, 'mcp-parity');

const pattern = p => p.replace(/\[\d+\]/g, '[]');

function lookup(obj, p) {
  let cur = obj;
  for (const part of p.match(/[^.[\]]+/g)) {
    if (cur === null || typeof cur !== 'object' || !(part in cur)) return { found: false };
    cur = cur[part];
  }
  return { found: true, value: cur };
}

// Returns null when within tolerance, otherwise the relative and absolute difference.
function difference(node, python, tol) {
  if (typeof python === 'number' && typeof node === 'number') {
    const abs = Math.abs(node - python);
    const scale = Math.max(Math.abs(node), Math.abs(python));
    const rel = scale === 0 ? 0 : abs / scale;
    return abs <= Math.max(tol.abs, tol.rel * scale) ? null : { rel, abs };
  }
  return node === python ? null : { rel: Infinity, abs: Infinity };
}

function callTool(handle, name, args) {
  const reply = handle({
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', 'mcp-protocol-version': '2025-11-25' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }),
  });
  const body = reply.body ? JSON.parse(reply.body) : null;
  if (!body || body.error) throw new Error(`${name}: JSON-RPC error ${JSON.stringify(body && body.error)}`);
  return body.result;
}

// python holds the reference value, including the analytical target when the
// adapter omits a closure error. diff is null when within tolerance.
function runParity(fixture = loadToolDir(FIXTURE)) {
  // The cases are one in-process run, not callers: the per-minute limit of anonymous calls (300) does not apply.
  const handle = createHandler({ env: {}, callsPerMinute: 1000000 });
  const rows = [];
  const refused = [];
  for (const [tool, entry] of Object.entries(fixture.tools)) {
    const known = fixture.known_drift[tool] || null;
    for (const c of entry.cases) {
      const result = callTool(handle, tool, c.arguments);
      if (result.isError) {
        refused.push({ tool, label: c.label, text: result.content.map(x => x.text).join(' ') });
        continue;
      }
      const node = result.structuredContent.result;
      const residuals = residualTolerances(tool, c.arguments);
      const expected = { ...c.expected };
      for (const [field, tol] of Object.entries(residuals)) {
        if ('target' in tol && !(field in expected)) expected[field] = tol.target;
      }
      for (const [p, python] of Object.entries(expected)) {
        const tol = residuals[p] ?? entry.outputs[pattern(p)];
        const hit = lookup(node, p);
        const diff = hit.found ? difference(hit.value, python, tol) : { rel: Infinity, abs: Infinity, missing: true };
        const knownDrift = known && (!known.label || known.label === c.label)
          && known.outputs.includes(pattern(p)) ? known.issue : null;
        rows.push({ tool, label: c.label, path: p, node: hit.found ? hit.value : undefined, python,
          tol, residual: Object.hasOwn(residuals, p), diff, knownDrift });
      }
    }
  }
  return { rows, refused };
}

module.exports = { FIXTURE, runParity, difference, lookup, pattern };
