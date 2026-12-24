#!/usr/bin/env node
'use strict';

// Checks mcp-server/README.md the way a new user meets it: the first screen, the
// install lines and every worked example. No dependencies beyond Node 18+.
//
//   node scripts/mcp-readme-check.js                  in-process handler, no network
//   node scripts/mcp-readme-check.js --local          node mcp-server/local.js over stdio
//   node scripts/mcp-readme-check.js --url <endpoint> a hosted endpoint, for example the live one
//
// Checks:
//   first-screen   the install command, the first worked example and "What it is not"
//                  all stand in the first FIRST_SCREEN_LINES lines
//   install-lines  each `claude|codex|gemini mcp add` line names the server address or
//                  local.js and appears word for word in docs/mcp/INSTALL.md or LOCAL.md
//   example <tool> each <!-- readme-example: <tool> --> marker is followed by a JSON
//                  block of arguments and a JSON block that is part of the reply; the
//                  reply must hold every key shown, numbers within 1e-9 relative
//   tools-table    every tool named in the README exists (a tool missing from the
//                  table is a warning only, so a new tool still adds its own files only)
// Prints one PASS, FAIL or WARN line per check, then one JSON summary line with the
// pass rate. Exits 0 when every check passes, 1 on a failure, 2 when the server
// cannot be reached.

const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const ROOT = path.join(__dirname, '..');
const README = path.join(ROOT, 'mcp-server', 'README.md');
const INSTALL_DOCS = ['docs/mcp/INSTALL.md', 'docs/mcp/LOCAL.md'].map(f => path.join(ROOT, f));
const FIRST_SCREEN_LINES = 60;
const REL_TOL = 1e-9;
const TIMEOUT_MS = 20000;

function parseReadme(text) {
  const lines = text.split(/\r?\n/);
  const examples = [];
  const marker = /<!-- readme-example: ([a-z0-9_]+) -->/g;
  let match;
  while ((match = marker.exec(text))) {
    const rest = text.slice(match.index);
    const blocks = [...rest.matchAll(/^```json\n([\s\S]*?)^```$/gm)].slice(0, 2).map(m => m[1]);
    const line = text.slice(0, match.index).split('\n').length;
    examples.push({ tool: match[1], line, blocks });
  }
  const installLines = [...new Set([...text.matchAll(/(?:^|`)((?:claude|codex|gemini) mcp add [^`\n]+)/gm)]
    .map(m => m[1].trim()))];
  const tableTools = [...text.matchAll(/`([a-z0-9]+(?:_[a-z0-9]+)+)`/g)].map(m => m[1]);
  return { lines, examples, installLines, tableTools };
}

// The README shows part of the reply: every key it shows must be in the reply with the
// same value. Arrays must match in length and item by item.
function compareShown(actual, shown, where, diffs) {
  if (typeof shown === 'number') {
    if (typeof actual !== 'number' || Math.abs(actual - shown) > REL_TOL * Math.abs(shown)) {
      diffs.push(`${where}: the reply has ${JSON.stringify(actual)}, the README shows ${shown}`);
    }
  } else if (Array.isArray(shown)) {
    if (!Array.isArray(actual) || actual.length !== shown.length) diffs.push(`${where}: array length differs`);
    else shown.forEach((item, i) => compareShown(actual[i], item, `${where}.${i}`, diffs));
  } else if (shown && typeof shown === 'object') {
    if (!actual || typeof actual !== 'object') diffs.push(`${where}: the reply has no object here`);
    else for (const key of Object.keys(shown)) compareShown(actual[key], shown[key], `${where}.${key}`, diffs);
  } else if (actual !== shown) {
    diffs.push(`${where}: the reply has ${JSON.stringify(actual)}, the README shows ${JSON.stringify(shown)}`);
  }
  return diffs;
}

// Checks that need no server. Returns [{ name, status: 'PASS'|'FAIL'|'WARN', detail }].
function staticChecks(parsed, { endpoint, toolNames, installText }) {
  const out = [];
  const firstScreen = parsed.lines.slice(0, FIRST_SCREEN_LINES).join('\n');
  const missing = [];
  if (!parsed.installLines.some(l => firstScreen.includes(l))) missing.push('the install command');
  if (!parsed.examples.length || parsed.examples[0].line > FIRST_SCREEN_LINES) missing.push('a worked example');
  if (!/What it is not/.test(firstScreen)) missing.push('"What it is not"');
  out.push({ name: 'first-screen', status: missing.length ? 'FAIL' : 'PASS', detail: missing.length ? `missing: ${missing.join(', ')}` : '' });

  const bad = parsed.installLines.filter(l => !(l.includes(endpoint) || l.includes('mcp-server/local.js')) || !installText.includes(l));
  out.push({
    name: 'install-lines',
    status: parsed.installLines.length && !bad.length ? 'PASS' : 'FAIL',
    detail: bad.length ? `not word for word in INSTALL.md or LOCAL.md, or wrong address: ${bad.join(' | ')}` : `${parsed.installLines.length} lines`,
  });

  const names = new Set(toolNames);
  const shown = new Set(parsed.tableTools.filter(t => names.has(t)));
  const unknown = [...new Set(parsed.examples.map(e => e.tool))].filter(t => !names.has(t));
  const absent = toolNames.filter(t => !shown.has(t));
  if (unknown.length) out.push({ name: 'tools-table', status: 'FAIL', detail: `examples name unknown tools: ${unknown.join(', ')}` });
  else out.push({ name: 'tools-table', status: absent.length ? 'WARN' : 'PASS', detail: absent.length ? `not in the README yet: ${absent.join(', ')}` : '' });
  return out;
}

