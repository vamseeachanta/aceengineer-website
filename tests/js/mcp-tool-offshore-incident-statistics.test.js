/**
 * offshore_incident_statistics: tests specific to this tool. Shared checks run in mcp-server.test.js.
 * Expected counts are the issue #916 golden rows of the worldenergydata tables
 * (data/modules/hse/incident_statistics/annual_counts.csv, data/modules/hse/uk_offshore/annual_counts.csv), not the tool's.
 */
const { server, ROOT } = require('./mcp-tools/_helpers');
const { renderReport } = require('../../scripts/mcp-report');

const doc = require('node:fs').readFileSync(require('node:path').join(ROOT, 'docs/mcp/tools/offshore_incident_statistics.md'), 'utf8');
const SPILL_NOTE = 'The numbers in the Spills column include spills of oil, drilling mud, and other chemicals.';
const call = args => server().call('offshore_incident_statistics', args);
const result = args => call(args).structuredContent.result;
const one = (region, category, year, periodType) => {
  const r = result({ region, category, start_year: year, end_year: year });
  return r.periods.find(row => row.period_type === periodType);
};

describe('offshore_incident_statistics golden rows (issue #916)', () => {
  test.each([
    ['lifting', 2007, 'fiscal_year', 153],
    ['lifting', 2018, 'calendar_year', 111],
    ['lifting', 2024, 'calendar_year', 388],
    ['fatalities', 2008, 'fiscal_year', 10],
    ['fatalities', 2024, 'calendar_year', 1],
    ['injuries', 2024, 'calendar_year', 223],
    ['injuries', 2025, 'calendar_year', 192],
  ])('US OCS %s %i (%s) = %i', (category, year, periodType, expected) => {
    expect(one('us_ocs', category, year, periodType).published_count).toBe(expected);
  });

  test('the FY2008 fatality count keeps the BSEE helicopter note and its period dates', () => {
    const row = one('us_ocs', 'fatalities', 2008, 'fiscal_year');
    expect(row.note).toMatch(/helicopter/);
    expect(row.unit).toBe('people');
    expect([row.period_start, row.period_end]).toEqual(['2007-10-01', '2008-09-30']);
  });

  test('UK hydrocarbon releases (dangerous occurrences) 2016 = 61, with the report locator and OGL attribution', () => {
    const r = result({ region: 'uk', category: 'dangerous_occurrences_hydrocarbon_releases', start_year: 2016, end_year: 2016 });
    expect(r.periods).toHaveLength(1);
    expect(r.periods[0].published_count).toBe(61);
    expect(r.periods[0].locator).toBe('figure 8, report page 14 (PDF page 16)');
    expect(r.source.licence).toBe('Open Government Licence v3.0');
    expect(r.source.required_attribution).toMatch(/Open Government Licence/);
  });

  test('HSE figure 9 reports release counts and uses production for rates', () => {
    const row = one('uk', 'releases_non_process', 2025, 'calendar_year');
    expect(row).toMatchObject({ published_count: 17, unit: 'incidents', locator: 'figure 9, report page 15 (PDF page 17)' });
    expect(doc).toMatch(/\brates\b[^.]*\bwork-hours or production\b/);
  });

  test('the built report names production, not installations, as a possible rate basis (HSE figure 9)', () => {
    const env = call({ region: 'uk', category: 'releases_non_process', start_year: 2016, end_year: 2025 }).structuredContent;
    const html = renderReport(JSON.stringify(env));
    expect(html).toContain('the exposure basis (such as work-hours or production) of any rate');
    expect(html).not.toMatch(/installations\) of any rate/);
  });

  test('HSE figures 8 and 9 count overlapping groups of UK releases', () => {
    const counts = ['releases_non_process', 'releases_minor', 'releases_significant', 'releases_major']
      .map(category => one('uk', category, 2025, 'calendar_year').published_count);
    expect(counts).toEqual([17, 36, 14, 0]);
    expect(counts.reduce((sum, n) => sum + n, 0)).toBe(67);
    const subset = one('uk', 'dangerous_occurrences_hydrocarbon_releases', 2025, 'calendar_year');
    expect(subset).toMatchObject({ published_count: 53, provisional: true });
    expect(doc).toMatch(/53 of (?:the |these )?67 releases[^.]*RIDDOR/);
  });
});

