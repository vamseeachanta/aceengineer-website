'use strict';

// Run in a separate Node test process. Released tools still require main in mcp-parity.test.js.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');

process.env.MCP_DRAFT_TOOLS = '1';
const { TOOLS } = require('../../mcp-server/server');
const { runParity, FIXTURE, pattern } = require('./compare');
const casesDir = path.join(__dirname, '../../scripts/mcp-parity/cases/drafts');
const drafts = TOOLS.filter(t => t.source.startsWith('mcp-server/drafts/'));

test('each draft has a separate parity fixture', () => {
  const names = drafts.map(t => t.name + '.json').sort();
  for (const dir of [casesDir, path.join(FIXTURE, 'drafts')]) {
    assert.deepEqual(fs.readdirSync(dir).filter(f => f.endsWith('.json')).sort(), names);
  }
});

for (const tool of drafts) {
  const entry = require(path.join(FIXTURE, 'drafts', tool.name + '.json'));
  const cases = require(path.join(casesDir, tool.name + '.json'));
  test(`draft ${tool.name} matches digitalmodel ${entry.digitalmodel.commit.slice(0, 12)}`, () => {
    assert.match(entry.digitalmodel.commit, /^[a-f0-9]{40}$/);
    assert.equal(entry.tool, tool.name);
    assert.deepEqual(entry.ported_from, tool.portedFrom);
    assert.deepEqual(entry.outputs, cases.outputs);
    assert.ok(entry.cases.length >= 4);
    assert.deepEqual(entry.cases.map(({ expected, ...c }) => c), cases.cases);
    for (const c of entry.cases) {
      // One tolerance per quantity covers all indexed rows, as in runParity.
      const paths = new Set(Object.keys(c.expected).map(pattern));
      assert.deepEqual([...paths].sort(), Object.keys(entry.outputs).sort());
    }
    const { rows, refused } = runParity({ tools: { [tool.name]: entry }, known_drift: {} });
    assert.deepEqual(refused, []);
    assert.ok(rows.length > 0);
    assert.deepEqual(rows.filter(r => r.diff), []);
  });
}
