/**
 * offshore_incident_statistics: tests specific to this tool. Shared checks run in mcp-server.test.js.
 * Expected counts are the issue #916 golden rows of the worldenergydata tables
 * (data/modules/hse/incident_statistics/annual_counts.csv, data/modules/hse/uk_offshore/annual_counts.csv), not the tool's.
 */
const { server } = require('./mcp-tools/_helpers');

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
});

describe('offshore_incident_statistics ranges', () => {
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
