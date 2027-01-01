/**
 * marine_incident_query: tests specific to this tool. Shared checks run in mcp-server.test.js.
 * Expected counts were counted with awk on the worldenergydata snapshot
 * (data/modules/marine_safety/mcp/marine_incident_snapshot.csv, 9,042 MAIB occurrences) and agree with
 * worldenergydata.marine_safety.incident_query_mcp.mcp_tool; they are not the tool's own output.
 */
const { server } = require('./mcp-tools/_helpers');

const tool = require('../../mcp-server/tools/marine-incident-query');
const { RefusedInput } = require('../../mcp-server/tools/common');
const call = args => server().call('marine_incident_query', args);
const result = args => call(args).structuredContent.result;

describe('marine_incident_query counts (issue #920)', () => {
  test('MAIB groundings 2021 = 190 and 2022 = 124, December 2022 first', () => {
    const r = result({ source: 'maib', start_year: 2021, end_year: 2022, incident_type: 'grounding' });
    expect(r.count_by_year).toEqual([{ year: 2021, count: 190 }, { year: 2022, count: 124 }]);
    expect(r.occurrence_count).toBe(314);
    expect(r.records[0]).toMatchObject({ source_id: 'ed59ed36-0476-ed11-81ac-0022481b50d1', date: '2022-12-01',
      vessel_type: 'fishing', incident_type: 'grounding', region: null });
  });

  test('all MAIB occurrences 2020 to 2026 = 9,042, at most 50 records, part year 2026 flagged', () => {
    const out = call({ source: 'maib', start_year: 2020, end_year: 2026 }).structuredContent;
    expect(out.result.occurrence_count).toBe(9042);
    expect(out.result.count_by_year.map(y => y.count)).toEqual([1215, 1499, 1256, 1592, 1515, 1508, 457]);
    expect(out.result.records).toHaveLength(50);
    expect(out.result.records_truncated).toBe(true);
    expect(out.warnings.join(' ')).toMatch(/2026 is a part year/);
  });

  test('collision counts disclose casualties, incidents, near misses and contact', () => {
    const out = call({ source: 'maib', start_year: 2024, end_year: 2024, incident_type: 'collision' }).structuredContent;
    expect(out.result.count_unit).toBe('reported occurrences');
    expect(out.result.notes.join(' ')).toMatch(/casualties and incidents.*severity.*near misses.*contact/i);
    expect(out.validity_range.join(' ')).toMatch(/reported marine occurrences/i);
    expect(tool.evidence.known_limits.join(' ')).toMatch(/annual totals/i);
    expect(tool.title).toMatch(/marine occurrences/i);
  });

  test('the cap cuts through May 2026 by descending ID, with no day-level ordering', () => {
    const out = call({ source: 'maib', start_year: 2020, end_year: 2026 }).structuredContent;
    const may = tool.loadSnapshot().rows.filter(r => r.date === '2026-05-01');
    expect(may).toHaveLength(54);
    expect(out.result.records.map(r => r.source_id)).toEqual(may.map(r => r.incident_id).sort().reverse().slice(0, 50));
    expect(out.result.records_order).toMatch(/newest month first, then .*id.*descending/i);
    expect(out.result.notes.join(' ')).toMatch(/first day of the month/i);
    expect(tool.evidence.known_limits.join(' ')).toMatch(/first day of the month/i);
    expect(out.method.description).toMatch(/newest month first/i);
    expect(out.warnings.join(' ')).toMatch(/part year.*2026-05\b/);
    expect(out.warnings.join(' ')).not.toMatch(/50 newest|dated 2026-05-01/);
  });

  test('a December month marker alone does not trigger the part-year warning', () => {
    jest.isolateModules(() => {
      const fresh = require('../../mcp-server/tools/marine-incident-query');
      const { rows } = fresh.loadSnapshot();
      rows.push({ ...rows[0], year: 2026, date: '2026-12-01', incident_id: 'december' });
      const out = fresh.compute({ source: 'maib', start_year: 2026, end_year: 2026 });
      expect(out.warnings.join(' ')).not.toMatch(/part year/);
    });
  });

  test('MAIB snapshot dates must encode months even when the checksums match', () => {
    const { gzipSync } = require('zlib');
    const { createHash } = require('crypto');
    const csv = 'source,incident_id,date,year,incident_type,vessel_type,region\nmaib,id,2025-12-02,2025,collision,tug,\n';
    const packed = gzipSync(csv);
    const description = JSON.parse(JSON.stringify(tool.loadSnapshot().description));
    description.gz_sha256 = createHash('sha256').update(packed).digest('hex');
    description.sidecar.csv_sha256 = createHash('sha256').update(csv).digest('hex');
    Object.assign(description.sidecar.sources.maib, { records_held: 1, first_year: 2025, last_year: 2025 });
    expect(() => tool.parseSnapshot(packed, description)).toThrow(/first day of the month/i);
  });

  test('MAIB fishing vessels 2024 = 134', () => {
    expect(result({ source: 'maib', start_year: 2024, end_year: 2024, vessel_type: 'fishing' }).occurrence_count).toBe(134);
  });

  test('a year with no match gives a zero count, not a missing year', () => {
    const r = result({ source: 'maib', start_year: 2025, end_year: 2025, incident_type: 'fire', vessel_type: 'fishing' });
    expect(r.count_by_year).toEqual([{ year: 2025, count: 0 }]);
    expect(r.records).toEqual([]);
  });

  test('every record and the source carry the OGL v3.0 attribution and the source address', () => {
    const r = result({ source: 'maib', start_year: 2023, end_year: 2023, incident_type: 'fire' });
    const line = 'Contains public sector information licensed under the Open Government Licence v3.0.';
    expect(r.records.every(x => x.attribution === line && x.source_address === r.source.address)).toBe(true);
    expect(r.source).toMatchObject({ licence: 'Open Government Licence v3.0', attribution: line, retrieval_date: '2026-12-19' });
  });

  test('the answer states how old the snapshot is', () => {
    const out = call({ source: 'maib', start_year: 2023, end_year: 2023 }).structuredContent;
    expect(tool.ageDays('2026-12-19', new Date('2026-12-31T09:00:00Z'))).toBe(12);
    expect(JSON.stringify(out)).toMatch(/the snapshot is \d+ days old on the day of this call/);
  });
});

