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
  const folders = dir === DIR && process.env.MCP_DRAFT_TOOLS === '1' ? ['', 'drafts'] : [''];
  const entries = [];
  for (const folder of folders) {
    for (const file of fs.readdirSync(path.join(dir, folder))) {
      if (!file.endsWith('.json') || file === HEADER) continue;
      const entry = read(path.join(folder, file));
      if (file !== `${entry.tool}.json`) throw new Error(`mcp-golden: file name differs from tool ${entry.tool}`);
      entries.push(entry);
    }
  }
  entries.sort((a, b) => (order.get(a.tool) ?? Infinity) - (order.get(b.tool) ?? Infinity) || a.tool.localeCompare(b.tool));
  return {
    ...read(HEADER),
    cases: entries.flatMap(entry => entry.cases.map(c => ({ tool: entry.tool, ...c }))),
    review_basis: Object.fromEntries(entries.map(entry => [entry.tool, entry.review_basis])),
  };
}

module.exports = loadGolden();
module.exports.loadGolden = loadGolden;
module.exports.DIR = DIR;
