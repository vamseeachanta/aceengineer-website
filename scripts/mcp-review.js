#!/usr/bin/env node
'use strict';

// Records an engineer's decision on a saved AceEngineer MCP result, and checks
// the record later. Runs on your computer and sends nothing. Node 18+, no packages.
//
//   node scripts/mcp-review.js record result.json --reviewer NAME --decision accepted
//   node scripts/mcp-review.js record result.json --reviewer NAME --decision changed \
//        --change result.burst_pressure_mpa=40 --reason TEXT
//   node scripts/mcp-review.js record result.json --reviewer NAME --decision rejected --reason TEXT
//   node scripts/mcp-review.js verify result.reviewed.json [--expect sha256:...]
//
// `record` shows the result and asks the reviewer to type the decision. It works
// only at a terminal, so a script or an assistant cannot pipe the answer in.
// Exit codes: 0 done or verified, 1 the check failed, 2 the command was used wrongly.
// How to use it: docs/mcp/REVIEW.md

const fs = require('fs');
const path = require('path');
const readline = require('readline');
const { isDeepStrictEqual } = require('node:util');
const { resultDigest, recordDigest, toolVersion } = require('../mcp-server/digest');

const DECISIONS = ['accepted', 'changed', 'rejected'];
const USAGE = `Usage:
  mcp-review.js record <result.json> --reviewer <name> --decision accepted|changed|rejected
                [--reason <text>] [--change <path>=<value>]... [--date YYYY-MM-DD] [--out <file>]
  mcp-review.js verify <record.json> [--expect sha256:<digest noted by the reviewer>]`;

class UsageError extends Error {}
class CheckError extends Error {}

const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const filled = value => typeof value === 'string' && value.trim() !== '';
// A saved file can hold anything: keep control characters out of the terminal.
const printable = text => String(text).replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, '?');

/**
 * The text copy of a tools/call result is the result as JSON, or for write_report its Markdown report followed by the
 * verdict and input hash: that copy must start with the structured result's Markdown and name its input_hash.
 */
function sameCopy(copy, structured) {
  const markdown = isObject(structured.result) ? structured.result.markdown : undefined;
  if (typeof markdown === 'string' && markdown !== '') {
    return copy.startsWith(`${markdown}\n---\n`) && copy.includes(`input_hash ${structured.input_hash}.`);
  }
  try {
    return isDeepStrictEqual(JSON.parse(copy), structured);
  } catch {
    return false;
  }
}

/** The Markdown text copy of a write_report reply saved alone, as a file or as the content of a reply. */
function isReportText(text, value) {
  const copy = isObject(value) && Array.isArray(value.content) ? value.content[0]?.text : value === undefined ? text : undefined;
  return typeof copy === 'string' && /\n---\nverdict: [^;\n]+; input_hash sha256:[0-9a-f]{64}\./.test(copy);
}

/** Accepts the result itself, a tools/call result or a whole JSON-RPC reply. */
function readEnvelope(text) {
  let value;
  try {
    value = JSON.parse(text.replace(/^\uFEFF/, ''));
    if (value?.error || value?.isError || value?.result?.isError) {
      throw new CheckError('The tool refused the call or returned an error. Save a successful reply.');
    }
    if (isObject(value) && isObject(value.result) && Array.isArray(value.result.content)) value = value.result;
    // A result saved by the local server with --results-dir (mcp-server/local.js).
    else if (isObject(value) && value.format === 'aceengineer-mcp-local-result/1' && isObject(value.result)) value = value.result;
    if (isObject(value) && isObject(value.structuredContent)) {
      const copy = value.content?.[0]?.text;
      if (copy !== undefined && !sameCopy(copy, value.structuredContent)) {
        throw new CheckError('The text and structured copies of the tool result differ.');
      }
      value = value.structuredContent;
    } else if (isObject(value) && Array.isArray(value.content) && value.content[0]) value = JSON.parse(value.content[0].text);
  } catch (error) {
    if (error instanceof CheckError) throw error;
    if (isReportText(text, value)) {
      throw new CheckError('The file holds only the Markdown text of a write_report reply, which does not carry the result. '
        + 'Save the whole reply, its tools/call result or its structuredContent.');
    }
    throw new CheckError('The file does not hold a JSON tool result.');
  }
  if (!isObject(value) || !isObject(value.result) || !isObject(value.review)
    || !isObject(value.code) || !(value.code.commit === null || typeof value.code.commit === 'string')) {
    throw new CheckError('The file holds no tool result with a review block.');
  }
  return value;
}

