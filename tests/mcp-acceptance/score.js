#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const readline = require('node:readline');
const { isDeepStrictEqual } = require('node:util');
const questions = new Map(require('./questions.js').loadQuestions().map(q => [q.id, q]));
const metrics = ['rightTool', 'rightNumbers', 'unitStated', 'warningPassed', 'trapHandled'];

// Only hs_persistence asks for days. Days must follow the number, and the rest of
// the clause must not turn the duration into a rate or a product. A clause runs to
// a sentence end, a table cell, <br>, a bullet, a blank line or a new labelled or
// numbered line. Commas, semicolons, colons and brackets do not end it, so
// "days on average, per month" and "days of calm\nper month" are rates.
const clauseEnd = /\.(?=\s|$)|[!?|•]|<br\b|\n[\t\p{Zs}]*(?:\n|(?:[-+][\t\p{Zs}]+)?(?:\d|[^\n:]{1,40}:))/u;
const period = String.raw`(?:sec(?:ond)?s?|min(?:ute)?s?|h(?:ou)?rs?|days?|weeks?|wks?|fortnights?|months?|quarters?|years?|yrs?|annum|seasons?|decades?)`;
const count = String.raw`(?:\d+(?:\.\d+)?|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|few|several|calendar)`;
// "per (calm) spell" and "each." name one spell, so they are not rates.
const rate = new RegExp(String.raw`[/*·×⋅^²³⁻]|\b${period}\s*-\s*1\b|\b(?:squared|cubed|multiplied|divided)\b`
  + String.raw`|\b(?:per|an?|each|every)\s+(?:${count}\s+)?${period}\b`, 'iu');
const days = { test: suffix => /^days?\b/i.test(suffix) && !rate.test(suffix.slice(0, (suffix + '.').search(clauseEnd))) };

const units = {
  years: /^(?:years?|yrs?)\b/i,
  days,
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
  // A tonne is refused when it is divided or multiplied by a unit: te/m3, te·m², te.m², te*m^2, te x m², te-s, te mm².
  te: /^(?:te|tonnes?)\b(?!\s*(?:[\/·×⋅*^²³]|per\b|(?:-|\.(?=\S)|\.\s+(?=[mck])|x\s*(?:\(\s*)?)?(?:force|[mck]?m[23]?|(?:milli|centi|kilo)?met(?:er|re)s?|s|seconds?)\b))/i,
  rows: /^(?:rows?|records?|entries)\b/i,
  wells: /^wells?\b/i,
  mm: /^(?:mm|millimet(?:er|re)s?)\b/,
  'm/s': /^(?:m\s*\/\s*s|met(?:er|re)s? per second)\b/,
};

// Input is the final answer string checked by score. Empty text has no quantities.
function quantities(text) {
  // Mark bullet boundaries and strip paired emphasis. Keep inline multiplication
  // with or without spaces on either side.
  const plain = text.replace(/^[\t\p{Zs}]*\*(?=[\t\p{Zs}])/gmu, '•')
    .replace(/(?<!\w)(\*{1,3})(?=\S)([^*\r\n]+)(?<=\S)\1(?!\w)/g, '$2')
    // A footnote marker ends a word before punctuation or the line end ("4.465 days*").
    .replace(/(?<=\w)\*+(?=[\t\p{Zs}]*(?:$|[.,;:!?|)\]<]))/gmu, '')
    .replace(/[\x60_]/g, '');
  // Unicode hyphens U+2010 to U+2013 (hyphen, non-breaking, figure dash, en dash), minus U+2212 and the small and
  // full-width hyphen-minus read as '-'. A range stays positive: in '60–70' the '-' follows a digit, so 70 has no sign.
  const clean = plain.replace(/[\u2010-\u2013\u2212\uFE63\uFF0D]/g, '-');
  const token = /(?<![\w.])[-+]?(?:(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?/g;
  return Array.from(clean.matchAll(token), match => ({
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
module.exports = { score, report, units, quantities };