describe('marine_incident_query refusals', () => {
  test.each([
    [{ source: 'maib', start_year: 2025, end_year: 2025, incident_type: 'man_overboard' }, /incident_type:.*man_overboard.*separately/],
    [{ source: 'maib', start_year: 2020, end_year: 2026, incident_type: 'man_overboard' }, /incident_type:.*man_overboard.*separately/],
    [{ source: 'tsb', start_year: 2020, end_year: 2021 }, /source: tsb is not held in the snapshot/],
    [{ source: 'maib', start_year: 2019, end_year: 2021 }, /start_year: 2019 is outside the maib years held in the snapshot, 2020-2026/],
    [{ source: 'maib', start_year: 2022, end_year: 2021 }, /end_year: must not be before start_year/],
    [{ source: 'maib', start_year: 2021, end_year: 2021, region: 'north_sea' }, /region: maib gives a coastal state, not a sea region/],
  ])('%j is refused', (args, message) => {
    const r = call(args);
    expect(r.isError).toBe(true);
    expect(r.content[0].text).toMatch(message);
  });

  test('direct calls validate each field before filtering, including malformed years and codes', () => {
    for (const field of Object.keys(tool.inputSchema.properties)) {
      for (const value of [NaN, true, false, null, {}, [], '', '2025-01-01', 'P1D', '1+2j', '2025x', 2025.5, new Date(0)]) {
        expect(() => tool.compute({ ...tool.example, [field]: value })).toThrow(RefusedInput);
      }
    }
  });

  test('an altered snapshot raises', () => {
    const zlib = require('zlib');
    const gunzip = zlib.gunzipSync;
    jest.resetModules();
    const fresh = require('../../mcp-server/tools/marine-incident-query');
    const spy = jest.spyOn(zlib, 'gunzipSync').mockImplementation(buf => Buffer.from(
      gunzip(buf).toString('utf8').replace(',grounding,', ',fire,'), 'utf8'));
    try {
      expect(() => fresh.compute({ source: 'maib', start_year: 2021, end_year: 2021 })).toThrow(/sha256/);
    } finally {
      spy.mockRestore();
    }
  });
});
