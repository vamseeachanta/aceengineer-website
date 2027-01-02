/**
 * deckhand_status: tests specific to this tool. Shared checks run in mcp-server.test.js.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { server, TOOLS, ROOT } = require('./mcp-tools/_helpers');
const { expectedStatus, parityTotals } = require('./fixtures/deckhand-release');
const catalog = require('../../mcp-server/catalog');
const picture = require('../../mcp-server/deckhand-picture');
const { encodeSnapshot, decodeSnapshot } = require('../../mcp-server/status-snapshot');
const maker = require('../../scripts/mcp/deckhand-picture');

const SNAPSHOT = path.join(ROOT, 'mcp-server', 'data', 'deckhand_status.json');
const STAGES = ['live', 'in_proof', 'in_build', 'promised'];

const builder = () => require('../../scripts/mcp/build-deckhand-status');
const dates = () => picture.readDates();
// A tool added to the registry by a pull request: no date recorded, no parity fixture.
const FAKE = {
  name: 'fake_new_tool',
  source: 'mcp-server/tools/fake-new-tool.js',
  portedFrom: ['digitalmodel.subsea.fake.fake_new_tool'],
  example: {},
  compute: () => ({ references: ['Fake reference'] }),
};
const withFake = () => jest.spyOn(catalog, 'loadTools').mockReturnValue([...TOOLS, FAKE]);
const tmp = () => fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'deckhand-status-'));

describe('deckhand_status', () => {
  const tool = TOOLS.find(t => t.name === 'deckhand_status');
  const { call } = server();
  const envelope = () => call('deckhand_status', {}).structuredContent;
  afterEach(() => jest.restoreAllMocks());

  test('the stored examples match the fixed registry, including both pull requests for one tool', () => {
    const { withExampleRegistry } = require('./fixtures/deckhand-status');
    const { cases } = require('./fixtures/mcp-golden/deckhand_status.json');
    const { checkCase } = require('../../scripts/mcp-live-check');
    withExampleRegistry(() => {
      for (const c of cases) {
        const reply = call('deckhand_status', c.arguments);
        expect(checkCase(reply, { ...c, tool: 'deckhand_status' })).toEqual([]);
      }
    });
    expect(catalog.loadTools().map(t => t.name)).toEqual(TOOLS.map(t => t.name));
  });

  test('lists every tool of this release with its method, edition, fixture coverage and date', () => {
    const { result } = envelope();
    expect(result.live.map(t => t.tool)).toEqual(TOOLS.map(t => t.name));
    expect(result).toEqual(expectedStatus());
    const burst = result.live.find(t => t.tool === 'pipe_burst');
    expect(burst.engine_module).toBe('digitalmodel.subsea');
    expect(burst.live_since).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  test.each([
    ['specialized', 'cad_feature_feasibility_check'],
    ['economics', 'energy_tech_screen'],
    ['process_piping', 'line_sizing'],
    ['well', 'soft_string_torque_drag'],
    ['geotechnical', 'spudcan_stiff_over_soft_zheng_2016'],
  ])('%s reports fixture coverage without inferring passes for %s', (domain, name) => {
    const { result, assumptions } = call('deckhand_status', { domain }).structuredContent;
    const row = result.live.find(r => r.tool === name);
    const { cases } = require(`../parity/mcp-parity/${name}.json`);
    expect(row.parity).toEqual({ pass: null, total_cases: cases.length });
    expect(assumptions.join(' ')).toMatch(/known_drift/);
  });

  test('direct status calls and release expectations refuse invalid filters and argument objects', () => {
    const bad = [true, false, NaN, null, 1, new Int32Array([1]), new Date(), { masked: true },
      { re: 1, im: 2 }, '1 day', '2027-01-01', 'tug ', 'astrology', '', []];
    for (const run of [tool.compute, expectedStatus]) {
      for (const value of bad) {
        expect(() => run({ domain: value })).toThrow();
        expect(() => run(value)).toThrow();
      }
      expect(() => run({ extra: 'tug' })).toThrow();
    }
  });

  test('says the date of the picture first, and counts live tools from the registry', () => {
    const { result } = envelope();
    expect(Object.keys(result).slice(0, 2)).toEqual(['live_utc', 'snapshot_utc']);
    expect(result.live_utc).toBe(dates().dates_utc);
    expect(result.snapshot_utc).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}Z$/);
    expect(result.counts.live.now).toBe(TOOLS.length);
    expect(result.counts.live.dated).toBe(Object.keys(dates().dates).length);
    for (const stage of STAGES) {
      const count = result.counts[stage];
      expect(count.now).toBe(result[stage].length);
      expect(count.entered_last_30_days).toBeLessThanOrEqual(count.dated ?? count.now);
      expect(count.entered_last_7_days).toBeLessThanOrEqual(count.entered_last_30_days);
    }
    for (const row of result.in_build) expect(row.issue).toMatch(/^[a-z0-9-]+#\d+$/);
    for (const row of result.promised) expect(row.issue).toMatch(/^digitalmodel#\d+$/);
  });

  test('live windows exclude future, missing and boundary dates at the recording minute', () => {
    // Keep the 7- and 30-day boundaries fixed as the release date moves.
    const names = ['pipe_burst', 'pipe_collapse', 'line_sizing', 'padeye_check', 'ballast_list_trim', 'surface_pressure_masp'];
    jest.spyOn(catalog, 'loadTools').mockReturnValue(TOOLS.filter(t => names.includes(t.name)));
    const edited = { dates_utc: '2027-01-31T00:00Z', dates: {
      pipe_burst: '2027-02-01', line_sizing: '2027-01-01', padeye_check: '2027-01-24',
      ballast_list_trim: '2027-01-25', surface_pressure_masp: '2027-01-31',
    } };
    const real = picture.loadPicture;
    jest.spyOn(picture, 'loadPicture').mockImplementation(tools => real(tools, { dates: edited, file: path.join(ROOT, 'none.json') }));
    const reply = envelope();
    expect(reply.result.counts.live).toEqual({ now: 6, dated: 5, entered_last_7_days: 2, entered_last_30_days: 3 });
    expect(reply.result.live.find(r => r.tool === 'pipe_collapse').live_since).toBe('date not recorded');
    // Without a built file a checkout still reports fixture coverage.
    const totals = parityTotals();
    expect(reply.result.live.find(r => r.tool === 'pipe_burst').parity)
      .toEqual({ pass: null, total_cases: totals.pipe_burst });
    expect(reply.warnings.join(' ')).not.toMatch(/not in the built picture/);
    expect(reply.warnings.join(' ')).toMatch(/\bpipe_collapse\b[^:]*: date not recorded, so not counted/);
  });

  test('a branch keeps an addition pending until a main commit supplies the date', () => {
    const dir = tmp();
    try {
      withFake();
      // The build makes the picture from the registry: one more row, no date, no parity, and no failure.
      const file = path.join(dir, 'built.json');
      const built = require('../../build').buildDeckhandStatus(file);
      expect(built.live).toHaveLength(TOOLS.length + 1);
      expect(built.live[built.live.length - 1]).toEqual(['fake_new_tool', null, null]);
      expect(JSON.parse(fs.readFileSync(file, 'utf8'))).toEqual(built);
      expect(maker.pictureProblems(built)).toEqual([]);
      // The server answers from the served registry, even with a built file made before the tool was added.
      jest.restoreAllMocks();
      const before = path.join(dir, 'before.json');
      maker.writePicture(before);
      withFake();
      const real = picture.loadPicture;
      jest.spyOn(picture, 'loadPicture').mockImplementation(tools => real(tools, { file: before }));
      const reply = call('deckhand_status', { domain: 'subsea' }).structuredContent;
      const row = reply.result.live.find(t => t.tool === 'fake_new_tool');
      expect(row).toMatchObject({ engine_module: 'digitalmodel.subsea', parity: null, live_since: 'date not recorded' });
      expect(envelope().result.counts.live.now).toBe(TOOLS.length + 1);
      expect(reply.warnings.join(' ')).toMatch(/\bfake_new_tool\b[^:]*: date not recorded/);
      // In a checkout the fixtures cover this release, even when the old file omits a tool.
      expect(reply.warnings.join('\n')).not.toMatch(/^fake_new_tool: not in the built picture/m);
      expect(reply.result.live.find(t => t.tool === 'pipe_burst').parity).not.toBeNull();
      expect(builder().checkReleaseDates(dates())).toEqual([]);
      for (const guess of [dates().dates_utc.slice(0, 10), '2027-01-03']) {
        const guessed = { ...dates(), dates: { ...dates().dates, fake_new_tool: guess } };
        expect(builder().checkReleaseDates(guessed).join(' ')).toMatch(/fake_new_tool.*no addition/);
      }
      // Exercise the history backfill independently of the size or age of this release.
      const history = { ref: 'test', head_utc: '2027-01-02T03:04Z',
        added: new Map([['mcp-server/tools/existing.js', '2027-01-01'], [FAKE.source, '2027-01-02']]),
        addedAt: new Map([['mcp-server/tools/existing.js', '2027-01-01T00:00Z'], [FAKE.source, '2027-01-02T03:04Z']]) };
      const tools = [{ name: 'existing', source: 'mcp-server/tools/existing.js' }, FAKE];
      const beforeDates = { ref: 'test', dates_utc: '2027-01-01T00:00Z', dates: { existing: '2027-01-01' } };
      expect(builder().checkDates(beforeDates, { history, tools })).toEqual([]);
      expect(builder().checkDates(beforeDates, { history, tools, strict: true }).join(' ')).toMatch(/fake_new_tool.*no date/);
      const updated = builder().fillDates(beforeDates, { history, tools });
      expect(updated).toEqual({
        filled: ['fake_new_tool'], missing: [],
        record: { dates_utc: history.head_utc, ref: 'test', dates: { existing: '2027-01-01', fake_new_tool: '2027-01-02' } },
      });
      expect(builder().checkDates(updated.record, { history, tools, strict: true })).toEqual([]);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  test('a pending tug addition appears in release cases and acceptance warnings', () => {
    const tug = { ...FAKE, portedFrom: ['digitalmodel.tug.fake.fake_new_tool'] };
    jest.spyOn(catalog, 'loadTools').mockReturnValue([...TOOLS, tug]);
    const args = { domain: 'tug' };
    const reply = call('deckhand_status', args);
    const { result, warnings } = reply.structuredContent;
    expect(expectedStatus(args)).toEqual(result);
    const { cases } = require('./fixtures/mcp-golden').loadGolden();
    const golden = cases.find(c => c.tool === 'deckhand_status' && c.arguments.domain === 'tug');
    expect(golden.outcome.warnings).toEqual(warnings);
    const q = require('../mcp-acceptance/questions').loadQuestions().find(q => q.id === 'deckhand_status-1');
    expect(q.numbers[0].value).toBe(result.live.length);
    expect(q.warning).toEqual(['date not recorded']);
  });

  test('without main history no plausible release date can pass verification', () => {
    for (const record of [dates(), { ...dates(), dates: { ...dates().dates, pipe_burst: '2026-01-01' } }]) {
      expect(builder().checkDates(record, { history: null }).join(' ')).toMatch(/full.*origin\/main/);
    }
    expect(builder().checkReleaseDates({ ...dates(), ref: 'HEAD' }).join(' ')).toMatch(/origin\/main/);
    expect(builder().checkDates(dates(), { history: { ref: 'test', added: new Map() } }).join(' ')).toMatch(/addition maps/);
  });

  test('invalid source paths, history and date maps cannot look like pending tools', () => {
    const record = { ref: 'test', dates_utc: '2027-01-01T00:00Z', dates: {} };
    const history = { ref: 'test', head_utc: record.dates_utc, added: new Map(), addedAt: new Map() };
    for (const bad of [null, NaN, true, new Date(), new Int32Array([1]), 'bad text', { masked: true }, { im: 1 }]) {
      const tools = [{ ...FAKE, source: bad }];
      expect(builder().checkDates(record, { history, tools })).not.toEqual([]);
      expect(builder().checkDates(record, { history: { ...history, ref: bad } })).not.toEqual([]);
      expect(() => builder().fillDates(record, { history, tools })).toThrow();
      expect(() => builder().fillDates({ ...record, dates: bad }, { history, tools: [FAKE] })).toThrow();
      expect(() => builder().fillDates(record, bad)).toThrow();
    }
  });

  test('the check fails when the built picture and the served tools differ', () => {
    const built = maker.buildPicture();
    expect(maker.pictureProblems(built)).toEqual([]);
    withFake();
    expect(maker.pictureProblems(built)).toEqual([
      `live: ${TOOLS.length} rows in the picture, ${TOOLS.length + 1} tools served`,
      'fake_new_tool: served but not in the picture',
    ]);
    jest.restoreAllMocks();
    const edit = change => ({ ...built, live: built.live.map(r => (r[0] === 'pipe_burst' ? change(r) : r)) });
    expect(maker.pictureProblems(edit(r => [r[0], r[1], 1])).join(' ')).toMatch(/pipe_burst: parity total 1 in the picture/);
    expect(maker.pictureProblems(edit(r => [r[0], 'soon', r[2]])).join(' ')).toMatch(/pipe_burst: live date soon is not a date/);
    expect(maker.pictureProblems({ ...built, live: [...built.live, ['retired_tool', null, null]] }))
      .toContain('retired_tool: in the picture but not served');
  });

  test('the picture check compares the recording minute and each date independently of parity', () => {
    const built = maker.buildPicture();
    expect(maker.pictureProblems({ ...built, live_utc: '2026-12-31T16:37Z' }).join(' ')).toMatch(/live_utc.*dates_utc/);
    for (const since of [null, '2026-12-31']) {
      const live = built.live.map(([name, date, total]) => [name, name === 'surface_pressure_masp' ? since : date, total]);
      expect(maker.pictureProblems({ ...built, live }).join(' ')).toMatch(/surface_pressure_masp.*2027-01-01/);
    }
    expect(maker.pictureProblems({ ...built, live: built.live.map(([name, date]) => [name, date]) })).toHaveLength(TOOLS.length);
  });

  test('an old build cannot hide refreshed dates from the handler', () => {
    const file = path.join(tmp(), 'built.json');
    const real = picture.loadPicture;
    jest.spyOn(picture, 'loadPicture').mockImplementation(tools => real(tools, { file }));
    const old = dates();
    old.dates_utc = '2026-12-31T16:37Z';
    delete old.dates.surface_pressure_masp;
    delete old.dates.line_sizing;
    maker.writePicture(file, { dates: old });
    for (const domain of ['well', 'tug']) {
      const reply = call('deckhand_status', { domain }).structuredContent;
      expect(reply.result).toEqual(expectedStatus({ domain }));
    }
  });

  test('the handler picks up a change to just the fixtures', () => {
    const file = path.join(tmp(), 'built.json');
    const real = picture.loadPicture;
    jest.spyOn(picture, 'loadPicture').mockImplementation(tools => real(tools, { file }));
    // Only the case count changed. A timestamp comparison alone cannot detect this.
    const totals = parityTotals();
    const total = totals.buried_pipe_cover_screen;
    maker.writePicture(file, { totals: { ...totals, buried_pipe_cover_screen: total + 1 } });
    const row = envelope().result.live.find(r => r.tool === 'buried_pipe_cover_screen');
    expect(row.parity).toEqual({ pass: null, total_cases: total });
  });

  test('the deployed server without fixtures uses built parity and the committed dates', () => {
    const dir = path.join(tmp(), 'mcp-server');
    fs.cpSync(path.join(ROOT, 'mcp-server'), dir, { recursive: true });
    const deployed = require(path.join(dir, 'deckhand-picture'));
    const old = dates();
    old.dates_utc = '2026-12-31T16:37Z';
    delete old.dates.surface_pressure_masp;
    delete old.dates.line_sizing;
    maker.writePicture(deployed.BUILT_FILE, { dates: old });
    const loaded = deployed.loadPicture([...TOOLS, FAKE]);
    expect(loaded.live_utc).toBe(dates().dates_utc);
    const totals = parityTotals();
    const recorded = dates();
    for (const { name } of TOOLS) {
      expect(loaded.rows.get(name)).toEqual({ since: recorded.dates[name] ?? null, total: totals[name] ?? null });
    }
    expect(loaded.unbuilt).toEqual(['fake_new_tool']);
    expect(loaded.rows.get('fake_new_tool')).toEqual({ since: null, total: null });
  });

  test('malformed options, dates and parity columns are refused', () => {
    const built = maker.buildPicture();
    const tools = [{ name: 'pipe_burst' }];
    for (const bad of [false, NaN, new Date(), new Int32Array([1]), 'bad text', null, []]) {
      expect(() => picture.inMemoryPicture(tools, { ...dates(), dates_utc: bad })).toThrow();
      expect(() => picture.loadPicture(tools, bad)).toThrow();
      expect(maker.pictureProblems(built, bad)).not.toEqual([]);
      expect(builder().checkDates(dates(), bad)).not.toEqual([]);
      const invalid = { ...dates(), dates: { pipe_burst: bad } };
      expect(() => picture.loadPicture(tools, { dates: invalid })).toThrow();
      const wrong = { ...built, live: [['pipe_burst', null, bad]] };
      expect(maker.pictureProblems(wrong, { tools, totals: { pipe_burst: bad }, dates: { ...dates(), dates: {} } })).not.toEqual([]);
    }
    const record = { dates_utc: '2027-01-01T00:00Z', dates: { pipe_burst: '2026-12-14' } };
    expect(builder().checkDates({ ...record, dates: {} }, { history: historyOf(record) }))
      .toEqual([expect.stringMatching(/^pipe_burst: no date recorded/)]);
  });

  test('the server reads the picture npm run build writes, or makes the same one when the file is missing', () => {
    const dir = tmp();
    try {
      // The file the build writes is the picture of this release, and the server serves exactly its rows.
      const file = path.join(dir, 'built.json');
      require('../../build').buildDeckhandStatus(file);
      const built = JSON.parse(fs.readFileSync(file, 'utf8'));
      expect(built).toEqual(maker.buildPicture());
      expect(maker.pictureProblems(built)).toEqual([]);
      const rowsOf = loaded => [loaded.live_utc, loaded.unbuilt, [...loaded.rows].map(([name, r]) => [name, r.since, r.total])];
      expect(rowsOf(picture.loadPicture(TOOLS, { file }))).toEqual([built.live_utc, [], built.live]);
      // With no built file (a CI job that downloads the site, a fresh clone) the rows are the same, made in memory.
      expect(rowsOf(picture.loadPicture(TOOLS, { file: path.join(dir, 'missing.json') }))).toEqual([built.live_utc, [], built.live]);
      expect(picture.inMemoryPicture(TOOLS, picture.readDates())).toEqual(built);
      // Whichever state this checkout is in, the default path gives the same rows.
      expect(rowsOf(picture.loadPicture(TOOLS))).toEqual([built.live_utc, [], built.live]);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
    // vercel.json bundles mcp-server/** with the function; the file is made by the build, never committed.
    expect(path.relative(ROOT, picture.BUILT_FILE).split(path.sep).join('/')).toMatch(/^mcp-server\//);
    expect(require('../../vercel.json').functions['api/mcp.js'].includeFiles).toBe('mcp-server/**');
    expect(require('../../vercel.json').buildCommand).toMatch(/npm run build/);
    expect(fs.readFileSync(path.join(ROOT, '.gitignore'), 'utf8')).toMatch(/^mcp-server\/data\/deckhand_status\.built\.json$/m);
  });

  test('a tool of this release is live, not in proof, even when the snapshot lists its pull request', () => {
    const { result } = envelope();
    const released = new Set(TOOLS.map(t => t.name));
    expect(result.in_proof.filter(row => released.has(row.tool))).toEqual([]);
    const expected = expectedStatus();
    expect(result.in_proof).toEqual(expected.in_proof);
    expect(result.counts.in_proof).toEqual(expected.counts.in_proof);
    // pipe_burst is live; a stale pull request that adds it is still not in proof.
    const snap = require(SNAPSHOT);
    const saved = snap.columns_br;
    const decoded = decodeSnapshot(snap);
    decoded.in_proof.unshift(['pipe_burst', 'aceengineer-website#1', '2026-12-25']);
    decoded.in_proof.unshift(['proposed_tool', 'aceengineer-website#2', '2026-12-25']);
    snap.columns_br = encodeSnapshot(decoded).columns_br;
    try {
      const filtered = call('deckhand_status', { domain: 'tug' }).structuredContent.result;
      expect(filtered.in_proof.map(row => row.tool)).not.toContain('pipe_burst');
      expect(filtered.in_proof[0].tool).toBe('proposed_tool');
      expect(filtered.counts.in_proof.now).toBe(result.counts.in_proof.now + 1);
    } finally {
      snap.columns_br = saved;
    }
  });

  test('parity totals include the assethold fixture set', () => {
    const totals = parityTotals();
    const total = totals.asset_class_value_anchor;
    expect(total).toBeGreaterThan(0);
    const built = maker.buildPicture();
    expect(built.live.find(row => row[0] === 'asset_class_value_anchor')[2]).toBe(total);
    const withTotal = count => ({ ...built, live: built.live.map(r => (r[0] === 'asset_class_value_anchor' ? [r[0], r[1], count] : r)) });
    expect(maker.pictureProblems(withTotal(total))).toEqual([]);
    expect(maker.pictureProblems(withTotal(null))).toContain(`asset_class_value_anchor: parity total null in the picture, ${total} in the fixtures`);
    // Every tool with parity cases gets its total, from whichever fixture set holds it.
    expect(maker.parityTotals()).toEqual(totals);
    expect(builder().parityTotals()).toEqual(totals);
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

  test('a filtered reply says counts.live.now covers only the domain given', () => {
    const all = call('deckhand_status', {}).structuredContent;
    const well = call('deckhand_status', { domain: 'well' }).structuredContent;
    expect(well.result.counts.live.now).toBeLessThan(all.result.counts.live.now);
    for (const reply of [all, well]) {
      const text = reply.assumptions.join(' ');
      expect(text).not.toMatch(/number of tools this server serves/);
      expect(text).toMatch(/counts\.live\.now is the number of live tools listed: every tool this server serves, or those of the domain given\./);
    }
  });

  test('the committed snapshot compresses only the GitHub stages under 4096 bytes', () => {
    const text = fs.readFileSync(SNAPSHOT, 'utf8');
    expect(Buffer.byteLength(text)).toBeLessThan(4096);
    const stored = JSON.parse(text);
    expect(Object.keys(stored)).toEqual(['snapshot_utc', 'repos', 'columns_br']);
    const snapshot = decodeSnapshot(stored);
    expect(Object.keys(snapshot)).toEqual(['snapshot_utc', 'repos', 'in_proof', 'in_build', 'promised']);
    expect(builder().checkSnapshot(stored, { strict: true })).toEqual([]);
    expect(builder().checkSnapshot(encodeSnapshot({ ...snapshot, live: [] }))).toContain('live: not a snapshot field (the build makes the live rows)');
    expect(tool.portedFrom).toEqual([]);
  });

  test('the committed go-live dates are one per line and name only served tools, with the dates git gives', () => {
    const text = fs.readFileSync(picture.DATES_FILE, 'utf8');
    const record = JSON.parse(text);
    expect(builder().serialiseDates(record)).toBe(text);
    expect(record.dates_utc).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}Z$/);
    const served = new Set(TOOLS.map(t => t.name));
    for (const [name, since] of Object.entries(record.dates)) {
      expect([name, served.has(name), since <= record.dates_utc.slice(0, 10)]).toEqual([name, true, true]);
    }
    // Full main history proves the dates. A tool PR need not touch the shared file.
    expect(builder().releaseHistory()?.ref).toBe('origin/main');
    expect(builder().checkReleaseDates(record)).toEqual([]);
  });

  // A history in which every recorded tool reached main at 00:00 UTC on its recorded day.
  const historyOf = record => {
    const bySource = TOOLS.filter(t => t.name in record.dates);
    return {
      ref: 'test',
      added: new Map(bySource.map(t => [t.source, record.dates[t.name]])),
      addedAt: new Map(bySource.map(t => [t.source, `${record.dates[t.name]}T00:00Z`])),
    };
  };

  test('the dates check refuses a missing date for a tool that reached main before dates_utc, even on the same day', () => {
    // Three tools that reached main on the picture day, before 16:37Z.
    const sameDay = { ballast_list_trim: '2026-12-31T10:05Z', metocean_weibull_hs: '2026-12-31T12:40Z', padeye_check: '2026-12-31T16:37Z' };
    const record = { dates_utc: '2026-12-31T16:37Z', ref: 'test',
      dates: Object.fromEntries(Object.keys(sameDay).map(name => [name, '2026-12-31'])) };
    const history = historyOf(record);
    for (const [name, at] of Object.entries(sameDay)) history.addedAt.set(TOOLS.find(t => t.name === name).source, at);
    expect(builder().checkDates(record, { history })).toEqual([]);
    const missing = { ...record, dates: { ...record.dates } };
    for (const name of Object.keys(sameDay)) delete missing.dates[name];
    expect(builder().checkDates(missing, { history })).toEqual(Object.entries(sameDay).map(([name, at]) =>
      `${name}: no date recorded, but it reached test at ${at}, not after dates_utc 2026-12-31T16:37Z`));
    // A tool added after dates_utc, even on the same day, may still lack a date.
    history.addedAt.set(TOOLS.find(t => t.name === 'padeye_check').source, '2026-12-31T16:38Z');
    const later = { ...record, dates: { ...record.dates } };
    delete later.dates.padeye_check;
    expect(builder().checkDates(later, { history })).toEqual([]);
    // A recorded date that differs from the history fails.
    expect(builder().checkDates({ ...record, dates: { ...record.dates, padeye_check: '2026-12-30' } }, { history }))
      .toEqual(['padeye_check: 2026-12-30 recorded, 2026-12-31 in the release history (test)']);
  });

  test('a known addition may be recorded starting at its UTC minute, never earlier that day', () => {
    const record = { dates_utc: '2027-01-01T01:07Z', ref: 'test', dates: { surface_pressure_masp: '2027-01-01' } };
    const history = historyOf(record);
    const source = TOOLS.find(t => t.name === 'surface_pressure_masp').source;
    history.addedAt.set(source, '2027-01-01T01:37Z');
    for (const minute of ['07', '36', '37', '38']) {
      const at = { ...record, dates_utc: `2027-01-01T01:${minute}Z` };
      const present = builder().checkDates(at, { history });
      const absent = builder().checkDates({ ...at, dates: {} }, { history });
      expect([present.length, absent.length]).toEqual(minute < '37' ? [1, 0] : [0, 1]);
      expect([...present, ...absent][0]).toMatch(/surface_pressure_masp.*01:37Z.*dates_utc/);
    }
  });

  test('invalid records and addition minutes cannot masquerade as unknown dates', () => {
    const record = { dates_utc: '2027-01-01T01:37Z', ref: 'test', dates: { surface_pressure_masp: '2027-01-01' } };
    const history = historyOf(record);
    const source = TOOLS.find(t => t.name === 'surface_pressure_masp').source;
    for (const bad of [null, NaN, false, 20270101, new Date(), [], new Int32Array([1]), { re: 1, im: 0 }, '01:37Z']) {
      history.addedAt.set(source, bad);
      expect(builder().checkDates(record, { history }).join(' ')).toMatch(/surface_pressure_masp.*UTC minute/);
      expect(builder().checkDates({ ...record, dates: bad }, { history: null })).not.toEqual([]);
    }
  });

  test('timestamps and dates must be real calendar values, or they are refused', () => {
    const good = '2026-12-31T16:37Z';
    for (const bad of ['2026-12-31T16:73Z', '2026-12-31T24:00Z', '2026-02-30T10:00Z', '2026-13-01T00:00Z',
      '2026-12-31 16:37Z', '2026-12-31T16:37', '2026-12-31', '16:37Z', ' 2026-12-31T16:37Z', '', 'NaN',
      null, undefined, NaN, 0, 1798735020000, true, false, new Date(Date.parse('2026-12-31T16:37:00Z')), [good], { at: good }]) {
      expect([bad, picture.isUtcMinute(bad)]).toEqual([bad, false]);
    }
    for (const bad of ['2026-02-30', '2026-02-29', '2026-00-10', '2026-12-32', '2026-1-01', '20261231', '2026-12-31T00:00Z',
      '', null, undefined, NaN, 20261231, true, new Date(Date.parse('2026-12-31T00:00:00Z'))]) {
      expect([bad, picture.isDate(bad)]).toEqual([bad, false]);
    }
    expect([picture.isUtcMinute(good), picture.isUtcMinute('2024-02-29T23:59Z'), picture.isDate('2024-02-29')]).toEqual([true, true, true]);
    // A bad live_utc fails the dates check, the build check and the server, instead of zero window counts.
    const record = { ...dates(), dates_utc: '2026-12-31T16:73Z' };
    expect(builder().checkDates(record, { history: null })).toEqual(['dates_utc: "2026-12-31T16:73Z" is not a UTC minute']);
    const built = maker.buildPicture({ dates: record });
    expect(maker.pictureProblems(built)).toEqual(['live_utc: "2026-12-31T16:73Z" is not a UTC minute']);
    expect(() => picture.loadPicture(TOOLS, { dates: record, file: path.join(ROOT, 'none.json') }))
      .toThrow('deckhand_status: live_utc "2026-12-31T16:73Z" is not a UTC minute');
    const real = picture.loadPicture;
    jest.spyOn(picture, 'loadPicture').mockImplementation(tools => real(tools, { dates: record, file: path.join(ROOT, 'none.json') }));
    expect(call('deckhand_status', { domain: 'tug' }).isError).toBe(true);
    jest.restoreAllMocks();
    // A date that is not a calendar day is "date not recorded", and fails the dates check.
    const rolled = { ...dates(), dates: { ...dates().dates, padeye_check: '2026-02-30' } };
    expect(picture.dateOf(rolled, 'padeye_check')).toBeNull();
    expect(builder().checkDates(rolled, { history: null })).toEqual(['padeye_check: "2026-02-30" is not a calendar date']);
    for (const value of [null, 20261231, true]) {
      expect(builder().checkDates({ ...dates(), dates: { ...dates().dates, padeye_check: value } }, { history: null }))
        .toEqual([`padeye_check: ${JSON.stringify(value)} is not a calendar date`]);
    }
    // The snapshot: a bad snapshot_utc or opened date fails its check, and the server refuses the snapshot_utc.
    const snapshot = decodeSnapshot(JSON.parse(fs.readFileSync(SNAPSHOT, 'utf8')));
    expect(builder().checkSnapshot(encodeSnapshot({ ...snapshot, snapshot_utc: '2026-12-31T18:61Z' }))).toEqual(['snapshot_utc: not a UTC minute']);
    const opened = { ...snapshot, in_proof: [[snapshot.in_proof[0][0], snapshot.in_proof[0][1], '2026-12-32'], ...snapshot.in_proof.slice(1)] };
    expect(builder().checkSnapshot(encodeSnapshot(opened))).toEqual(['in_proof[0]: opened is not a calendar date']);
    const snap = require(SNAPSHOT);
    const saved = snap.snapshot_utc;
    snap.snapshot_utc = '2026-12-31T18:61Z';
    try {
      expect(call('deckhand_status', {}).isError).toBe(true);
    } finally {
      snap.snapshot_utc = saved;
    }
  });
});