describe('offshore_incident_statistics ranges', () => {
  test('review round 2, point 1: 2019 fatalities are BSEE-published counts, not all under BSEE jurisdiction', () => {
    const out = call({ region: 'us_ocs', category: 'fatalities', start_year: 2019, end_year: 2019 }).structuredContent;
    expect(out.result.total_count).toBe(6);
    expect(out.result.periods[0].note).toMatch(/Two fatalities under BSEE jurisdiction.*FAA.*USCG/);
    const text = out.assumptions.join(' ');
    expect(text).not.toMatch(/reported under its jurisdiction/);
    expect(text).toMatch(/counts BSEE publishes/);
    expect(text).toMatch(/Not every count is under BSEE jurisdiction/);
  });

  test('review round 2, point 2: every spill period keeps BSEE footnote 1 (oil, drilling mud and other chemicals)', () => {
    const out = call({ region: 'us_ocs', category: 'spills_1_bbl_or_more', start_year: 2007, end_year: 2025 }).structuredContent;
    expect(out.result.n_periods).toBe(20);
    for (const row of out.result.periods) expect(row.note).toBe(SPILL_NOTE);
    const y2024 = result({ region: 'us_ocs', category: 'spills_1_bbl_or_more', start_year: 2024, end_year: 2024 });
    expect(y2024.total_count).toBe(13);
    expect(y2024.periods[0].note).toBe(SPILL_NOTE);
    // Other categories keep only their own footnotes.
    expect(result({ region: 'us_ocs', category: 'lifting', start_year: 2024, end_year: 2024 }).periods[0].note).toBeNull();
  });

  test('review round 2, point 3: 2017 alone is FY2017 plus the 2017 quarter, and the warning names only those', () => {
    const out = call({ region: 'us_ocs', category: 'lifting', start_year: 2017, end_year: 2017 }).structuredContent;
    expect(out.result.periods.map(r => [r.period_type, r.published_count])).toEqual([['fiscal_year', 97], ['fourth_quarter', 26]]);
    expect(out.result.total_count).toBe(123);
    const mix = out.warnings.find(w => w.startsWith('The range mixes'));
    expect(mix).toBe('The range mixes BSEE fiscal years (October to September, to FY2017) and the October to December 2017 '
      + 'quarter. Read each row with its period dates; do not treat the rows as equal years.');
    expect(mix).not.toMatch(/calendar/);
    const quarterOn = call({ region: 'us_ocs', category: 'lifting', start_year: 2017, end_year: 2018 }).structuredContent;
    expect(quarterOn.warnings.find(w => w.startsWith('The range mixes'))).toMatch(
      /^The range mixes BSEE fiscal years \(October to September, to FY2017\), the October to December 2017 quarter and calendar years \(from 2018\)\./);
    const yearText = require('../../mcp-server/tools/offshore-incident-statistics').inputSchema.properties.start_year.description;
    expect(yearText).toMatch(/October to December 2017 quarter, so 2017 alone returns two periods covering 15 months/);
    expect(yearText).toMatch(/from 2018 are calendar years/);
  });

  test('review round 2, point 4: the UK table is credited to scripts/hse/build_uk_offshore_statistics.py', () => {
    const out = call({ region: 'uk', category: 'injuries_fatal', start_year: 2016, end_year: 2016 }).structuredContent;
    expect(out.method.references.join(' ')).toMatch(/uk_offshore\/annual_counts\.csv, built by scripts\/hse\/build_uk_offshore_statistics\.py/);
    expect(doc).toMatch(/uk_offshore\/annual_counts\.csv`, built by `scripts\/hse\/build_uk_offshore_statistics\.py`/);
    expect(doc).not.toMatch(/and `data\/modules\/hse\/uk_offshore\/annual_counts\.csv`, built by `worldenergydata\.hse\.incident_statistics`/);
  });

  test('tools/list limits the 2017 fiscal year and quarter to the US on both year fields', () => {
    const { json } = server().post({ jsonrpc: '2.0', id: 1, method: 'tools/list' });
    const tool = json.result.tools.find(t => t.name === 'offshore_incident_statistics');
    const { start_year, end_year } = tool.inputSchema.properties;
    const uk = result({ region: 'uk', category: 'dangerous_occurrences_hydrocarbon_releases', start_year: 2017, end_year: 2017 });
    expect(uk.periods).toMatchObject([{
      period_type: 'calendar_year', period_start: '2017-01-01', period_end: '2017-12-31', published_count: 67,
    }]);
    expect([start_year.title, end_year.title]).toEqual([
      'First year, US 2017 = FY2017 + Q4 2017',
      'Last year, US 2017 = FY2017 + Q4 2017',
    ]);
  });

  test('2017 holds the fiscal year and the fourth quarter, in period order, with a mixed-period warning', () => {
    const out = call({ region: 'us_ocs', category: 'lifting', start_year: 2016, end_year: 2018 }).structuredContent;
    expect(out.result.periods.map(r => r.period_type)).toEqual(['fiscal_year', 'fiscal_year', 'fourth_quarter', 'calendar_year']);
    expect(out.result.total_count).toBe(out.result.periods.reduce((s, r) => s + r.published_count, 0));
    expect(out.warnings.join(' ')).toMatch(/mixes BSEE fiscal years/);
  });

  test('a published count that the workbook recount does not reproduce is flagged, and the published count is kept', () => {
    const out = call({ region: 'us_ocs', category: 'lifting', start_year: 2018, end_year: 2018 }).structuredContent;
    expect(out.result.periods[0]).toMatchObject({ published_count: 111, workbook_recount: 112 });
    expect(out.warnings.join(' ')).toMatch(/calendar_year 2018 the recount/);
  });

  test('the 2025 UK year is provisional and flagged', () => {
    const out = call({ region: 'uk', category: 'injuries_fatal', start_year: 2025, end_year: 2025 }).structuredContent;
    expect(out.result.periods[0].provisional).toBe(true);
    expect(out.warnings.join(' ')).toMatch(/provisional/);
  });

  test('a US category is refused for the UK', () => {
    const r = call({ region: 'uk', category: 'lifting', start_year: 2016, end_year: 2020 });
    expect(r.isError).toBe(true);
    expect(r.content[0].text).toMatch(/category: lifting is not a uk category/);
  });

  test('an altered table raises', () => {
    const tool = require('../../mcp-server/tools/offshore-incident-statistics');
    const fs = require('fs');
    const read = fs.readFileSync;
    jest.resetModules();
    const fresh = require('../../mcp-server/tools/offshore-incident-statistics');
    const spy = jest.spyOn(fs, 'readFileSync').mockImplementation((p, enc) => {
      const text = read(p, enc);
      return String(p).endsWith('offshore_incident_statistics_us.csv') ? text.replace(',153,', ',154,') : text;
    });
    try {
      expect(() => fresh.compute({ region: 'us_ocs', category: 'lifting', start_year: 2007, end_year: 2007 })).toThrow(/sha256/);
    } finally {
      spy.mockRestore();
    }
    expect(tool.name).toBe('offshore_incident_statistics');
  });
});

// Accepted input domain (review round 2): region and category are strings from their enums; start_year and end_year are
// whole numbers inside the table, or the decimal text of one (the server-wide coerce.js rule from PR #925). Everything
// else is refused by the server's own schema check (validate.js) before compute runs.
describe('offshore_incident_statistics input domain', () => {
  const base = { region: 'us_ocs', category: 'lifting', start_year: 2018, end_year: 2019 };
  const refused = args => call(args).isError === true;

  test.each([
    ['true', true], ['false', false], ['null', null], ['NaN', NaN], ['Infinity', Infinity], ['-Infinity', -Infinity],
    ['a fraction', 2018.5], ['fraction text', '2018.5'], ['malformed text', '2018x'], ['empty text', ''],
    ['a date', '2018-01-01'], ['a time', '12:00'], ['an ISO duration', 'P1D'], ['a complex value', '2018+1j'],
    ['a list', [2018]], ['an object', { year: 2018 }], ['a date object', new Date('2018-06-01')],
  ])('start_year refuses %s', (_, value) => {
    expect(refused({ ...base, start_year: value })).toBe(true);
    expect(refused({ ...base, end_year: value })).toBe(true);
  });

  test.each([
    ['true', true], ['null', null], ['NaN', NaN], ['a number', 1], ['an unknown name', 'lifting '], ['upper case', 'LIFTING'],
    ['empty text', ''], ['a list', ['lifting']],
  ])('region and category refuse %s', (_, value) => {
    expect(refused({ ...base, region: value })).toBe(true);
    expect(refused({ ...base, category: value })).toBe(true);
  });

  test('a missing field and an extra field are refused', () => {
    for (const key of Object.keys(base)) {
      const { [key]: _drop, ...rest } = base;
      expect(refused(rest)).toBe(true);
    }
    expect(refused({ ...base, unit: 'people' })).toBe(true);
  });

  test('a year sent as decimal text gives the same answer as the number', () => {
    const asNumber = result(base);
    const asText = result({ ...base, start_year: '2018', end_year: '2019' });
    expect(asText.total_count).toBe(asNumber.total_count);
    expect(asNumber.total_count).toBe(111 + 169);
  });
});
