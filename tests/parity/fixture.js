'use strict';

// Assembles a per-tool fixture directory into one object:
//   <dir>/_fixture.json   shared header (about, not_compared, known_drift, ...)
//   <dir>/<tool>.json     one tool: { tool, ...entry }, with optional not_compared and known_drift
// Used for the parity expected values (tests/parity/mcp-parity/) and the parity
// case inputs (scripts/mcp-parity/cases/). One file per tool keeps tool pull
// requests from editing a shared file.

const fs = require('node:fs');
const path = require('node:path');

const HEADER = '_fixture.json';

function loadToolDir(dir) {
  const read = file => JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'));
  const doc = { not_compared: {}, known_drift: {}, ...read(HEADER), tools: {} };
  doc.not_compared = { ...doc.not_compared };
  doc.known_drift = { ...doc.known_drift };
  const files = fs.readdirSync(dir).filter(f => f.endsWith('.json') && f !== HEADER).sort();
  for (const file of files) {
    const { tool, not_compared: notCompared, known_drift: knownDrift, ...entry } = read(file);
    if (`${tool}.json` !== file) throw new Error(`${path.join(dir, file)} names tool ${tool}`);
    if (notCompared) doc.not_compared[tool] = notCompared;
    if (knownDrift) doc.known_drift[tool] = knownDrift;
    if (entry.cases) doc.tools[tool] = entry;
  }
  return doc;
}

module.exports = { loadToolDir, HEADER };
