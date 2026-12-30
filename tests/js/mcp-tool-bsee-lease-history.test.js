/**
 * bsee_lease_history: tests specific to this tool. Shared checks run in mcp-server.test.js.
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { server, toolNamed, ROOT } = require('./mcp-tools/_helpers');
const { LeaseHolders, parseApproval } = require('../../mcp-server/lease-holders');
const holderCases = require('./fixtures/bsee-lease-holder-cases.json');

const tool = toolNamed('bsee_lease_history');
const DATA = path.join(ROOT, 'mcp-server', 'data');
const about = JSON.parse(fs.readFileSync(path.join(DATA, 'bsee_lease_history.json'), 'utf8'));
const packed = fs.readFileSync(path.join(DATA, about.records_file));
const snapshot = tool.loadSnapshot();
const envelope = args => {
  const reply = server().call(tool.name, args);
  if (reply.isError) throw new Error(reply.content[0].text);
  return reply.structuredContent;
};
const result = args => envelope(args).result;

test('the two blocks of the engine issue are on file with every lease', () => {
  expect(result({ area: 'MC', block: 252 }).leases).toEqual(['G08487', 'G18207', 'G32306', 'G35491']);
  expect(result({ area: 'wr', block: 53 }).leases).toEqual(['G28148']);
});

test('every form of a lease number gives the same rows', () => {
  const { rows } = result({ lease: 'G36780' });
  for (const lease of ['g36780', 'OCS-G 36780', 'OCS-G36780', 'ocs G36780', '36780']) expect(result({ lease }).rows).toEqual(rows);
});

describe('a long history is returned in parts and never cut without a warning', () => {
  test('the parts join to the whole history', () => {
    const whole = tool.leaseHistory(snapshot, ['G28148']);
    expect(whole.length).toBeGreaterThan(200);
    const joined = [];
    for (let first_row = 1; first_row <= whole.length; first_row += 100) {
      const reply = envelope({ lease: 'G28148', first_row });
      expect(reply.result).toMatchObject({ row_count: whole.length, first_row });
      expect(reply.result.rows.length).toBeLessThanOrEqual(100);
      const next = first_row + 100;
      expect(reply.warnings.filter(w => w.startsWith('This reply holds'))).toHaveLength(1);
      expect(reply.warnings[0]).toContain(`of ${whole.length}. The history is not complete`);
      expect(reply.warnings[0]).toContain(`call again with first_row ${next <= whole.length ? next : 1}`);
      joined.push(...reply.result.rows);
    }
    expect(joined).toEqual(whole);
  });

  test('a short history carries no such warning', () => {
    expect(envelope({ lease: 'G36780' }).warnings).toEqual([]);
  });
});

describe('as_of', () => {
  test('keeps dated rows up to the date and drops undated rows', () => {
    const { rows, row_count } = result({ lease: 'G36951', as_of: '2023-06-30' });
    expect(rows).toHaveLength(row_count);
    expect(rows.every(r => r.event_date && r.event_date <= '2023-06-30')).toBe(true);
    expect(rows.some(r => r.event === 'status')).toBe(false);
  });

  test('a date before the first record gives no rows and says so', () => {
    const reply = envelope({ lease: 'G36780', as_of: '1950-01-01' });
    expect(reply.result).toMatchObject({ row_count: 0, rows: [], holders_as_of: [] });
    expect(reply.result.holders_by_lease).toMatchObject([{ status: 'not_in_force', holders: [] }]);
    expect(reply.warnings[0]).toBe('No record on file is dated on or before as_of.');
  });
});

describe('owners on a date', () => {
  const today = about.retrieved_utc.slice(0, 10);
  const on = (lease, as_of) => result({ lease, as_of }).holders_by_lease[0];
  const shares = answer => Object.fromEntries(answer.holders.map(h => [h.assignee, h.share_pct]));

  test('G09881 has no determinable holders while portion A names the wrong block', () => {
    const lease = 'G09881';
    const reply = result({ lease, as_of: '1990-01-01' });
    expect(reply.holders_by_lease).toMatchObject([{ status: 'not_determinable', holders: [], message: expect.stringMatching(/215.*850/) }]);
    expect(reply.holders_as_of).toEqual([]);
    const { gaps } = result({ lease }).holder_periods[0];
    expect(gaps[0].start_date).toBe('1989-02-21');
    expect(gaps.at(-1).end_date).toBe('2001-05-01');
    for (const day of ['1989-02-20', '2001-05-01']) expect(on(lease, day).status).toBe('listed');
    // On MC 851 the number agrees but the area in records 192102–192104 does not.
    expect(on('G09882', '1990-01-01').status).toBe('not_determinable');
  });

  test('G07958 keeps the original starts when the description drops the block name', () => {
    const lease = 'G07958';
    const portion = day => on(lease, day).holders.filter(h => h.aliquot === 'A');
    expect(portion('2011-01-01')).toMatchObject([
      { source_record: 65716, share_pct: 71.5, start_date: '2001-05-03' },
      { source_record: 65717, share_pct: 28.5, start_date: '2001-01-01' },
    ]);
    expect(portion('2009-01-01').map(h => h.end_date)).toEqual([null, null]);
    expect(result({ lease }).holding_count).toBe(13);
  });

  test('G03783 keeps zero shares in the history only', () => {
    const lease = 'G03783';
    const reply = result({ lease, as_of: '2018-01-01' });
    expect(reply.rows.filter(r => r.share_pct === 0).map(r => r.source_record)).toEqual([239317, 239798]);
    expect(reply.holders_by_lease[0].holders).toMatchObject([{ source_record: 228973, share_pct: 100 }]);
    expect(reply.holders_as_of).toHaveLength(1);
    expect(result({ lease }).holding_count).toBe(2);
    expect(on('G00985', '2014-01-01').holders.map(h => h.share_pct)).toEqual([100]);
  });

  // The cited records as bundled. On 2026-12-30 every record of these six leases in the seven lease-indexed members
  // matched BOEM's republished raw files field for field; only the row numbers had moved.
  test('the cited source records hold the values compared with BOEM', () => {
    const member = { remarks: 3, lab: 6 };
    const record = (lease, file, number) => JSON.parse(snapshot.leases.get(lease))[1][member[file]]
      .find(r => r[0] === number).slice(1);
    expect(record('G09881', 'lab', 2333)).toEqual(['MC', '850', 'UNIT', '5/1/1988', '']);
    expect([192083, 192084, 192085].map(n => record('G09881', 'remarks', n))).toEqual([
      ['A', '2/21/1989', '00689', '5/15/1992', '66.67', 'S1/2 of Block 215, Garden Banks'],
      ['A', '2/21/1989', '01680', '5/15/1992', '33.33', 'S1/2 of Block 215, Garden Banks'],
      ['B', '2/21/1989', '00689', '5/15/1992', '100', 'SE1/4;W1/2 of Block 850, Mississippi Canyon.'],
    ]);
    expect([181336, 181338, 181339, 65716, 65717].map(n => record('G07958', 'remarks', n))).toEqual([
      ['A', '1/1/2001', '02481', '2/13/2001', '28.5', 'S1/2 of Block 763, Mississippi Canyon.'],
      ['A', '5/3/2001', '00689', '9/17/2001 1:00:00 AM', '71.5', 'S1/2 of Block 763, Mississippi Canyon.'],
      ['A', '5/3/2001', '02481', '9/17/2001 1:00:00 AM', '28.5', 'S1/2 of Block 763, Mississippi Canyon.'],
      ['A', '6/1/2010', '00689', '7/27/2011', '71.5', 'S1/2'],
      ['A', '6/1/2010', '02481', '7/27/2011', '28.5', 'S1/2'],
    ]);
    expect([228973, 239317, 239798].map(n => record('G03783', 'remarks', n))).toEqual([
      ['1', '8/1/2015', '03152', '10/13/2016', '100', ''],
      ['1', '8/1/2015', '00078', '10/13/2016', '0', ''],
      ['1', '8/1/2015', '03295', '10/13/2016', '0', ''],
    ]);
    expect(record('G16368', 'remarks', 58023)).toEqual(['1', '9/1/1996', '00771', '9/1/1996', '100', '']);
  });

  test('G16368 cites the holder calculation separately from the snapshot', () => {
    const reply = envelope({ lease: 'OCS-G16368', as_of: '2000-01-01' });
    expect(reply.result.holders_by_lease[0].holders).toMatchObject([{ source_record: 58023, share_pct: 100 }]);
    expect(reply.method.citations).toMatchObject([
      { revision: expect.stringMatching(/^993e014f2173/), section: 'bsee.boem_lease_history.mcp_tool' },
      { revision: about.worldenergydata_commit, section: expect.stringMatching(/snapshot/i) },
    ]);
  });

  test('G28148: the owners who have since sold are given', () => {
    const first = on('G28148', '2010-01-01');
    expect(shares(first)).toEqual({ 'Hunt Oil Company': 100 });
    expect(first.holders[0]).toMatchObject({ start_date: '2006-05-01', end_date: '2013-02-01', source_record: 43122 });
    expect(shares(on('G28148', '2015-06-01'))).toEqual({
      'Anadarko US Offshore Corporation': 30, 'ConocoPhillips Company': 30, 'Cobalt International Energy, L.P.': 20,
      'Marathon Oil Company': 10, 'Venari Offshore LLC': 10,
    });
  });

  test('a holding ends on the day the next one starts', () => {
    expect(shares(on('G28148', '2013-01-31'))).toEqual({ 'Hunt Oil Company': 100 });
    expect(shares(on('G28148', '2013-02-01'))).toEqual({ 'Anadarko US Offshore Corporation': 100 });
  });

  test('G10505: one owner from the start to the retrieval', () => {
    for (const day of ['1995-01-01', today]) {
      const answer = on('G10505', day);
      expect(shares(answer)).toEqual({ 'Chevron U.S.A. Inc.': 100 });
      expect(answer.holders[0]).toMatchObject({ start_date: '1990-04-01', end_date: null, end_basis: 'present owner at retrieval' });
    }
  });

  test('where the records do not settle the owners, the reason is given and no owner', () => {
    const { result: reply, warnings } = envelope({ lease: 'G28148', as_of: '2018-02-01' });
    expect(reply.holders_by_lease).toMatchObject([{ status: 'not_determinable', holders: [] }]);
    expect(reply.holders_as_of).toEqual([]);
    expect(reply.holders_message).toMatch(/^No holder is given for G28148: the assignment effective 2018-01-01 was approved after/);
    expect(warnings).toContain(reply.holders_message);
  });

  test('a lease whose listed shares do not add up to 100 % is flagged', () => {
    const flagged = envelope({ lease: 'G05277', as_of: '1985-03-01' });
    expect(flagged.result.holders_by_lease[0].status).toBe('shares_do_not_add_up');
    expect(flagged.result.interest_check.flagged_leases).toEqual(['G05277']);
    expect(flagged.warnings.join(' ')).toContain('do not add up to 100 percent for G05277');
    expect(envelope({ lease: 'G10505', as_of: today }).warnings).toEqual([]);
  });

  test('every lease gives no owner without a reason, and a listed set adds up to 100 % in each portion', () => {
    const bad = [];
    for (const lease of snapshot.leases.keys()) {
      const timeline = new LeaseHolders(snapshot, lease);
      for (const day of ['1985-03-01', '2010-01-01', today]) {
        const { status, message, holders } = timeline.on(day);
        const sums = {};
        for (const h of holders) sums[h.aliquot] = (sums[h.aliquot] || 0) + h.share_pct;
        const whole = Object.values(sums).length > 0 && Object.values(sums).every(x => Math.abs(x - 100) <= 0.0100001);
        const sound = { listed: whole && message === null, shares_do_not_add_up: holders.length > 0 && !whole && message }[status]
          ?? (holders.length === 0 && message.length > 0);
        if (!sound) bad.push(`${lease} ${day} ${status}`);
      }
    }
    expect(bad).toEqual([]);
  });

  test('no reply gives an incomplete list without a warning, and the parts of holder_periods join', () => {
    const args = { area: 'SS', block: 63 };
    const whole = snapshot.blocks.get('SS 63').map(lease => new LeaseHolders(snapshot, lease).periods());
    const count = whole.flatMap(p => p.holders).length;
    expect(count).toBeGreaterThan(100);
    const parts = [1, 101].map(first_row => envelope({ ...args, first_row }));
    for (const part of parts) {
      expect(part.result.holding_count).toBe(count);
      expect(part.result.holder_periods.flatMap(p => p.holders).length).toBeLessThanOrEqual(100);
      expect(part.warnings.join(' ')).toContain(`of the ${count} holdings in holder_periods`);
    }
    whole.forEach((period, i) => expect(parts.flatMap(part => part.result.holder_periods[i].holders)).toEqual(period.holders));
  });

  test('the old field is documented as deprecated and no text calls the list incomplete', () => {
    const reply = envelope({ lease: 'G28148', as_of: '2010-01-01' });
    expect(reply.method.description).toMatch(/holders_as_of is deprecated and leaves in version 2\.0\.0/);
    expect(tool.inputSchema.properties.as_of.description).toMatch(/also those who have since sold/);
    expect(JSON.stringify([reply.warnings, reply.method, reply.assumptions, tool.inputSchema])).not.toMatch(/not the full list|who have left/);
    expect(reply.result.holders_as_of.map(r => [r.assignee, r.share_pct, r.end_date])).toEqual([['Hunt Oil Company', 100, '2013-02-01']]);
  });
});

describe('the holder cases of worldenergydata, on their own BOEM records', () => {
  const { records: [companies, , ...lines], cases, members, source } = holderCases;
  const spans = {
    about: {
      ...about, members, retrieved_utc: source.retrieved_utc,
      archives: Object.fromEntries(Object.entries(source.archives).map(([name, x]) => [name, { source_url: x.address, sha256: x.sha256 }])),
    },
    companies, blocks: new Map(), leases: new Map(lines.map(line => [line[0], JSON.stringify(line)])),
  };

  test.each(cases.map(c => [c.name, c]))('%s', (_name, { input, expected }) => {
    if (expected.error) {
      expect(() => tool.compute(input, spans)).toThrow(`${expected.error.field} must not be after ${source.retrieved_utc.slice(0, 10)}`);
      return;
    }
    const got = tool.compute(input, spans).result;
    const { tool: _tool, version: _version, missing_members: _missing, notes: _notes, source: _source, ...want } = expected;
    expect(got).toMatchObject(want);
    expect(got.row_count).toBe(want.rows.length);
  });

  test('the time part of the approval date orders approvals of the same day', () => {
    expect(['3/2/2020', '3/2/2020 1:00:00 AM', '3/2/2020 12:30:00 PM', '3/2/2020 1:00:00 PM'].map(parseApproval))
      .toEqual(['2020-03-02T00:00:00', '2020-03-02T01:00:00', '2020-03-02T12:30:00', '2020-03-02T13:00:00']);
    expect(parseApproval('3/2/2020 12:00:00 AM')).toBe('2020-03-02T00:00:00');
    expect([parseApproval(''), parseApproval('1/1/1900')]).toEqual([null, null]);
  });
});

test('every lease on file gives rows in date order that name their BOEM record', () => {
  let rows = 0;
  for (const lease of snapshot.leases.keys()) {
    const history = tool.leaseHistory(snapshot, [lease]);
    rows += history.length;
    const dates = history.map(r => r.event_date ?? '9999');
    const sound = history.length > 0 && dates.every((d, i) => !i || dates[i - 1] <= d)
      && history.every(r => r.source_record > 0 && r.source_sha256 === about.members[r.source_file].sha256);
    if (!sound) throw new Error(`${lease}: rows out of order or without a source`);
  }
  expect(rows).toBeGreaterThan(100000);
});

describe('the bundled records', () => {
  test('are pinned: altered or shortened records are refused', () => {
    expect(() => tool.parseSnapshot(packed, about)).not.toThrow();
    expect(() => tool.parseSnapshot(Buffer.concat([packed, Buffer.from([0])]), about)).toThrow(/sha256/);
    expect(() => tool.parseSnapshot(packed, { ...about, coverage: { ...about.coverage, leases: 1 } })).toThrow(/lease count/);
    expect(crypto.createHash('sha256').update(packed).digest('hex')).toBe(about.records_sha256);
  });

  test('cover every lease that a block lists, and the counts in the description', () => {
    expect([snapshot.leases.size, snapshot.blocks.size]).toEqual([about.coverage.leases, about.coverage.numbered_blocks]);
    for (const [block, leases] of snapshot.blocks) expect([block, leases.filter(l => !snapshot.leases.has(l))]).toEqual([block, []]);
  });

  test('name the BOEM archives and hold no e-mail address or local path', () => {
    for (const archive of Object.values(about.archives)) {
      expect(archive.source_url).toMatch(/^https:\/\/www\.data\.boem\.gov\//);
      expect(archive.sha256).toMatch(/^[0-9a-f]{64}$/);
    }
    const text = [JSON.stringify(about), JSON.stringify(snapshot.companies), ...snapshot.leases.values()].join('\n');
    expect(text.match(/[\w.+-]+@[\w-]+\.\w+|"\/(home|mnt|Users)\//)).toBeNull();
  });

  test('the docs page states the same coverage', () => {
    const page = fs.readFileSync(path.join(ROOT, 'docs', 'mcp', 'tools', 'bsee_lease_history.md'), 'utf8');
    const n = x => x.toLocaleString('en-US');
    expect(page).toContain(`${n(about.coverage.leases)} of ${n(about.coverage.leases_in_source)} leases, on ${n(about.coverage.blocks)} blocks`);
  });
});

test('the reply is a listing without a verdict, cites no standard and carries an empty review block', () => {
  const reply = envelope(tool.example);
  expect(tool.verdicts).toBeUndefined();
  expect(reply.method).not.toHaveProperty('edition_basis');
  expect(reply.assumptions.join(' ')).toMatch(/not a title opinion/);
  expect(reply.result.units).toEqual({ share_pct: 'percent', dates: 'YYYY-MM-DD' });
  expect(reply.review).toMatchObject({ status: 'provisional', reviewer: null, date: null, decision: null, change: null });
});
