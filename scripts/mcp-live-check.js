#!/usr/bin/env node
'use strict';

// Replays every reference case in tests/js/fixtures/mcp-golden/ against an
// MCP endpoint (the live server by default) and reports, per tool, how many
// results match the reference within tolerance and how many
// refusals return the reference text. Used for the engineering quality report.
//
//   node scripts/mcp-live-check.js [--endpoint URL] [--out report.json]
//
// The comparison rules follow tests/js/mcp-server.test.js: numbers within
// 1e-9 relative except for load-scaled closure errors, counts and volumes exact,
// warnings and references equal, refusals word for word.

const fs = require('fs');
const path = require('path');
const { validate } = require('../mcp-server/validate');

const DEFAULT_ENDPOINT = 'https://www.aceengineer.com/api/mcp';
const GOLDEN = path.join(__dirname, '..', 'tests', 'js', 'fixtures', 'mcp-golden.js');
const { REL_TOL, residualTolerances, withinGoldenTolerance } = require('./mcp-parity/tolerances');
const EXACT_KEYS = /(oil_bbl|gas_mcf|water_bbl|year|months|number_of|cycles|mass|initial_current|final_current)$/;
const REWORDED = new Set(['r_squared_basis']);
const CATALOGUE = path.join(__dirname, '..', 'mcp-server', 'catalogue.json');

// find_tool ranks the committed catalogue, so its tool count and its scores move with every new tool.
// Its records are compared on what the tool decides: the count follows catalogue.json, and the matches
// keep their order and fields but not their scores. Returns [actual, expected, diffs] to compare.
//
// Accepted input: tool any value (only 'find_tool' is followed; anything else passes through unchanged).
// For find_tool, actual and expected must be a find_tool result as FIND_TOOL_RESULT describes, checked
// with the server's own schema validator (mcp-server/validate.js): a JSON object with job, matches,
// catalogue_tools and server_version, each match with a whole rank of at least 1 and a finite score
// above 0. Booleans, null, NaN, Infinity, strings and Date objects in place of a number, a missing or
// null matches list and unknown keys are refused as a diff. A refused record passes through unmapped.
const FIND_TOOL_RESULT = {
  type: 'object',
  additionalProperties: false,
  required: ['job', 'matches', 'catalogue_tools', 'server_version'],
  properties: {
    job: { type: 'string' },
    matches: {
      type: 'array',
      maxItems: 3,
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['rank', 'tool', 'title', 'score', 'inputs', 'reason'],
        properties: {
          rank: { type: 'integer', minimum: 1, maximum: 3 },
          tool: { type: 'string' },
          title: { type: 'string' },
          score: { type: 'number', exclusiveMinimum: 0 },
          inputs: {
            type: 'array',
            items: {
              type: 'object',
              additionalProperties: false,
              required: ['input', 'unit', 'required'],
              properties: { input: { type: 'string' }, unit: { type: ['string', 'null'] }, required: { type: 'boolean' } },
            },
          },
          reason: { type: 'string' },
        },
      },
    },
    catalogue_tools: { type: 'integer', minimum: 0 },
    server_version: { type: 'string' },
  },
};

function followCatalogue(tool, actual, expected) {
  if (tool !== 'find_tool') return [actual, expected, []];
  const diffs = [];
  const refusedActual = validate(FIND_TOOL_RESULT, actual);
  const refusedExpected = validate(FIND_TOOL_RESULT, expected);
  if (refusedActual) diffs.push(`result: not a find_tool result. ${refusedActual}`);
  if (refusedExpected) diffs.push(`expected: not a find_tool result. ${refusedExpected}`);
  if (refusedActual || refusedExpected) return [actual, expected, diffs];
  const scores = actual.matches.map(m => m.score);
  if (!scores.every((s, k) => k === 0 || s <= scores[k - 1])) {
    diffs.push(`result.matches: scores ${scores.join(', ')} are not descending`);
  }
  const unscored = r => ({ ...r, matches: r.matches.map(({ score, ...m }) => m) });
  const count = JSON.parse(fs.readFileSync(CATALOGUE, 'utf8')).tools.filter(t => t.name !== tool).length;
  return [unscored(actual), { ...unscored(expected), catalogue_tools: count }, diffs];
}

