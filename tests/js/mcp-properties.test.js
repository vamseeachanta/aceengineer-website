'use strict';

// Property checks for every calculation tool of the MCP server (issue #425, job PRO-88).
// The fixed examples check single points; these checks look for wrong answers between them:
// 1. direction: a larger load must not lower a utilisation or raise a capacity, a stronger
//    section must not lower a capacity; each true exception is written next to its tool;
// 2. scaling: results that must scale with length, mass, density or load do so;
// 3. units: where one result is given in two units, both say the same;
// 4. edges: zero and the schema limits give a result or a refusal, never an unexplained
//    failure, and a value just outside a limit is refused;
// 5. the verdict, its utilisation and its warnings agree.
// Cases are drawn with a fixed seed, at most 200 for each tool. Every call goes through the
// JSON-RPC handler, so schema checks, cross checks and unit checks all apply.

const fs = require('fs');
const path = require('path');
const { createHandler, TOOLS } = require('../../mcp-server/server');
const { CHECK_UNITS, WITHHELD_WARNING } = require('../../mcp-server/unit-check');
const { get, notBelow, notAbove, close } = require('./mcp-properties/_helpers');

let tick = 0;
// A clock that moves a minute per request keeps the rate window out of the way.
const handle = createHandler({ env: {}, clock: () => (tick += 61000) });

function call(name, args) {
  const reply = handle({
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }),
  });
  const result = JSON.parse(reply.body).result;
  if (result.isError) return { error: result.content[0].text };
  return { envelope: result.structuredContent, result: result.structuredContent.result };
}

/** Deterministic generator (mulberry32). */
function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/*
 * One spec per tool in tests/js/mcp-properties/<tool>.js; the format is in its _helpers.js.
 * A tool that looks data up rather than calculates says so with `lookup`; its own test files cover it.
 */
const SPEC_DIR = path.join(__dirname, 'mcp-properties');
const SPECS = Object.fromEntries(fs.readdirSync(SPEC_DIR).filter(f => f.endsWith('.js') && !f.startsWith('_')).sort()
  .map(f => [f.slice(0, -3), require(path.join(SPEC_DIR, f))]));
const CALCULATION_TOOLS = TOOLS.filter(t => SPECS[t.name] && !SPECS[t.name].lookup);
const MAX_CASES = 200;
const CASES = 200;

function raise(spec, input, value) {
  const step = spec.step && spec.step[input];
  if (step) return step(value);
  return value === 0 ? 0.05 : value * 1.15;
}

function verdictOf(tool, field, result) {
  const value = result[field];
  if (value === CHECK_UNITS || value === null || value === undefined) return null;
  const rule = (tool.verdicts || []).find(v => v.field === field);
  if (rule) return value === rule.pass;
  return value === true;
}

/** Runs one tool's spec; returns a list of defects as text and the number of comparisons made. */
function runSpec(tool, spec) {
  const r = seeded(425);
  const defects = [];
  let compared = 0;
  let evaluated = 0;
  for (let i = 0; i < CASES && evaluated < MAX_CASES; i += 1) {
    const args = spec.cases(r);
    const base = call(tool.name, args);
    if (base.error) continue;
    evaluated += 1;
    for (const [input, fields] of Object.entries(spec.dirs || {})) {
      if (typeof args[input] !== 'number') continue;
      const moved = call(tool.name, { ...args, [input]: raise(spec, input, args[input]) });
      if (moved.error) continue;
      for (const entry of fields) {
        const verdict = entry.startsWith('v');
        const sign = verdict ? entry[1] : entry[0];
        const field = entry.slice(verdict ? 2 : 1);
        if (verdict) {
          const before = verdictOf(tool, field, base.result);
          const after = verdictOf(tool, field, moved.result);
          if (before === null || after === null) continue;
          compared += 1;
          if (sign === '+' && before && !after) defects.push(`${input} up turned ${field} from pass to fail: ${JSON.stringify(args)}`);
          if (sign === '-' && !before && after) defects.push(`${input} up turned ${field} from fail to pass: ${JSON.stringify(args)}`);
          continue;
        }
        const a = get(base.result, field);
        const b = get(moved.result, field);
        if (typeof a !== 'number' || typeof b !== 'number') continue;
        compared += 1;
        if (sign === '+' ? !notBelow(b, a) : !notAbove(b, a)) defects.push(`${input} up moved ${field} ${a} -> ${b}: ${JSON.stringify(args)}`);
      }
    }
    for (const { by, expect: want, rel = 1e-9, abs = 0 } of spec.scale || []) {
      const scaled = { ...args };
      for (const [input, factor] of Object.entries(by)) if (typeof scaled[input] === 'number') scaled[input] *= factor;
      const moved = call(tool.name, scaled);
      if (moved.error) continue;
      for (const [field, factor] of Object.entries(want)) {
        const a = get(base.result, field);
        const b = get(moved.result, field);
        if (typeof a !== 'number') continue;
        compared += 1;
        if (!close(b, a * factor, rel) && !(Math.abs(b - a * factor) <= abs)) defects.push(`scaling ${JSON.stringify(by)} gave ${field} ${a} -> ${b}, expected x${factor}`);
      }
    }
    for (const path of spec.paths || []) {
      const { args: next, check } = path(args);
      const moved = call(tool.name, next);
      if (moved.error) continue;
      compared += 1;
      if (!check(base.result, moved.result)) defects.push(`path check failed: ${JSON.stringify(args)}`);
    }
    for (const units of spec.units || []) {
      for (const [a, b] of units(base.result)) {
        compared += 1;
        if (!close(a, b, 1e-12)) defects.push(`unit pair ${a} and ${b} differ: ${JSON.stringify(args)}`);
      }
    }
    consistency(tool, base, args, defects);
  }
  return { defects, compared, evaluated };
}

