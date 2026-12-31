/**
 * deckhand_status: tests specific to this tool. Shared checks run in mcp-server.test.js.
 */
const fs = require('fs');
const os = require('os');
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

const builder = () => require('../../scripts/mcp/build-deckhand-status');
const readPicture = () => JSON.parse(fs.readFileSync(SNAPSHOT, 'utf8'));
// A release history that dates every tool as the committed picture does, so checks run the same in a shallow clone.
const historyOf = picture => ({
  ref: 'test',
  head_utc: picture.live_utc,
  added: new Map(picture.live.filter(r => r[1]).map(([name, since]) => [TOOLS.find(t => t.name === name).source, since])),
});

describe('deckhand_status', () => {
  const tool = TOOLS.find(t => t.name === 'deckhand_status');
  const { call } = server();
  const envelope = () => call('deckhand_status', {}).structuredContent;

  test('lists every tool of this release as live, with its method reference, edition basis, parity count and date', () => {
    const { result, warnings } = envelope();
    expect(result.live.map(t => t.tool).sort()).toEqual(TOOLS.map(t => t.name).sort());
    const totals = parityTotals();
    for (const row of result.live) {
      expect(typeof row.method_reference).toBe('string');
      expect(row).toHaveProperty('edition_basis');
      if (row.tool in totals) expect(row.parity).toEqual({ pass: totals[row.tool], total_cases: totals[row.tool] });
      else expect(row.parity).toBeNull();
      if (row.live_since !== null) expect(row.live_since <= result.live_utc.slice(0, 10)).toBe(true);
    }
    expect(warnings.join(' ')).not.toMatch(/newer than the picture/);
    const burst = result.live.find(t => t.tool === 'pipe_burst');
    expect(burst.engine_module).toBe('digitalmodel.subsea');
    expect(burst.live_since).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  test('says the date of the picture first, and counts live tools from the registry', () => {
    const { result } = envelope();
    expect(Object.keys(result).slice(0, 2)).toEqual(['live_utc', 'snapshot_utc']);
    expect(result.live_utc).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}Z$/);
    expect(result.snapshot_utc).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}Z$/);
    expect(result.counts.live.now).toBe(TOOLS.length);
    expect(result.counts.live.dated).toBe(result.live.filter(r => r.live_since).length);
    for (const stage of STAGES) {
      const count = result.counts[stage];
      expect(count.now).toBe(result[stage].length);
      expect(count.entered_last_30_days).toBeLessThanOrEqual(count.dated ?? count.now);
      expect(count.entered_last_7_days).toBeLessThanOrEqual(count.entered_last_30_days);
    }
    for (const row of result.in_build) expect(row.issue).toMatch(/^[a-z0-9-]+#\d+$/);
    for (const row of result.promised) expect(row.issue).toMatch(/^digitalmodel#\d+$/);
  });

  test('counts live tools entered in the last 7 days from the dates, before live_utc only', () => {
    const snap = require(SNAPSHOT);
    const at = Date.parse(snap.live_utc.replace('Z', ':00Z'));
    const inWindow = (days, rows = snap.live) => rows.filter(([, since]) => since
      && at - Date.parse(`${since}T00:00Z`) >= 0 && at - Date.parse(`${since}T00:00Z`) < days * 86400000).length;
    const { counts } = envelope().result;
    expect([counts.live.entered_last_7_days, counts.live.entered_last_30_days]).toEqual([inWindow(7), inWindow(30)]);
    const saved = snap.live;
    // A date after live_utc and a missing date are not counted, and the undated tool is named.
    const mutated = saved.map(r => (r[0] === 'pipe_burst' ? [r[0], '2999-01-01', r[2]] : r[0] === 'pipe_collapse' ? [r[0], null, r[2]] : r));
    const dropped = saved.filter(r => ['pipe_burst', 'pipe_collapse'].includes(r[0]));
    expect(inWindow(30, dropped)).toBeGreaterThan(0); // the edit removes counted rows, so the count must fall
    snap.live = mutated;
    try {
      const reply = envelope();
      expect(reply.result.counts.live.entered_last_30_days).toBe(inWindow(30, saved) - inWindow(30, dropped));
      expect(reply.result.counts.live.dated).toBe(saved.length - 1);
      expect(reply.warnings.join(' ')).toMatch(/\bpipe_collapse\b[^:]*: not on main at/);
    } finally {
      snap.live = saved;
    }
  });

  test('a tool newer than the picture is listed with parity and date not established, a warning, and fails the check', () => {
    const snap = require(SNAPSHOT);
    const saved = snap.live;
    snap.live = saved.filter(([name]) => name !== 'pipe_burst');
    try {
      expect(builder().checkSnapshot(snap, { history: null })).toContain('pipe_burst: in the release but not in the picture');
      const reply = call('deckhand_status', { domain: 'subsea' }).structuredContent;
      const burst = reply.result.live.find(t => t.tool === 'pipe_burst');
      expect([burst.parity, burst.live_since]).toEqual([null, null]);
      expect(reply.warnings.join(' ')).toMatch(/\bpipe_burst\b[^:]*: newer than the picture/);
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

  test('the committed picture matches this release, one row per line, under 16 kB', () => {
    const text = fs.readFileSync(SNAPSHOT, 'utf8');
    expect(Buffer.byteLength(text)).toBeLessThan(16384);
    const picture = JSON.parse(text);
    expect(builder().serialise(picture)).toBe(text);
    expect(text.split('\n').filter(line => /^ {4}\["/.test(line)).length)
      .toBe(STAGES.reduce((n, stage) => n + picture[stage].length, 0));
    expect(builder().checkSnapshot(picture)).toEqual([]);
    expect(tool.portedFrom).toEqual([]);
  });

  test('the live rows are the registry joined to the release history and the parity fixtures', () => {
    const picture = readPicture();
    expect(builder().liveRows(historyOf(picture))).toEqual(picture.live);
    // Where the clone has full history, the dates are the ones git gives (a shallow CI clone skips this).
    const history = builder().releaseHistory();
    if (history) {
      for (const [name, since] of picture.live) {
        if (since !== null) expect([name, since]).toEqual([name, history.added.get(TOOLS.find(t => t.name === name).source)]);
      }
    }
  });

  test('the check names a missing or extra tool, a wrong count, a stale parity total and a wrong or missing date', () => {
    const { checkSnapshot } = builder();
    const picture = readPicture();
    const history = historyOf(picture);
    expect(checkSnapshot(picture, { history })).toEqual([]);
    const dropped = { ...picture, live: picture.live.filter(([name]) => name !== 'pipe_burst') };
    expect(checkSnapshot(dropped, { history })).toEqual(expect.arrayContaining([
      `live: ${TOOLS.length - 1} rows in the picture, ${TOOLS.length} tools in the release`,
      'pipe_burst: in the release but not in the picture',
      'fix: node scripts/mcp/build-deckhand-status.js --live',
    ]));
    const extra = { ...picture, live: [...picture.live, ['retired_tool', '2026-12-14', null]] };
    expect(checkSnapshot(extra, { history })).toContain('retired_tool: in the picture but not in the release');
    const edit = (name, change) => ({ ...picture, live: picture.live.map(r => (r[0] === name ? change(r) : r)) });
    expect(checkSnapshot(edit('pipe_burst', r => [r[0], r[1], 1]), { history }).join(' '))
      .toMatch(/pipe_burst: parity total 1 in the picture/);
    expect(checkSnapshot(edit('pipe_burst', r => [r[0], '2026-12-01', r[2]]), { history }).join(' '))
      .toMatch(/pipe_burst: live since 2026-12-01 in the picture, \d{4}-\d{2}-\d{2} in the release history/);
    expect(checkSnapshot(edit('pipe_burst', r => [r[0], null, r[2]]), { history }).join(' '))
      .toMatch(/pipe_burst: no live date in the picture/);
    expect(checkSnapshot(edit('pipe_burst', r => [r[0], '2999-01-01', r[2]]), { history: null }).join(' '))
      .toMatch(/pipe_burst: live_since 2999-01-01 is not a date on or before live_utc/);
    // A tool that reached main after live_utc may stay undated until the next rebuild.
    const later = new Map(history.added);
    later.set(TOOLS.find(t => t.name === 'pipe_burst').source, '2999-01-01');
    expect(checkSnapshot(edit('pipe_burst', r => [r[0], null, r[2]]), { history: { ...history, added: later } })).toEqual([]);
  });

  test('the release build fails when the picture has fallen behind the registry (the 25 Dec picture of 52 tools)', () => {
    const { assertDeckhandStatusCurrent } = require('../../build');
    const picture = readPicture();
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'deckhand-status-'));
    try {
      const stale = path.join(dir, 'stale.json');
      fs.writeFileSync(stale, JSON.stringify({ ...picture, live: picture.live.slice(0, 52) }));
      expect(() => assertDeckhandStatusCurrent(stale))
        .toThrow(`live: 52 rows in the picture, ${TOOLS.length} tools in the release`);
      expect(() => assertDeckhandStatusCurrent()).not.toThrow();
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
