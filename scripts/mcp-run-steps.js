#!/usr/bin/env node
'use strict';

// Runs a list of MCP tool calls in order and saves each full tools/call result.
// Used to record the worked workflows in a blog article exactly as the live
// server returned them.
//
//   node scripts/mcp-run-steps.js steps.json out.json [--endpoint URL]
//
// steps.json: { "title": "...", "steps": [ { "id": "burst", "tool": "pipe_burst", "arguments": {...} } ] }

const fs = require('fs');
const { calculationProblem, httpCaller, DEFAULT_ENDPOINT } = require('./mcp-live-check');
const { createHandler } = require('../mcp-server/server');

// The same call on the local handler, the reference for which outputs a result
// must carry. Returns its result object, or null when it gives none.
function localResult(tool, args) {
  const handle = createHandler({ env: {}, callsPerMinute: Number.MAX_SAFE_INTEGER });
  const reply = handle({
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: tool, arguments: args } }),
  });
  const result = JSON.parse(reply.body).result;
  return result?.isError === false ? result.structuredContent?.result ?? null : null;
}

const kind = v => (v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v);

// The first output the recorded result lacks, compared with the local result for
// the same arguments: every key at every level, the same JSON type and array
// length, a finite number where a number is due, and null only where the local
// result is null too. Values are not compared; the live check does that.
function missingOutput(actual, expected, where = 'result') {
  if (kind(actual) !== kind(expected)) {
    return `${where}: ${actual === undefined ? 'missing' : `${kind(actual)} where ${kind(expected)} is due`}`;
  }
  if (typeof expected === 'number' && !Number.isFinite(actual)) return `${where}: not a finite number`;
  if (Array.isArray(expected)) {
    if (actual.length !== expected.length) return `${where}: array length differs`;
    for (let i = 0; i < expected.length; i += 1) {
      const problem = missingOutput(actual[i], expected[i], `${where}.${i}`);
      if (problem) return problem;
    }
  } else if (kind(expected) === 'object') {
    for (const key of Object.keys(expected)) {
      const problem = missingOutput(actual[key], expected[key], `${where}.${key}`);
      if (problem) return problem;
    }
    const extra = Object.keys(actual).filter(key => !(key in expected));
    if (extra.length) return `${where}: unexpected ${extra.join(', ')}`;
  }
  return null;
}

async function runSteps(call, spec) {
  if (!Array.isArray(spec?.steps)) throw new TypeError('steps must be an array');
  const steps = [];
  for (const step of spec.steps) {
    const result = await call(step.tool, step.arguments);
    let refusal = calculationProblem(result);
    if (refusal === null && result.isError === false) {
      const reference = localResult(step.tool, step.arguments);
      refusal = reference === null ? 'no local result to check the outputs against'
        : missingOutput(result.structuredContent.result, reference);
      if (refusal) refusal = `missing calculation output: ${refusal}`;
    }
    const ok = refusal === null && result.isError === false;
    steps.push({
      id: step.id,
      tool: step.tool,
      arguments: step.arguments,
      ok,
      ...(ok ? { response: result.structuredContent } : { refusal: refusal || 'missing success flag' }),
    });
  }
  return { title: spec.title, steps };
}

async function main(argv) {
  const [input, output] = argv;
  const i = argv.indexOf('--endpoint');
  const endpoint = i >= 0 ? argv[i + 1] : DEFAULT_ENDPOINT;
  const spec = JSON.parse(fs.readFileSync(input, 'utf8'));
  const run = { endpoint, run_utc: new Date().toISOString(), ...(await runSteps(httpCaller(endpoint), spec)) };
  fs.writeFileSync(output, `${JSON.stringify(run, null, 1)}\n`);
  for (const s of run.steps) console.log(`${s.id}: ${s.tool} ${s.ok ? 'ok' : `refused: ${s.refusal}`}`);
}

module.exports = { runSteps, missingOutput };

if (require.main === module) {
  main(process.argv.slice(2)).catch(error => {
    console.error(error.message);
    process.exitCode = 2;
  });
}
