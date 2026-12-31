#!/usr/bin/env node
// Smoke test for an AceEngineer MCP endpoint. No dependencies beyond Node 18+.
//
//   node scripts/mcp-smoke.mjs [URL]        (default https://www.aceengineer.com/api/mcp)
//   npm run mcp:smoke -- [URL]
//
// Checks, in order:
//   1. initialize (legacy handshake, 2025-11-25)
//   2. server/discover (2026-07-28, version in params._meta)
//   3. tools/list: the tool names equal the tools in the golden fixture
//   4. tools/call once per tool, using the first result case for that tool in
//      tests/js/fixtures/mcp-golden/<tool>.json, compared with the rules of
//      scripts/mcp-live-check.js (numbers within 1e-9 relative)
// Prints one PASS/FAIL line per check and per tool. Exits 1 on any failure,
// 2 if the endpoint cannot be reached at all.
//
// Behind an HTTPS proxy, run with NODE_USE_ENV_PROXY=1 (Node 22.21 or later).
//
// With MCP_API_KEY set, every request sends "Authorization: Bearer <key>" and
// the initialize line reports the tier the server gives that key.

import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { checkCase, DEFAULT_ENDPOINT } = require('./mcp-live-check.js');

const here = path.dirname(fileURLToPath(import.meta.url));
const GOLDEN = path.join(here, '..', 'tests', 'js', 'fixtures', 'mcp-golden.js');
const LEGACY_VERSION = '2025-11-25';
const MODERN_VERSION = '2026-07-28';
const TIMEOUT_MS = 20000;

const endpoint = process.argv[2] || DEFAULT_ENDPOINT;
const apiKey = (process.env.MCP_API_KEY || '').trim();
const auth = apiKey ? { authorization: `Bearer ${apiKey}` } : {};
const golden = require(GOLDEN);

let nextId = 0;
async function rpc(method, params, headers = {}) {
  nextId += 1;
  const started = Date.now();
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      // Marks this as a test run in the usage log, apart from real use.
      'x-ace-client': 'ci',
      ...auth,
      ...headers,
    },
    body: JSON.stringify({ jsonrpc: '2.0', id: nextId, method, ...(params ? { params } : {}) }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const text = await response.text();
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    throw new Error(`HTTP ${response.status}, reply is not JSON`);
  }
  if (body.error) throw new Error(`HTTP ${response.status}, JSON-RPC error ${body.error.code}: ${body.error.message}`);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return { result: body.result, ms: Date.now() - started };
}

const legacy = { 'mcp-protocol-version': LEGACY_VERSION };
const modernMeta = {
  'io.modelcontextprotocol/protocolVersion': MODERN_VERSION,
  'io.modelcontextprotocol/clientCapabilities': {},
};

let failures = 0;
function report(pass, label, detail) {
  if (!pass) failures += 1;
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${label.padEnd(34)} ${detail}`);
}

async function step(label, fn) {
  try {
    const detail = await fn();
    report(true, label, detail);
    return true;
  } catch (error) {
    const cause = error.cause && (error.cause.code || error.cause.message);
    report(false, label, cause ? `${error.message} (${cause})` : error.message);
    return false;
  }
}

async function main() {
  console.log(`MCP smoke test: ${endpoint}`);
  console.log(`Run at ${new Date().toISOString()}`);

  const reachable = await step('initialize', async () => {
    const { result, ms } = await rpc('initialize', {
      protocolVersion: LEGACY_VERSION,
      capabilities: {},
      clientInfo: { name: 'aceengineer-mcp-smoke', version: '1.0.0' },
    });
    if (!result || !result.serverInfo || !result.capabilities || !result.capabilities.tools) {
      throw new Error('reply lacks serverInfo or tools capability');
    }
    const tier = result._meta && result._meta['com.aceengineer/tier'];
    if (apiKey && !tier) throw new Error('MCP_API_KEY is set but the reply names no tier');
    return `protocol ${result.protocolVersion}, server ${result.serverInfo.name} ${result.serverInfo.version}, `
      + `tier ${tier || 'free'}, ${ms} ms`;
  });
  if (!reachable) {
    console.log('Endpoint not reachable or not an MCP server. Stopping.');
    return 2;
  }

  await step('server/discover', async () => {
    const { result, ms } = await rpc('server/discover', { _meta: modernMeta }, {
      'mcp-protocol-version': MODERN_VERSION,
      'mcp-method': 'server/discover',
    });
    if (!Array.isArray(result.supportedVersions) || !result.supportedVersions.includes(MODERN_VERSION)) {
      throw new Error(`supportedVersions does not include ${MODERN_VERSION}`);
    }
    return `versions ${result.supportedVersions.join(', ')}, ${ms} ms`;
  });

  const expected = [...new Set(golden.cases.map(c => c.tool))].sort();
  let listed = [];
  await step('tools/list', async () => {
    const { result, ms } = await rpc('tools/list', {}, legacy);
    listed = result.tools.map(t => t.name).sort();
    const missing = expected.filter(n => !listed.includes(n));
    const extra = listed.filter(n => !expected.includes(n));
    if (missing.length || extra.length) {
      throw new Error(`${listed.length} tools; missing [${missing.join(', ')}], not in fixture [${extra.join(', ')}]`);
    }
    const readOnly = result.tools.filter(t => t.annotations && t.annotations.readOnlyHint === true).length;
    if (readOnly !== listed.length) throw new Error(`${readOnly} of ${listed.length} tools declare readOnlyHint`);
    return `${listed.length} tools, all read-only, ${ms} ms`;
  });

  for (const tool of expected) {
    const c = golden.cases.find(k => k.tool === tool && k.outcome);
    await step(tool, async () => {
      if (!c) throw new Error('no result case in the golden fixture');
      const { result, ms } = await rpc('tools/call', { name: tool, arguments: c.arguments }, legacy);
      const diffs = checkCase(result, c);
      if (diffs.length) throw new Error(`${c.label}: ${diffs.slice(0, 3).join('; ')}${diffs.length > 3 ? ` (+${diffs.length - 3} more)` : ''}`);
      return `${c.label}, ${ms} ms`;
    });
  }

  const total = 3 + expected.length;
  console.log(`${total - failures} of ${total} checks passed (${expected.length} tools).`);
  return failures === 0 ? 0 : 1;
}

main().then(code => { process.exitCode = code; }, error => {
  console.error(error.message);
  process.exitCode = 2;
});
