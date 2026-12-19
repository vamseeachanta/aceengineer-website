/**
 * bsee_lease_history: tests specific to this tool. Shared checks run in mcp-server.test.js.
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { server, toolNamed, ROOT } = require('./mcp-tools/_helpers');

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
      expect(reply.warnings).toHaveLength(1);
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

  test('always says that owners who have left are missing', () => {
    for (const as_of of ['2000-01-01', '2023-06-30', about.retrieved_utc.slice(0, 10)]) {
      expect(envelope({ lease: 'G36951', as_of }).warnings.join(' ')).toMatch(/holders_as_of is not the full list of owners on/);
    }
    expect(tool.inputSchema.properties.as_of.description).toMatch(/does not list owners who have left/);
  });

  test('the owner file holds no end date, which is why the list is not complete', () => {
    const ended = [...snapshot.leases.values()].flatMap(line => JSON.parse(line)[1][2]).filter(record => record[6].trim());
    expect(ended).toEqual([]);
  });

  test('shares that do not add up to 100 percent are reported', () => {
    const today = about.retrieved_utc.slice(0, 10);
    const sums = lease => {
      const bySection = {};
      for (const r of JSON.parse(snapshot.leases.get(lease))[1][2]) bySection[r[4]] = (bySection[r[4]] || 0) + Number(r[7]);
      return Object.values(bySection);
    };
    const leases = [...snapshot.leases.keys()].filter(lease => lease.startsWith('G') && sums(lease).length);
    const off = leases.find(lease => sums(lease).some(x => Math.abs(x - 100) > 0.01));
    const whole = leases.find(lease => sums(lease).every(x => Math.abs(x - 100) < 1e-9));
    expect(envelope({ lease: off, as_of: today }).warnings.join(' ')).toContain(`do not add up to 100 percent for ${off} aliquot`);
    expect(envelope({ lease: whole, as_of: today }).warnings.join(' ')).not.toContain('do not add up');
  });

  test('a date before the first record gives no rows and says so', () => {
    const reply = envelope({ lease: 'G36780', as_of: '1950-01-01' });
    expect(reply.result).toMatchObject({ row_count: 0, rows: [], holders_as_of: [] });
    expect(reply.warnings[0]).toBe('No record on file is dated on or before as_of.');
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
