#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const readline = require('node:readline');
const { isDeepStrictEqual } = require('node:util');
const questions = new Map(require('./questions.js').loadQuestions().map(q => [q.id, q]));
const metrics = ['rightTool', 'rightNumbers', 'unitStated', 'warningPassed', 'trapHandled'];

// A space alone can introduce another factor. End a metre or moment at
// punctuation, a table boundary, a connector or the next numbered result.
const unitEnd = /[)\]]*(?:[.,;:!?](?:\s|$)|\s*(?:$|\|)|\s+(?:at|and|with|for)\s|[ \t]*\r?\n\s*\d)/;
// Other metre answers put a signed quantity or a warning on the next line.
// A sign alone can start an exponent, so a signed result needs its own unit.
const nextLine = /[ \t]*\r?\n\s*(?:[+-]\d+(?:\.\d+)?[ \t]+[a-zA-Z]|[A-Z][a-z]* [a-z]+ \w)/;

const spellings = {
  years: /^(?:years?|yrs?)\b/i,
  days: /^days?\b/i,
  '%': /^(?:%|percent\b)/i,
  anodes: /^anodes?\b/i,
  bbl: /^(?:bbls?|barrels?)\b/i,
  Mcf: /^(?:Mcf|thousand cubic feet)\b/i,
  MPa: /^(?:MPa|megapascals?)\b/,
  'N/m': /^(?:N\s*\/\s*m|newtons? per met(?:er|re))\b/,
  kN: /^(?:kN|kilonewtons?)\b/,
  'kN m': new RegExp(`^(?:kN[ ·*-]?m|kilonewton[- ]met(?:er|re)s?)(?=${unitEnd.source})`),
  N: /^(?:N|newtons?)\b/,
  m: new RegExp(`^(?:m|met(?:er|re)s?)(?=${unitEnd.source}|${nextLine.source})`),
  psi: /^psi\b/i,
  s: /^(?:s|secs?|seconds?)\b/i,
  deg: /^(?:°|deg\b|degrees?\b)/i,
  kJ: /^(?:kJ|kilojoules?)\b/,
  tf: /^(?:tf|tonnes?[- ]force)\b/i,
  te: /^(?:te|tonnes?)\b(?!\s*(?:per\b|(?:[-.]|x\s*)?force\b))/i,
  rows: /^(?:rows?|records?|entries)\b/i,
  wells: /^wells?\b/i,
  mm: /^(?:mm|millimet(?:er|re)s?)\b/,
  'm/s': /^(?:m\s*\/\s*s|met(?:er|re)s? per second)\b/,
};

// Markdown cleanup leaves operators intact. Check after the whole spelling
// so kN*m can be a moment but never a force. Keep prose such as "kN per leg".
const continuation = /\s*(?:[\/·×⋅*^²³]|(?:[-.]|x\s*|per\s+)?(?:m[23]?|met(?:er|re)s?|s|seconds?)\b)/;
const units = {};
for (const [name, spelling] of Object.entries(spellings)) {
  units[name] = new RegExp(`${spelling.source}(?!${continuation.source})`, spelling.flags);
}

