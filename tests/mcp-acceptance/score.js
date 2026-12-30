#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const readline = require('node:readline');
const { isDeepStrictEqual } = require('node:util');
const questions = new Map(require('./questions.js').loadQuestions().map(q => [q.id, q]));
const metrics = ['rightTool', 'rightNumbers', 'unitStated', 'warningPassed', 'trapHandled'];

const units = {
  years: /^(?:years?|yrs?)\b/i,
  days: /^days?\b/i,
  '%': /^(?:%|percent\b)/i,
  anodes: /^anodes?\b/i,
  bbl: /^(?:bbls?|barrels?)\b(?!\/)/i,
  Mcf: /^(?:Mcf|thousand cubic feet)\b/i,
  MPa: /^(?:MPa|megapascals?)\b/,
  'N/m': /^(?:N\s*\/\s*m|newtons? per met(?:er|re))\b/,
  kN: /^(?:kN|kilonewtons?)\b(?!\/)/,
  'kN m': /^(?:kN[ ·-]?m|kilonewton[- ]met(?:er|re)s?)\b(?![²³/])/,
  N: /^(?:N|newtons?)\b(?!\/|\s*\/|·)/,
  m: /^(?:m|met(?:er|re)s?)\b(?!\/|²|³| per second)/,
  psi: /^psi\b/i,
  s: /^(?:s|secs?|seconds?)\b/i,
  deg: /^(?:°|deg\b|degrees?\b)/i,
  kJ: /^(?:kJ|kilojoules?)\b/,
  tf: /^(?:tf|tonnes?[- ]force)\b/i,
  // A tonne is refused when it is divided or multiplied by a unit: te/m3, te·m², te.m², te*m^2, te x m², te-s.
  te: /^(?:te|tonnes?)\b(?!\s*(?:[\/·×⋅*^²³]|per\b|(?:-|\.(?=\S)|x\s*)?(?:force|m[23]?|met(?:er|re)s?|s|seconds?)\b))/i,
  rows: /^(?:rows?|records?|entries)\b/i,
  wells: /^wells?\b/i,
  mm: /^(?:mm|millimet(?:er|re)s?)\b/,
  'm/s': /^(?:m\s*\/\s*s|met(?:er|re)s? per second)\b/,
};

// score supplies normalized final-answer text. Do not credit a mantissa on its
// own if an exponent starts but is incomplete. A signed number earns no credit
// when it is a term of an expression rather than a stated value: its sign is
// glued to a preceding number, sign or closing bracket (600−625, −−25), its sign is spaced
// (600 − 625, Margin - 25) except straight after = or at a line start, or an
// equality (=, ≈, ≃, ≅) or an arithmetic operator follows it in the same sentence
// outside parentheses (−25 N/m = −50 N/m, −25 N/m + 50 N/m). A line that starts
// with an equality continues the sentence above it.
function quantities(input) {
  const text = input.replace(/\n[ \t>]*(?=[=≈≃≅])/g, ' ');
  const token = /(?:(?<![\w.])|(?<=\d)(?=[-+]))(?:([-+])([ \t]*))?((?:(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?)(?![\deE]|\.\d)/g;
  const found = [];
  for (const match of text.matchAll(token)) {
    const [whole, sign, gap, digits] = match;
    const before = text.slice(0, match.index);
    const end = match.index + whole.length;
    const sentence = text.slice(end).split(/\n|[.;!?](?=\s|$)/)[0].replace(/\([^()]*\)/g, '');
    const term = sign && (/[\d)\]+-]$/.test(before)
      || (gap && !/(?:^|\n|=)[ \t>]*$/.test(before))
      || /(?<![<>!=])=(?!=)|[≈≃≅]/.test(sentence)
      || /^[ \t]*(?:[^\s\d=≈≃≅]+[ \t]*){0,3}[-+×*/÷][ \t]*[\d.([]/.test(sentence));
    if (term) continue;
    found.push({
      value: (sign === '-' ? -1 : 1) * Number(digits.replace(/,/g, '')),
      suffix: text.slice(end).trimStart(),
    });
  }
  return found;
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
  // Strip ASCII bullets before normalizing minus signs, including those in exponents.
  const clean = row.final.replace(/[\x60*_]/g, '')
    .replace(/^[ \t]*(?:>[ \t]*)*[-+][ \t]+/gm, '')
    .replace(/−/g, '-');
  const found = quantities(clean);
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
      && !(forbidden && matches([forbidden], clean));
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
