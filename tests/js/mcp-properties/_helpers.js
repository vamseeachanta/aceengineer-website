'use strict';

// Shared random draws and comparisons for the property specs in this directory.
// Each file <tool>.js exports one spec, read by tests/js/mcp-properties.test.js:
//   cases(r): a valid input drawn at random; refusals are allowed and skipped.
//   dirs: input -> list of '+field' (must not fall when the input rises) or '-field' (must not rise).
//         'v+field' / 'v-field' for a verdict: rising input must not turn it from pass to fail ('v+')
//         or from fail to pass ('v-'). A verdict withheld for a unit check is not compared.
//   step: how a directional input is raised; default x * 1.15 (x + 0.05 when x is 0).
//   scale: [{ by: { input: factor }, expect: { field: factor } }].
//   paths: functions given (args) that return a perturbed copy and a check of the two results.
// A tool that looks data up rather than calculates exports { lookup: '<why, and which tests cover it>' }.

const { TOOLS } = require('../../../mcp-server/server');

const uniform = (r, lo, hi) => lo + r() * (hi - lo);
const logUniform = (r, lo, hi) => lo * Math.exp(r() * Math.log(hi / lo));
const pick = (r, list) => list[Math.floor(r() * list.length)];

const get = (object, field) => field.split('.').reduce((value, key) => (value == null ? value : value[key]), object);
const TOL = 1e-9;
const notBelow = (after, before) => after >= before - TOL * Math.max(1, Math.abs(before));
const notAbove = (after, before) => after <= before + TOL * Math.max(1, Math.abs(before));
const close = (a, b, rel = 1e-9) => Math.abs(a - b) <= rel * Math.max(Math.abs(a), Math.abs(b), 1e-300);
const toolNamed = name => TOOLS.find(t => t.name === name);

module.exports = { TOOLS, uniform, logUniform, pick, get, TOL, notBelow, notAbove, close, toolNamed };
