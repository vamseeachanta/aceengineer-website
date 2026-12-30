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

async function runSteps(call, spec) {
  const steps = [];
  for (const step of spec.steps) {
    const result = await call(step.tool, step.arguments);
    const refusal = calculationProblem(result);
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

module.exports = { runSteps };

if (require.main === module) {
  main(process.argv.slice(2)).catch(error => {
    console.error(error.message);
    process.exitCode = 2;
  });
}
