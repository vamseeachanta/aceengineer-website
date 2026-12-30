'use strict';

// Report entries of tools added after the calculation report (#457), one file per tool:
// scripts/mcp/report-tools/<tool>.js, so a new tool edits no shared report table (PRO-153).
// Read by report-labels.js, report-plots.js and report-answer.js. Files starting with `_` are not tools.
const fs = require('fs');
const path = require('path');

const DIR = path.join(__dirname, 'report-tools');

let cache;
function reportToolFiles() {
  if (!cache) {
    cache = Object.fromEntries(fs.readdirSync(DIR).filter(f => f.endsWith('.js') && !f.startsWith('_'))
      .sort().map(f => [f.slice(0, -3), require(path.join(DIR, f))]));
  }
  return cache;
}

module.exports = { DIR, reportToolFiles };
