'use strict';

// The sensitivity plot reruns the tool on this computer and marks the saved
// result on the curve. That holds only when this computer runs the code that
// produced the saved result. This module states the local code and names the
// difference when there is one; the report then leaves the curve out.
//
// - A result saved by the local server (--results-dir) carries the digest of
//   every file in mcp-server/. It is compared with the digest of this checkout,
//   so an uncommitted local edit is detected.
// - Any other reply carries only the tool version and the commit. Both are
//   compared with this checkout. An uncommitted edit under mcp-server/ is not
//   detected on this path.
const { validate } = require('../../mcp-server/validate');
const { RefusedInput } = require('../../mcp-server/tools/common');
const { codeValuesProblem } = require('../../mcp-server/code-values');
const { SERVER_INFO } = require('../../mcp-server/server');
const { toolVersion, resultDigest } = require('../../mcp-server/digest');
const { readCommit, sourceDigest } = require('../../mcp-server/local');

const LOCAL_FORMAT = 'aceengineer-mcp-local-result/1';

let cached;
/** Commit, tool version and source digest of this checkout, read once. */
function localCode() {
  if (!cached) {
    const commit = readCommit();
    cached = { commit, version: versionOf(commit), sourceDigest: sourceDigest() };
  }
  return cached;
}

function versionOf(commit) {
  return toolVersion({ server: `${SERVER_INFO.name} ${SERVER_INFO.version}`, commit });
}

/** The source digest a local results file records, or null for any other saved form. */
function savedSourceDigest(text) {
  try {
    const value = JSON.parse(String(text).replace(/^\uFEFF/, ''));
    if (value?.format === LOCAL_FORMAT && typeof value.source_digest === 'string') return value.source_digest;
  } catch {
    // readEnvelope has already reported a file that is not JSON.
  }
  return null;
}

/**
 * A structured result in the form mcp-server/local.js writes with --results-dir,
 * stamped with this checkout's source digest. For results computed here and now only.
 */
function asLocalResult(structured, args = structured.inputs) {
  const { commit, sourceDigest: digest } = localCode();
  return {
    format: LOCAL_FORMAT,
    tool: structured.tool,
    arguments: args,
    digest: resultDigest(structured),
    commit: commit || 'unknown',
    source_digest: digest,
    result: structured,
  };
}

const short = digest => String(digest).replace(/^sha256:/, '').slice(0, 12);

/**
 * Why the saved result and this computer's tool may differ, or null when they
 * are the same code. `local` is { commit, sourceDigest }; the version follows from the commit.
 */
function codeProblem(envelope, savedDigest, local) {
  const tail = 'so the curve could differ from the saved result and is not drawn.';
  if (savedDigest) {
    if (!local.sourceDigest) return `The saved result records server source ${short(savedDigest)}, and the source on this computer could not be read, ${tail}`;
    if (savedDigest === local.sourceDigest) return null;
    return `The saved result was produced by server source ${short(savedDigest)}, and this computer holds ${short(local.sourceDigest)}, ${tail}`;
  }
  const saved = envelope.review.tool_version;
  const commit = envelope.code.commit;
  if (!commit) return `The saved result (tool version ${saved}) names no commit, so the code that produced it cannot be matched with the code on this computer; the curve is not drawn.`;
  if (!local.commit) return `The checkout on this computer has no readable commit, so it cannot be matched with tool version ${saved} of the saved result; the curve is not drawn.`;
  const here = versionOf(local.commit);
  if (saved !== here || commit !== local.commit) {
    return `The saved result comes from tool version ${saved}, and this computer holds ${here}, ${tail} Check out commit ${commit.slice(0, 7)} to draw it.`;
  }
  return null;
}

// A hosted copy is built inside a public call with a function time limit
// (vercel.json maxDuration). While a budget is set, every rerun first reads the
// clock and, once the budget is spent, stops: the sweep and the sensitivity
// table are then left out with the reason, and the calculation is kept.
class RerunsStopped extends Error {}
const BUDGET_SCHEMA = {
  type: 'object', required: ['budget_ms', 'start_ms'], additionalProperties: false,
  properties: {
    budget_ms: { type: 'number', exclusiveMinimum: 0, maximum: 60000, description: 'Rerun budget (ms)' },
    start_ms: { type: 'number', description: 'Clock reading at the start (ms)' },
  },
};
let budget = null;

/** Run fn() with reruns limited to `ms` milliseconds of wall time (0 < ms ≤ 60000). */
function withRerunBudget(ms, fn, now = Date.now) {
  if (typeof fn !== 'function' || typeof now !== 'function') throw new TypeError('Rerun budget refused: fn and now must be functions.');
  const start = now();
  const problem = validate(BUDGET_SCHEMA, { budget_ms: ms, start_ms: start });
  if (problem) throw new TypeError(`Rerun budget refused. ${problem.replace(/^Input refused\. /, '')}`);
  const previous = budget;
  budget = { until: start + ms, now, ms };
  try {
    return fn();
  } finally {
    budget = previous;
  }
}

function stoppedText() {
  return `An unregistered copy stops its reruns after ${budget.ms / 1000} s so that the call returns inside the hosted time limit; `
    + 'this part is left out. Save the result and run scripts/mcp-report.js on it for the full report.';
}

function rerun(toolDef, args) {
  if (budget && !(budget.now() <= budget.until)) throw new RerunsStopped(stoppedText());
  if (validate(toolDef.inputSchema, args) || toolDef.crossCheck(args) || codeValuesProblem(toolDef, args)) return null;
  try {
    return toolDef.compute(args).result;
  } catch (error) {
    if (error instanceof RefusedInput) return null;
    throw error;
  }
}

module.exports = { rerun, withRerunBudget, RerunsStopped, localCode, savedSourceDigest, codeProblem, asLocalResult, LOCAL_FORMAT };