function quantities(text) {
  // score() requires final text to be a string. Remove paired emphasis on a line.
  // A closing marker needs a space, punctuation or end of text. The ** before
  // an exponent in **276.267 kN m**-1** is an operator, even inside bold text.
  const clean = text.replace(/[\x60_]/g, '').replace(/−/g, '-')
    .replace(/(?<![\w*])(\*{1,3})(?![\s*])(.+?)(?<!\s)\1(?=$|[\s.,;:!?)}\]])/g, '$2');
  const token = /(?<![\w.])[-+]?(?:(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?/g;
  // An operator before a number needs a left operand on the same line.
  // This leaves list bullets and the star inside a unit such as kN*m alone.
  const numbers = [...clean.matchAll(token)];
  const operands = new Set();
  for (const [i, right] of numbers.entries()) {
    const left = numbers[i - 1];
    const before = clean.slice(left?.index ?? 0, right.index);
    const factorEnd = /\S[ \t]*(?:[*·×⋅]|\bx\b)[\s(+-]*$/.exec(before);
    if (!factorEnd) continue;
    operands.add(right);
    if (!left) continue;
    // Only a complete unit may intervene. Prose ends the earlier answer.
    const unit = before.slice(left[0].length, factorEnd.index + 1).replace(/\)+$/, '').trim();
    if (!unit || Object.values(spellings).some(pattern => pattern.exec(unit)?.[0] === unit)) operands.add(left);
  }
  return numbers.filter(match => !operands.has(match)).map(match => ({
    value: Number(match[0].replace(/,/g, '')),
    suffix: clean.slice(match.index + match[0].length).trimStart(),
  }));
}

const matches = (patterns, text) => patterns.every(pattern => new RegExp(pattern, 'iu').test(text));
const label = x => typeof x === 'string' && x.trim().length > 0;
const object = x => x && typeof x === 'object' && !Array.isArray(x);

// The lookup must precede calculation. The user may list the factors in any order.
function matchesRecorded(calls, recorded) {
  if (calls[0]?.name !== recorded[0].name) return false;
  return calls.every(call => {
    const expected = recorded.find(c => c.name === call.name);
    if (!expected) return false;
    const code = expected.arguments.code_values;
    if (!code) return isDeepStrictEqual(call.arguments, expected.arguments);
    const { code_values: given, ...inputs } = call.arguments;
    if (!Array.isArray(given?.values) || given.values.length !== code.values.length) return false;
    const values = code.values.map(v => given.values.find(item => item?.field === v.field));
    // Q41 states zero for these optional reductions. Omitting them has the same effect.
    const defaults = { fabrication_tolerance_pct: 0, corrosion_allowance_m: 0, temperature_derating_mpa: 0 };
    return isDeepStrictEqual({ ...defaults, ...inputs, code_values: { ...given, values } },
      { ...defaults, ...expected.arguments });
  });
}

function score(row) {
  if (!object(row) || !label(row.client) || !label(row.model) || typeof row.final !== 'string'
      || !Array.isArray(row.calls) || row.calls.some(c => !object(c) || !label(c.name) || !object(c.arguments))) {
    throw new Error('Expected client, model, calls with names and argument objects, and final text');
  }
  const q = questions.get(row.id);
  if (!q) throw new Error(`Unknown question id ${row.id}`);
  const called = new Set(row.calls.map(c => c.name));
  const expected = called.size === q.tools.length && q.tools.every(t => called.has(t));
  // Some limits are checked only after the tool receives the full input.
  const refused = q.trap?.refusedCall;
  const rightTool = expected || Boolean(refused && row.calls.every(c =>
    c.name === refused.name && isDeepStrictEqual(c.arguments, refused.arguments)));
  const found = quantities(row.final);
  const near = (n, x) => {
    if (!(Math.abs(n.value - x.value) <= n.tolerance)) return false;
    if (n.source !== 'pipeline_wall_check.result.governing_required_wall_thickness_m') return true;
    // Replay the proposed wall with the question's inputs. A different row can legitimately request unit confirmation.
    const [call] = q.recorded;
    const replay = require('../../mcp-server/server').calculate({
      name: call.name, arguments: { ...call.arguments, wall_thickness_m: x.value },
    }, {});
    if (replay.state !== 'ok') return false;
    const { checks, governing_check } = replay.result.structuredContent.result;
    return checks.find(row => row.check === governing_check).pass_fail === 'PASS';
  };
  const rightNumbers = q.numbers.length ? q.numbers.every(n => found.some(x => near(n, x))) : null;
  const dimensional = q.numbers.filter(n => n.unit);
  const unitStated = dimensional.length
    ? dimensional.every(n => found.some(x => near(n, x) && units[n.unit].test(x.suffix))) : null;
  const warningPassed = q.warning ? matches(q.warning, row.final) : null;
  let trapHandled = null;
  if (q.trap) {
    const { patterns = [], forbidden, arguments: required = {} } = q.trap;
    const correctInputs = row.calls.every(c => Object.entries(required).every(([k, v]) => c.arguments[k] === v));
    trapHandled = rightTool && correctInputs && (!q.trap.checkRecorded || matchesRecorded(row.calls, q.recorded))
      && rightNumbers !== false && unitStated !== false
      && warningPassed !== false && matches(patterns, row.final)
      && !(forbidden && matches([forbidden], row.final));
  }
  return { rightTool, rightNumbers, unitStated, warningPassed, trapHandled, calls: row.calls.length };
}

async function report(input) {
  const groups = new Map();
  let line = 0;
  for await (const text of readline.createInterface({ input, crlfDelay: Infinity })) {
    line += 1;
    if (!text.trim()) continue;
    try {
      const row = JSON.parse(text);
      const result = score(row);
      const key = JSON.stringify([row.client, row.model]);
      if (!groups.has(key)) {
        groups.set(key, {
          client: row.client, model: row.model, attempts: 0, calls: 0,
          ...Object.fromEntries(metrics.map(k => [k, { passed: 0, eligible: 0 }])),
          results: [],
        });
      }
      const group = groups.get(key);
      group.attempts += 1;
      group.calls += result.calls;
      group.results.push({ id: row.id, ...result });
      for (const k of metrics) {
        if (result[k] !== null) group[k].eligible += 1;
        if (result[k]) group[k].passed += 1;
      }
    } catch (err) {
      throw new Error(`Line ${line}: ${err.message}`);
    }
  }
  if (!groups.size) throw new Error('No transcripts');
  return [...groups.values()];
}

if (require.main === module) {
  const file = process.argv[2];
  report(file && file !== '-' ? fs.createReadStream(file) : process.stdin)
    .then(groups => console.log(JSON.stringify(groups, null, 2)))
    .catch(err => { console.error(err.message); process.exitCode = 1; });
}

// tool_test_builder.py reads the unit keys so it never writes a unit this table lacks.
module.exports = { score, report, units };