function exampleCheck(example, reply) {
  const name = `example ${example.tool}`;
  if (example.blocks.length < 2) return { name, status: 'FAIL', detail: 'needs a JSON block of arguments and a JSON block of the reply' };
  let shown;
  try {
    shown = JSON.parse(example.blocks[1]);
  } catch (error) {
    return { name, status: 'FAIL', detail: `the reply block does not parse: ${error.message}` };
  }
  if (!reply || reply.isError) return { name, status: 'FAIL', detail: 'the tool refused the arguments or failed' };
  const diffs = compareShown(reply.structuredContent, shown, example.tool, []);
  return { name, status: diffs.length ? 'FAIL' : 'PASS', detail: diffs.slice(0, 5).join('; ') };
}

function argumentsOf(example) {
  try {
    return JSON.parse(example.blocks[0]);
  } catch {
    return undefined;
  }
}

// Callers: each returns a function (tool, args) => Promise<tools/call result>.
function inProcessCaller() {
  const { createHandler } = require('../mcp-server/server');
  const handle = createHandler({ env: {} });
  let id = 0;
  const rpc = (method, params) => {
    const reply = handle({ method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }) });
    return JSON.parse(reply.body);
  };
  rpc('initialize', { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'readme-check', version: '1' } });
  return { call: async (name, args) => rpc('tools/call', { name, arguments: args }).result, close() {} };
}

function urlCaller(endpoint) {
  let id = 0;
  const rpc = async (method, params) => {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', 'mcp-protocol-version': '2025-11-25' },
      body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    return JSON.parse(await response.text());
  };
  return {
    start: () => rpc('initialize', { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'readme-check', version: '1' } }),
    call: async (name, args) => (await rpc('tools/call', { name, arguments: args })).result,
    close() {},
  };
}

function localCaller() {
  const child = spawn(process.execPath, [path.join(ROOT, 'mcp-server', 'local.js')], { cwd: ROOT, stdio: ['pipe', 'pipe', 'ignore'] });
  const waiting = new Map();
  let buffer = '';
  let id = 0;
  child.stdout.on('data', data => {
    buffer += data;
    let end;
    while ((end = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, end);
      buffer = buffer.slice(end + 1);
      if (!line.trim()) continue;
      const message = JSON.parse(line);
      const resolve = waiting.get(message.id);
      if (resolve) {
        waiting.delete(message.id);
        resolve(message);
      }
    }
  });
  const rpc = (method, params) => new Promise((resolve, reject) => {
    const myId = ++id;
    const timer = setTimeout(() => reject(new Error('local server did not answer')), TIMEOUT_MS);
    waiting.set(myId, message => { clearTimeout(timer); resolve(message); });
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: myId, method, params })}\n`);
  });
  return {
    start: () => rpc('initialize', { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'readme-check', version: '1' } }),
    call: async (name, args) => (await rpc('tools/call', { name, arguments: args })).result,
    close() { child.stdin.end(); child.kill(); },
  };
}

async function runChecks({ caller, text = fs.readFileSync(README, 'utf8') } = {}) {
  const { TOOLS, ENDPOINT } = require('../mcp-server/server');
  const parsed = parseReadme(text);
  const installText = INSTALL_DOCS.map(f => fs.readFileSync(f, 'utf8')).join('\n');
  const results = staticChecks(parsed, { endpoint: ENDPOINT, toolNames: TOOLS.map(t => t.name), installText });
  for (const example of parsed.examples) {
    const args = argumentsOf(example);
    if (args === undefined) {
      results.push({ name: `example ${example.tool}`, status: 'FAIL', detail: 'the arguments block does not parse' });
      continue;
    }
    results.push(exampleCheck(example, await caller.call(example.tool, args)));
  }
  return results;
}

/** Problems found in-process, for the Jest test: the FAIL lines only. */
async function readmeProblems(text) {
  const results = await runChecks({ caller: inProcessCaller(), ...(text ? { text } : {}) });
  return results.filter(r => r.status === 'FAIL').map(r => `${r.name}: ${r.detail}`);
}

function summary(results, mode) {
  const counted = results.filter(r => r.status !== 'WARN');
  const passed = counted.filter(r => r.status === 'PASS').length;
  return {
    mode,
    checks: counted.length,
    passed,
    pass_rate: counted.length ? Number((passed / counted.length).toFixed(4)) : 0,
    warnings: results.filter(r => r.status === 'WARN').length,
    checked_utc: new Date().toISOString(),
  };
}

async function main(argv) {
  const urlAt = argv.indexOf('--url');
  const mode = urlAt >= 0 ? `url ${argv[urlAt + 1]}` : argv.includes('--local') ? 'local' : 'in-process';
  let caller;
  try {
    if (urlAt >= 0) caller = urlCaller(argv[urlAt + 1]);
    else if (argv.includes('--local')) caller = localCaller();
    else caller = inProcessCaller();
    if (caller.start) await caller.start();
  } catch (error) {
    console.log(`FAIL connect: ${error.message}`);
    if (caller) caller.close();
    return 2;
  }
  try {
    const results = await runChecks({ caller });
    for (const r of results) console.log(`${r.status} ${r.name}${r.detail ? `: ${r.detail}` : ''}`);
    const total = summary(results, mode);
    console.log(JSON.stringify(total));
    return total.passed === total.checks ? 0 : 1;
  } catch (error) {
    console.log(`FAIL run: ${error.message}`);
    return 2;
  } finally {
    caller.close();
  }
}

if (require.main === module) {
  main(process.argv.slice(2)).then(code => { process.exitCode = code; });
}

module.exports = { parseReadme, compareShown, staticChecks, runChecks, readmeProblems, summary, FIRST_SCREEN_LINES };
