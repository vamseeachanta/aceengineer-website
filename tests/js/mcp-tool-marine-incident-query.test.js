/**
 * marine_incident_query: tests specific to this tool. Shared checks run in mcp-server.test.js.
 * Expected counts were counted with awk on the worldenergydata snapshot
 * (data/modules/marine_safety/mcp/marine_incident_snapshot.csv, 9,042 MAIB occurrences) and agree with
 * worldenergydata.marine_safety.incident_query_mcp.mcp_tool; they are not the tool's own output.
 */
const { server } = require('./mcp-tools/_helpers');

const call = args => server().call('marine_incident_query', args);
const result = args => call(args).structuredContent.result;

describe('marine_incident_query counts (issue #920)', () => {
  test('MAIB groundings 2021 = 190 and 2022 = 124, newest record first', () => {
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
    const tool = require('../../mcp-server/tools/marine-incident-query');
    expect(tool.ageDays('2026-12-19', new Date('2026-12-31T09:00:00Z'))).toBe(12);
    expect(JSON.stringify(out)).toMatch(/the snapshot is \d+ days old on the day of this call/);
  });
});

describe('marine_incident_query refusals', () => {
  test.each([
    [{ source: 'tsb', start_year: 2020, end_year: 2021 }, /source: tsb is not held in the snapshot/],
    [{ source: 'maib', start_year: 2019, end_year: 2021 }, /start_year: 2019 is outside the maib years held in the snapshot, 2020-2026/],
    [{ source: 'maib', start_year: 2022, end_year: 2021 }, /end_year: must not be before start_year/],
    [{ source: 'maib', start_year: 2021, end_year: 2021, region: 'north_sea' }, /region: maib gives a coastal state, not a sea region/],
  ])('%j is refused', (args, message) => {
    const r = call(args);
    expect(r.isError).toBe(true);
    expect(r.content[0].text).toMatch(message);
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