function validDate(text) {
  if (typeof text !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const date = new Date(`${text}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === text;
}

function localDate(now) {
  const two = n => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
}

/** "result.a.b=5" -> { field, from, to }. The server's own value stays in the result. */
function parseChange(text, envelope) {
  const at = text.indexOf('=');
  if (at < 1) throw new UsageError('Write a change as --change <path>=<value>, for example result.burst_pressure_mpa=40.');
  const field = text.slice(0, at);
  const raw = text.slice(at + 1);
  const keys = field.split('.');
  if (keys[0] === 'inputs') throw new UsageError('An input cannot be changed here: run the tool again with the right input and review that result.');
  if (!['result', 'assumptions'].includes(keys[0])) throw new UsageError('A change must name a field under result or assumptions.');
  let from = envelope;
  for (const key of keys) {
    if (from === null || typeof from !== 'object' || !Object.keys(from).includes(key)) {
      throw new UsageError(`The result has no field ${printable(field)}.`);
    }
    from = from[key];
  }
  if (from !== null && typeof from === 'object') {
    throw new UsageError(`${printable(field)} holds several values: name one of them.`);
  }
  let to = raw;
  if (typeof from !== 'string') {
    try {
      to = JSON.parse(raw);
    } catch {
      if (from !== null) throw new UsageError(`${printable(field)} needs a ${typeof from}.`);
    }
    if (from !== null && typeof to !== typeof from || isObject(to) || Array.isArray(to)
      || typeof to === 'number' && !Number.isFinite(to)) {
      throw new UsageError(`${printable(field)} needs a single ${from === null ? 'value' : typeof from}.`);
    }
  }
  if (to === from || to === '') throw new UsageError(`The change to ${printable(field)} gives no new value.`);
  return { field, from, to };
}

/** The problems that stop a result from being reviewed. */
function provisionalProblem(envelope) {
  const { review } = envelope;
  if (review.digest !== resultDigest(envelope)) {
    return 'The result does not match its digest: it was altered, shortened or rounded after the server returned it. Run the tool again and save the complete reply.';
  }
  if (review.tool_version !== toolVersion(envelope.code)) return 'The tool version is not the one in the result.';
  if (review.status !== 'provisional' || ['reviewer', 'date', 'decision', 'change'].some(key => review[key] !== null)) {
    return 'The review block is already filled in. Start from the result as the server returned it.';
  }
  return null;
}

function buildRecord(envelope, { reviewer, date, decision, reason, changes }) {
  const { digest, tool_version: version } = envelope.review;
  const record = {
    ...envelope,
    review: {
      status: decision,
      digest,
      tool_version: version,
      reviewer,
      date,
      decision,
      change: decision === 'changed' ? changes : null,
      reason: reason || null,
    },
  };
  record.review.record_digest = recordDigest(record);
  return record;
}

/** Every reason why a record fails the check. Empty when it holds. */
function verifyRecord(envelope, expected) {
  const { review } = envelope;
  const problems = [];
  if (review.digest !== resultDigest(envelope)) problems.push('An input, result, assumption or other field was altered after the server returned it.');
  if (review.tool_version !== toolVersion(envelope.code)) problems.push('The tool version is not the one in the result.');
  if (!DECISIONS.includes(review.decision)) {
    problems.push(review.status === 'provisional' && review.decision === null
      ? 'No decision is recorded: the result is still provisional.'
      : 'The decision is not accepted, changed or rejected.');
    return problems;
  }
  if (review.status !== review.decision) problems.push('The status and the decision differ.');
  if (!filled(review.reviewer)) problems.push('No reviewer is named.');
  if (!validDate(review.date)) problems.push('The decision has no valid date.');
  if (review.decision !== 'accepted' && !filled(review.reason)) problems.push('The decision needs a reason.');
  if ((review.decision === 'changed') !== (Array.isArray(review.change) && review.change.length > 0)) {
    problems.push('The change does not fit the decision.');
  }
  if (review.record_digest !== recordDigest(envelope)) problems.push('The record was altered after the decision.');
  if (expected !== undefined && review.record_digest !== expected) {
    problems.push('The record digest is not the one the reviewer noted: this is another record, or it was altered and hashed again.');
  }
  return problems;
}

function parseArgs(argv, allowed) {
  const options = { files: [], change: [] };
  for (let i = 0; i < argv.length; i += 1) {
    if (!argv[i].startsWith('--')) {
      options.files.push(argv[i]);
      continue;
    }
    const name = argv[i].slice(2);
    if (!allowed.includes(name)) throw new UsageError(`Unknown option --${name}.`);
    i += 1;
    if (argv[i] === undefined) throw new UsageError(`--${name} needs a value.`);
    if (name === 'change') options.change.push(argv[i]);
    else if (options[name] !== undefined) throw new UsageError(`--${name} is given twice.`);
    else options[name] = argv[i];
  }
  if (options.files.length !== 1) throw new UsageError('Name one file.');
  return options;
}

function load(file) {
  let text;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch (error) {
    throw new UsageError(`Cannot read the file (${error.code}).`);
  }
  return readEnvelope(text);
}

async function record(argv, io) {
  const options = parseArgs(argv, ['reviewer', 'decision', 'reason', 'change', 'date', 'out']);
  const [file] = options.files;
  const { decision } = options;
  const today = localDate(io.now());
  const date = options.date === undefined ? today : options.date;
  if (!DECISIONS.includes(decision)) throw new UsageError('--decision must be accepted, changed or rejected.');
  if (!filled(options.reviewer)) throw new UsageError('--reviewer must name the person who decides.');
  if (!validDate(date) || date > today) throw new UsageError('--date must be a date written YYYY-MM-DD, not in the future.');
  if (decision !== 'accepted' && !filled(options.reason)) throw new UsageError(`A ${decision} result needs --reason.`);
  if (decision === 'changed' && !options.change.length) throw new UsageError('A changed result needs at least one --change <path>=<value>.');
  if (decision !== 'changed' && options.change.length) throw new UsageError('--change goes only with --decision changed.');
  if (!io.isTerminal) throw new UsageError('Only a person can record a decision: run this command at a terminal.');

  const envelope = load(file);
  const problem = provisionalProblem(envelope);
  if (problem) throw new CheckError(problem);
  const changes = options.change.map(text => parseChange(text, envelope));
  if (new Set(changes.map(c => c.field)).size !== changes.length) throw new UsageError('One field is changed twice.');
  const out = options.out || path.join(path.dirname(file), `${path.basename(file, path.extname(file))}.reviewed.json`);
  if (fs.existsSync(out)) throw new UsageError('The output file exists. Name another with --out: a record is never overwritten.');

  const show = (label, value) => io.print(printable(`${label}: ${typeof value === 'string' ? value : JSON.stringify(value, null, 2)}`));
  show('Tool', envelope.tool);
  for (const key of ['inputs', 'result', 'warnings', 'assumptions', 'validity_range', 'method']) show(key, envelope[key]);
  if (changes.length) show('Change', changes);
  if (filled(options.reason)) show('Reason', options.reason.trim());
  show('Reviewer', `${options.reviewer.trim()}, ${date}`);
  const typed = await io.ask(`Type "${decision}" to record this decision: `);
  if (typed.trim() !== decision) throw new CheckError('Nothing was recorded.');

  const reviewed = buildRecord(envelope, {
    reviewer: options.reviewer.trim(), date, decision, reason: options.reason && options.reason.trim(), changes,
  });
  try {
    fs.writeFileSync(out, `${JSON.stringify(reviewed, null, 2)}\n`, { flag: 'wx' });
  } catch (error) {
    throw new UsageError(`Cannot write the record (${error.code}).`);
  }
  io.print(printable(`Recorded in ${out}`));
  io.print(`Record digest: ${reviewed.review.record_digest}`);
  io.print('Keep this digest outside the file, for example in the calculation report. verify --expect checks against it.');
}

function verify(argv, io) {
  const options = parseArgs(argv, ['expect']);
  if (options.expect !== undefined && !/^sha256:[0-9a-f]{64}$/.test(options.expect)) {
    throw new UsageError('--expect must be sha256: and 64 hexadecimal characters.');
  }
  const envelope = load(options.files[0]);
  const problems = verifyRecord(envelope, options.expect);
  if (problems.length) throw new CheckError(problems.join('\nFAIL  '));
  const { review } = envelope;
  io.print(printable(`PASS  ${review.decision} by ${review.reviewer} on ${review.date}, unaltered since.`));
  if (options.expect === undefined) {
    io.print(`Record digest: ${review.record_digest}\nCompare it with the digest the reviewer noted. Without that, a record altered and hashed again is not detected.`);
  }
}

/** Runs one command and returns the exit code. */
async function main(argv, io) {
  const [command, ...rest] = argv;
  try {
    if (command === 'record') await record(rest, io);
    else if (command === 'verify') verify(rest, io);
    else throw new UsageError('Name a command: record or verify.');
    return 0;
  } catch (error) {
    if (error instanceof CheckError) {
      io.error(`FAIL  ${error.message}`);
      return 1;
    }
    if (error instanceof UsageError) {
      io.error(`${error.message}\n${USAGE}`);
      return 2;
    }
    throw error;
  }
}

function ask(question) {
  return new Promise(resolve => {
    const prompt = readline.createInterface({ input: process.stdin, output: process.stdout });
    let answer = '';
    prompt.on('close', () => resolve(answer));
    prompt.question(question, text => {
      answer = text;
      prompt.close();
    });
  });
}

module.exports = { main, verifyRecord, readEnvelope, provisionalProblem };

if (require.main === module) {
  main(process.argv.slice(2), {
    print: text => console.log(text),
    error: text => console.error(text),
    ask,
    now: () => new Date(),
    isTerminal: Boolean(process.stdin.isTTY && process.stdout.isTTY),
  }).then(code => { process.exitCode = code; }, error => {
    console.error(error.message);
    process.exitCode = 2;
  });
}
