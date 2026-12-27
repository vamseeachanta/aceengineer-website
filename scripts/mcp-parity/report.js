#!/usr/bin/env node
'use strict';

// Prints the MCP parity result per tool: values compared, values over tolerance and
// the largest relative difference with its output. Exit code is 0; the test decides.
//   node scripts/mcp-parity/report.js [--all]   (--all lists every value over tolerance)

const { runParity } = require('../../tests/parity/compare');
const { loadToolDir } = require('../../tests/parity/fixture');

const fixture = loadToolDir(require('node:path').join(__dirname, '..', '..', 'tests', 'parity', 'mcp-parity'));

const { rows, refused } = runParity(fixture);
const all = process.argv.includes('--all');
const fmt = x => (typeof x === 'number' ? Number(x.toPrecision(8)) : JSON.stringify(x));

const commits = [...new Set(Object.values(fixture.tools).map(t => `${t.digitalmodel.commit} (generated ${t.digitalmodel.generated})`))];
console.log(`digitalmodel ${commits.join(', ')}`);
console.log('| Tool | Cases | Values | Over tolerance | Cases with drift | Largest relative difference |');
console.log('|---|---|---|---|---|---|');
for (const tool of Object.keys(fixture.tools)) {
  const mine = rows.filter(r => r.tool === tool);
  const bad = mine.filter(r => r.diff);
  const cases = new Set(mine.map(r => r.label)).size;
  const badCases = new Set(bad.map(r => r.label)).size;
  const worst = mine.reduce((w, r) => {
    // Relative error is undefined at zero closure. Residuals still count in bad.
    if (r.residual) return w;
    const rel = r.diff ? r.diff.rel : (typeof r.node === 'number' && typeof r.python === 'number'
      ? Math.abs(r.node - r.python) / (Math.max(Math.abs(r.node), Math.abs(r.python)) || 1) : 0);
    return rel > w.rel ? { rel, r } : w;
  }, { rel: 0, r: null });
  const where = worst.r ? ` (${worst.r.path}: node ${fmt(worst.r.node)}, python ${fmt(worst.r.python)})` : '';
  const rel = Number.isFinite(worst.rel) ? worst.rel.toExponential(2) : 'mismatch';
  console.log(`| ${tool} | ${cases} | ${mine.length} | ${bad.length} | ${badCases} | ${rel}${where} |`);
}
if (refused.length) console.log('\nRefused by Node:', refused);
if (all) {
  for (const r of rows.filter(x => x.diff)) {
    const rel = Number.isFinite(r.diff.rel) ? r.diff.rel.toExponential(2) : 'mismatch';
    const error = r.residual ? `abs ${fmt(r.diff.abs)}` : `rel ${rel}`;
    console.log(`${r.tool} | ${r.label} | ${r.path} | node ${fmt(r.node)} | reference ${fmt(r.python)} | ${error}`);
  }
}
