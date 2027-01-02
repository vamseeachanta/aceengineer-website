'use strict';

// Golden reference cases, one file per tool in mcp-golden/<tool>.json, assembled
// into the single fixture shape { about, ..., notice, cases, review_basis } in the
// server's tool order. Golden values come from digitalmodel or a hand
// calculation, never from the tool.

const fs = require('fs');
const path = require('path');

const DIR = path.join(__dirname, 'mcp-golden');
const HEADER = '_fixture.json';

function loadGolden(dir = DIR) {
  const read = file => JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'));
  const { loadTools } = require('../../../mcp-server/catalog');
  const order = new Map(loadTools().map((tool, i) => [tool.name, i]));
  const entries = fs.readdirSync(dir).filter(f => f.endsWith('.json') && f !== HEADER).map(read);
  for (const entry of entries) {
    if (!fs.existsSync(path.join(dir, `${entry.tool}.json`))) throw new Error(`mcp-golden: file name differs from tool ${entry.tool}`);
  }
  entries.sort((a, b) => (order.get(a.tool) ?? Infinity) - (order.get(b.tool) ?? Infinity) || a.tool.localeCompare(b.tool));
  // Pages show the stored example. Server, stdio and smoke clients call the
  // actual release, so compare status with independent registry expectations.
  const storedCases = entries.flatMap(entry => entry.cases.map(c => ({ tool: entry.tool, ...c })));
  const cases = storedCases.map(c => {
    if (c.tool !== 'deckhand_status' || !c.outcome) return c;
    const { expectedStatus } = require('./deckhand-release');
    const result = expectedStatus(c.arguments);
    const pending = result.live.filter(row => row.live_since === 'date not recorded').map(row => row.tool);
    const warnings = pending.length
      ? [`${pending.join(', ')}: date not recorded, so not counted in entered_last_7_days or entered_last_30_days.`] : [];
    return { ...c, label: `Release registry (${c.arguments.domain})`,
      outcome: { ...c.outcome, result, warnings } };
  });
  return {
    ...read(HEADER),
    storedCases, cases,
    review_basis: Object.fromEntries(entries.map(entry => [entry.tool, entry.review_basis])),
  };
}

module.exports = loadGolden();
module.exports.loadGolden = loadGolden;
module.exports.DIR = DIR;