/** Rule 5: a verdict agrees with its utilisation, a withheld verdict says so, and a result has its method. */
function consistency(tool, outcome, args, defects) {
  const { result, envelope } = outcome;
  if (!envelope.method.description || !envelope.method.references.length) defects.push(`no method or reference: ${JSON.stringify(args)}`);
  const withheld = (tool.verdicts || []).some(v => result[v.field] === CHECK_UNITS || result[v.field] === null);
  if (withheld && !envelope.warnings.includes(WITHHELD_WARNING)) defects.push(`verdict withheld without its warning: ${JSON.stringify(args)}`);
  for (const [verdict, utilisation] of [['pass_fail', 'utilisation'], ['bending_pass_fail', 'bending_utilisation'], ['adequate', 'utilisation'], ['towline_strong_enough', 'towline_utilisation']]) {
    if (!(verdict in result) || typeof result[utilisation] !== 'number') continue;
    const passed = verdictOf(tool, verdict, result);
    if (passed === null) continue;
    const within = result[utilisation] <= 1 + 1e-9;
    if (passed && !within) defects.push(`${verdict} passes at ${utilisation} ${result[utilisation]}: ${JSON.stringify(args)}`);
    if (!passed && within && verdict !== 'pass_fail') defects.push(`${verdict} fails at ${utilisation} ${result[utilisation]}: ${JSON.stringify(args)}`);
  }
}

describe('MCP calculation tools: properties between the fixed examples', () => {
  test('every tool has a property spec or a stated lookup, and every spec file names a tool', () => {
    expect(TOOLS.map(t => t.name).filter(name => !SPECS[name])).toEqual([]);
    expect(Object.keys(SPECS).filter(name => !TOOLS.some(t => t.name === name))).toEqual([]);
    for (const [name, spec] of Object.entries(SPECS)) {
      if (spec.lookup) expect([name, typeof spec.lookup, Object.keys(spec)]).toEqual([name, 'string', ['lookup']]);
      else expect([name, typeof spec.cases]).toEqual([name, 'function']);
    }
  });

  test.each(CALCULATION_TOOLS.map(t => [t.name, t]))('%s: direction, scaling, units and verdicts', (name, tool) => {
    const { defects, compared, evaluated } = runSpec(tool, SPECS[name]);
    expect(defects.slice(0, 5)).toEqual([]);
    // The draw must reach the method: a spec whose cases are all refused would prove nothing.
    expect(evaluated).toBeGreaterThanOrEqual(15);
    expect(compared).toBeGreaterThan(0);
  });

  test.each(CALCULATION_TOOLS.map(t => [t.name, t]))('%s: zero and the schema limits give a result or a refusal; beyond them a refusal', (name, tool) => {
    const problems = [];
    for (const [field, schema] of Object.entries(tool.inputSchema.properties)) {
      const types = [].concat(schema.type || []);
      if (!types.includes('number') && !types.includes('integer')) continue;
      const nudge = v => Math.max(1e-6 * Math.abs(v), 1e-9);
      const inside = [0];
      const outside = [];
      if (schema.minimum !== undefined) { inside.push(schema.minimum); outside.push(schema.minimum - nudge(schema.minimum)); }
      if (schema.exclusiveMinimum !== undefined) outside.push(schema.exclusiveMinimum);
      if (schema.maximum !== undefined) { inside.push(schema.maximum); outside.push(schema.maximum + nudge(schema.maximum)); }
      if (schema.exclusiveMaximum !== undefined) outside.push(schema.exclusiveMaximum);
      for (const value of inside) {
        const out = call(name, { ...tool.example, [field]: value });
        if (out.error && !out.error.startsWith('Input refused')) problems.push(`${field}=${value}: ${out.error}`);
      }
      for (const value of outside) {
        const out = call(name, { ...tool.example, [field]: value });
        if (!out.error) problems.push(`${field}=${value} is outside the schema but gave a result`);
      }
    }
    expect(problems).toEqual([]);
  });
});