function compare(actual, expected, where, diffs, residuals = {}) {
  if (typeof expected === 'number') {
    if (typeof actual !== 'number' || !Number.isFinite(actual)) {
      diffs.push(`${where}: expected a finite number`);
    } else if (Number.isInteger(expected) && Number.isInteger(actual) && !where.includes('_bopd')
      && EXACT_KEYS.test(where)) {
      if (actual !== expected) diffs.push(`${where}: ${actual} is not ${expected}`);
    } else if (!withinGoldenTolerance(actual, expected, where, residuals)) {
      diffs.push(`${where}: ${actual} differs from ${expected}`);
    }
    return diffs;
  }
  if (Array.isArray(expected)) {
    if (!Array.isArray(actual) || actual.length !== expected.length) {
      diffs.push(`${where}: array length differs`);
      return diffs;
    }
    expected.forEach((item, i) => compare(actual[i], item, `${where}.${i}`, diffs, residuals));
    return diffs;
  }
  if (expected && typeof expected === 'object') {
    if (!actual || typeof actual !== 'object') {
      diffs.push(`${where}: expected an object`);
      return diffs;
    }
    const a = Object.keys(actual).filter(k => !REWORDED.has(k)).sort();
    const e = Object.keys(expected).filter(k => !REWORDED.has(k)).sort();
    if (JSON.stringify(a) !== JSON.stringify(e)) diffs.push(`${where}: keys differ`);
    for (const key of e) compare(actual[key], expected[key], `${where}.${key}`, diffs, residuals);
    return diffs;
  }
  if (actual !== expected) diffs.push(`${where}: ${JSON.stringify(actual)} is not ${JSON.stringify(expected)}`);
  return diffs;
}

// Returns the list of differences between one tools/call result and its case.
function checkCase(result, golden) {
  if (!result || !Array.isArray(result.content)) return ['no tool result'];
  if (golden.refused) {
    if (result.isError !== true) return ['expected a refusal'];
    return result.content[0].text === golden.refused ? [] : ['refusal text differs'];
  }
  if (result.isError) return [`refused: ${result.content[0].text}`];
  const envelope = result.structuredContent;
  const [actual, expected, diffs] = followCatalogue(golden.tool, envelope.result, golden.outcome.result);
  compare(actual, expected, 'result', diffs, residualTolerances(golden.tool, golden.arguments));
  if (JSON.stringify(envelope.warnings) !== JSON.stringify(golden.outcome.warnings)) diffs.push('warnings differ');
  if (JSON.stringify(envelope.method.references) !== JSON.stringify(golden.outcome.references)) diffs.push('references differ');
  return diffs;
}

function httpCaller(endpoint) {
  let id = 0;
  return async (name, args) => {
    id += 1;
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
        'mcp-protocol-version': '2025-06-18',
      },
      body: JSON.stringify({ jsonrpc: '2.0', id, method: 'tools/call', params: { name, arguments: args } }),
    });
    const json = await response.json();
    return json.result;
  };
}

// call(name, args) -> tools/call result. Runs the cases one at a time.
async function runCheck(call, golden) {
  const cases = [];
  let commit = null;
  for (const c of golden.cases) {
    const result = await call(c.tool, c.arguments);
    const diffs = checkCase(result, c);
    if (!commit && result && result.structuredContent) commit = result.structuredContent.code.commit;
    cases.push({ tool: c.tool, label: c.label, kind: c.refused ? 'refusal' : 'result', pass: diffs.length === 0, diffs });
  }
  const tools = {};
  for (const c of cases) {
    const t = tools[c.tool] || (tools[c.tool] = { results: 0, refusals: 0, passed: 0, failed: 0 });
    t[c.kind === 'refusal' ? 'refusals' : 'results'] += 1;
    t[c.pass ? 'passed' : 'failed'] += 1;
  }
  const passed = cases.filter(c => c.pass).length;
  return {
    tolerance: REL_TOL,
    fixture_generated: golden.generated,
    server_commit: commit,
    total: cases.length,
    passed,
    failed: cases.length - passed,
    tools,
    cases,
  };
}

async function main(argv) {
  const arg = flag => {
    const i = argv.indexOf(flag);
    return i >= 0 ? argv[i + 1] : null;
  };
  const endpoint = arg('--endpoint') || DEFAULT_ENDPOINT;
  const out = arg('--out');
  const golden = require(GOLDEN);
  const report = { endpoint, run_utc: new Date().toISOString(), ...(await runCheck(httpCaller(endpoint), golden)) };
  const text = `${JSON.stringify(report, null, 1)}\n`;
  if (out) fs.writeFileSync(out, text);
  for (const [tool, t] of Object.entries(report.tools)) {
    console.log(`${tool.padEnd(34)} ${t.results} results, ${t.refusals} refusals, ${t.passed} passed, ${t.failed} failed`);
  }
  console.log(`${report.passed} of ${report.total} cases match at ${endpoint} (commit ${report.server_commit})`);
  return report.failed === 0 ? 0 : 1;
}

module.exports = { compare, checkCase, followCatalogue, runCheck, httpCaller, REL_TOL, DEFAULT_ENDPOINT };

if (require.main === module) {
  main(process.argv.slice(2)).then(code => { process.exitCode = code; }, error => {
    console.error(error.message);
    process.exitCode = 2;
  });
}
