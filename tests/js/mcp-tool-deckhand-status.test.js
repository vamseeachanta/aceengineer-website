/**
 * deckhand_status: tests specific to this tool. Shared checks run in mcp-server.test.js.
 */
const fs = require('fs');
const path = require('path');
const { server, TOOLS, ROOT } = require('./mcp-tools/_helpers');
const { loadToolDir } = require('../parity/fixture');

const SNAPSHOT = path.join(ROOT, 'mcp-server', 'data', 'deckhand_status.json');
const STAGES = ['live', 'in_proof', 'in_build', 'promised'];

// Expected parity totals, read straight from the parity fixtures and not through the tool.
function parityTotals() {
  const digitalmodel = loadToolDir(path.join(ROOT, 'tests', 'parity', 'mcp-parity'));
  const worldenergydata = require('../parity/mcp-parity-worldenergydata.json');
  const totals = {};
  for (const [tool, entry] of Object.entries(digitalmodel.tools)) totals[tool] = entry.cases.length;
  for (const [tool, entry] of Object.entries(worldenergydata.tools)) totals[tool] = entry.cases.length;
  return totals;
}

describe('deckhand_status', () => {
  const tool = TOOLS.find(t => t.name === 'deckhand_status');
  const { call } = server();
  const envelope = () => call('deckhand_status', {}).structuredContent;

  test('lists every tool of this release as live, with its method reference, edition basis and parity count', () => {
    const { result } = envelope();
    expect(result.live.map(t => t.tool).sort()).toEqual(TOOLS.map(t => t.name).sort());
    const totals = parityTotals();
    const inSnapshot = new Set(JSON.parse(fs.readFileSync(SNAPSHOT, 'utf8')).live.map(([name]) => name));
    for (const row of result.live) {
      expect(typeof row.method_reference).toBe('string');
      expect(row).toHaveProperty('edition_basis');
      // A tool newer than the snapshot has no parity or date here; the release check (--strict) rebuilds it.
      if (!inSnapshot.has(row.tool)) expect([row.tool, row.parity, row.live_since]).toEqual([row.tool, null, null]);
      else if (row.tool in totals) expect(row.parity).toEqual({ pass: totals[row.tool], total_cases: totals[row.tool] });
      else expect(row.parity).toBeNull();
    }
    const burst = result.live.find(t => t.tool === 'pipe_burst');
    expect(burst.engine_module).toBe('digitalmodel.subsea');
    expect(burst.live_since).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  test('counts each stage, with entries in the last 7 and 30 days, and cites the snapshot time', () => {
    const { result } = envelope();
    expect(result.snapshot_utc).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}Z$/);
    for (const stage of STAGES) {
      const count = result.counts[stage];
      expect(count.now).toBe(result[stage].length);
      expect(count.entered_last_30_days).toBeLessThanOrEqual(count.now);
      expect(count.entered_last_7_days).toBeLessThanOrEqual(count.entered_last_30_days);
    }
    for (const row of result.in_build) expect(row.issue).toMatch(/^[a-z0-9-]+#\d+$/);
    for (const row of result.promised) expect(row.issue).toMatch(/^digitalmodel#\d+$/);
  });

  test('a tool newer than the snapshot is listed with parity and date not established, and a warning', () => {
    const { checkSnapshot } = require('../../scripts/mcp/build-deckhand-status');
    const snap = require(SNAPSHOT);
    const saved = snap.live;
    snap.live = saved.filter(([name]) => name !== 'pipe_burst');
    try {
      expect(checkSnapshot(snap)).toEqual([]);
      const reply = call('deckhand_status', { domain: 'subsea' }).structuredContent;
      const burst = reply.result.live.find(t => t.tool === 'pipe_burst');
      expect([burst.parity, burst.live_since]).toEqual([null, null]);
      expect(reply.warnings.join(' ')).toMatch(/\bpipe_burst\b[^:]*: newer than the snapshot/);
    } finally {
      snap.live = saved;
    }
  });

  test('says the call allowance is not counted yet', () => {
    expect(envelope().result.allowance).toBe('not counted yet');
  });

  test('a domain filter keeps only the live tools of that engine module', () => {
    const { result } = call('deckhand_status', { domain: 'geotechnical' }).structuredContent;
    expect(result.live.length).toBeGreaterThan(0);
    for (const row of result.live) expect(row.engine_module).toBe('digitalmodel.geotechnical');
    expect(result.domain).toBe('geotechnical');
  });

  test('the snapshot is under 4 kB and matches this release', () => {
    expect(fs.statSync(SNAPSHOT).size).toBeLessThan(4096);
    const { checkSnapshot } = require('../../scripts/mcp/build-deckhand-status');
    expect(checkSnapshot(JSON.parse(fs.readFileSync(SNAPSHOT, 'utf8')))).toEqual([]);
    expect(tool.portedFrom).toEqual([]);
  });

  test('the release check names a tool that is missing; any check names a parity total out of date', () => {
    const { checkSnapshot } = require('../../scripts/mcp/build-deckhand-status');
    const snapshot = JSON.parse(fs.readFileSync(SNAPSHOT, 'utf8'));
    const dropped = { ...snapshot, live: snapshot.live.filter(([name]) => name !== 'pipe_burst') };
    expect(checkSnapshot(dropped)).toEqual([]);
    expect(checkSnapshot(dropped, { strict: true })).toContain('pipe_burst: in the release but not in the snapshot');
    const stale = { ...snapshot, live: snapshot.live.map(r => (r[0] === 'pipe_burst' ? [r[0], r[1], 1] : r)) };
    expect(checkSnapshot(stale).join(' ')).toMatch(/pipe_burst: parity total 1 in the snapshot/);
  });
});
