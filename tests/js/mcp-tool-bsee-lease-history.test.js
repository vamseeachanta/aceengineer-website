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

test('operating rights below 11,000 ft do not confer record title', () => {
  const reply = envelope({ lease: 'G16367', as_of: '1999-08-01' });
  expect(reply.result.rows.find(r => r.source_record === 4874)).toMatchObject({
    event: 'operating_rights', share_pct: 100, joined_records: expect.stringContaining('assigns.txt:79342'),
    detail: expect.stringContaining('11,000'),
  });
  expect(reply.result.holders_by_lease[0].holders).toMatchObject([{ source_record: 58022, share_pct: 100 }]);
  expect(reply.assumptions.join(' ')).toMatch(/share_pct.*operating rights/i);
});

test('consolidation ends the separate holding before the effective day, even if approved later', () => {
  const lease = 'G11872';
  expect(result({ lease, as_of: '1995-03-31' }).holders_by_lease[0].holders)
    .toMatchObject([{ share_pct: 100, end_date: '1995-03-31' }]);
  expect(result({ lease }).holder_periods[0].holders).toMatchObject([{ end_date: '1995-03-31' }]);
  for (const as_of of ['1995-04-01', '1995-04-08']) {
    expect(result({ lease, as_of })).toMatchObject({ holders_by_lease: [{ status: 'not_in_force', holders: [] }], holders_as_of: [] });
  }
  expect(result({ lease: 'G06766', as_of: '1999-01-01' }).holders_by_lease[0].holders).toEqual([]);
});

test('area-block records retain their own locations on a multi-block lease', () => {
  const { rows } = result({ lease: 'G01452' });
  expect(rows.find(r => r.source_record === 12912)).toMatchObject({ area_code: 'MP', block_number: 43 });
  expect(rows.find(r => r.source_record === 18327)).toMatchObject({ area_code: 'BS', block_number: 54 });
  expect(rows.find(r => r.event === 'lease_effective')).toMatchObject({ area_code: null, block_number: null });
});

test('only current interests confirm ownership at retrieval', () => {
  const reply = envelope({ lease: 'G38079', as_of: '2026-12-19' });
  expect(reply.result.rows.find(r => r.source_record === 2480)).toMatchObject({ status: 'T', event: 'terminated_interest' });
  expect(reply.result.holders_by_lease).toMatchObject([{ status: 'not_determinable', holders: [] }]);
  expect(reply.assumptions.join(' ')).toMatch(/status C.*status T.*terminated/i);
});

test('dated history includes cancellation from the day it takes effect', () => {
  const cancellation = as_of => result({ lease: 'G33197', as_of }).rows.find(r => r.source_record === 29507);
  expect(cancellation('2015-11-29')).toBeUndefined();
  for (const day of ['2015-11-30', '2015-12-01']) {
    expect(cancellation(day)).toMatchObject({ event: 'cancelled', event_date: '2015-11-30', status: 'CANCEL' });
  }
});

test.each([['G01093', 'REJECT'], ['G23947', 'NO-ISS'], ['G35787', 'NO-EXE']])('%s was never issued', (lease, status) => {
  const { rows } = result({ lease });
  expect(rows.filter(r => r.event === 'lease_effective')).toHaveLength(0);
  expect(rows.find(r => r.event === 'not_issued')).toMatchObject({ status, effective_date: null, event_date: null });
});
