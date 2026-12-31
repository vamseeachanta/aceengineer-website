/**
 * eia_weekly_series: tests specific to this tool. Shared checks run in mcp-server.test.js.
 * Expected values are rows of the worldenergydata snapshot data/modules/eia/weekly/*.csv at 5eb09c52,
 * as worldenergydata.eia.weekly_series.mcp_tool returns them (issue #923), not the tool's.
 */
const { server } = require('./mcp-tools/_helpers');

const call = args => server().call('eia_weekly_series', args);
const result = args => call(args).structuredContent.result;
const refusal = args => {
  const r = call(args);
  expect(r.isError).toBe(true);
  return r.content[0].text;
};
const crude = (start_date, end_date) => ({ feed: 'petroleum_weekly', series: 'WCESTUS1', start_date, end_date });

describe('eia_weekly_series', () => {
  test('US crude stocks excluding SPR, 2026-11-20 to 2026-12-11: four weeks in thousand barrels', () => {
    const r = result(crude('2026-11-20', '2026-12-11'));
    expect(r.series_name).toBe('U.S. Ending Stocks excluding SPR of Crude Oil, Weekly');
    expect(r.unit).toBe('Thousand Barrels');
    expect(r.weeks).toEqual([
      { week_ending: '2026-11-20', value: 418906 },
      { week_ending: '2026-11-27', value: 422194 },
      { week_ending: '2026-12-04', value: 424555 },
      { week_ending: '2026-12-11', value: 422481 },
    ]);
    expect(r.n_weeks).toBe(4);
    expect(r.weeks_without_value).toEqual([]);
    expect(r.covered).toEqual({ first_week_ending: '1982-08-20', last_week_ending: '2026-12-11' });
  });

  test('Lower 48 working gas, 2026-11-25 to 2026-12-11: three weeks in Bcf', () => {
    const r = result({ feed: 'gas_storage_weekly', series: 'NW2_EPG0_SWO_R48_BCF', start_date: '2026-11-25', end_date: '2026-12-11' });
    expect(r.unit).toBe('Billion Cubic Feet');
    expect(r.weeks).toEqual([
      { week_ending: '2026-11-27', value: 3834 },
      { week_ending: '2026-12-04', value: 3811 },
      { week_ending: '2026-12-11', value: 3756 },
    ]);
  });

  test('refinery utilisation in spring 2020 keeps its decimals', () => {
    const r = result({ feed: 'petroleum_weekly', series: 'WPULEUS3', start_date: '2020-03-27', end_date: '2020-04-17' });
    expect(r.unit).toBe('Percent');
    expect(r.weeks.map(x => x.value)).toEqual([82.3, 75.6, 69.1, 67.6]);
  });

  test('a week without a published value is listed, not filled', () => {
    const r = result({ feed: 'petroleum_weekly', series: 'WRPUPUS2', start_date: '1991-04-26', end_date: '1991-05-10' });
    expect(r.weeks.map(x => x.week_ending)).toEqual(['1991-04-26', '1991-05-10']);
    expect(r.weeks_without_value).toEqual(['1991-05-03']);
  });

  test('every answer names its source, release and retrieval dates', () => {
    const r = result(crude('2026-12-11', '2026-12-11'));
    expect(r.source.address).toBe('https://www.eia.gov/opendata/bulk/PET.zip');
    expect(r.source.licence_url).toBe('https://www.eia.gov/about/copyrights_reuse.php');
    expect(r.source.release_date).toBe('2026-12-16T20:04:45-05:00');
    expect(r.source.retrieved_utc).toBe('2026-12-19T12:46:49+00:00');
    expect(call(crude('2026-12-11', '2026-12-11')).structuredContent.warnings.join(' ')).toMatch(/last week on file/);
  });

  test.each([
    ['an end after the weeks held', crude('2026-12-01', '2027-01-01'), /end_date: .*1982-08-20 to 2026-12-11/],
    ['a start before the weeks held', crude('1982-08-01', '1982-09-01'), /start_date: .*1982-08-20 to 2026-12-11/],
    ['a series of the other feed', { ...crude('2026-12-01', '2026-12-11'), feed: 'gas_storage_weekly' }, /series: .*not held for gas_storage_weekly/],
    ['a range over 530 weeks', crude('2000-01-01', '2012-01-01'), /end_date: .*530 weeks/],
    ['an end before the start', crude('2026-12-12', '2026-12-11'), /end_date: .*before start_date/],
    ['a range with no week ending in it', crude('2026-12-05', '2026-12-10'), /end_date: .*no published week/],
    ['a day that is not in the calendar', crude('2026-02-30', '2026-12-10'), /start_date: .*not a calendar date/],
  ])('refuses %s', (label, args, pattern) => {
    expect(refusal(args)).toMatch(pattern);
  });
});
