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

  // EIA removed propylene held at terminals from WPRSTUS1 back to the week ending 2015-01-02 only; the earlier
  // 880 weeks equal its inclusive series W_EPLLPZ_SAE_NUS_MBBL (75650 on 2015-01-02 against 72005 here).
  const propane = (start_date, end_date) => ({ feed: 'petroleum_weekly', series: 'WPRSTUS1', start_date, end_date });
  const inclusive = /including propylene held at terminals/;
  const exclusive = /excluding propylene held at terminals/;

  test('propane across 2015-01-02: values as published, each period labelled, the change warned', () => {
    const out = call(propane('2014-12-26', '2015-01-02')).structuredContent;
    expect(out.result.weeks).toEqual([
      { week_ending: '2014-12-26', value: 77244 },
      { week_ending: '2015-01-02', value: 72005 },
    ]);
    const defs = out.result.inventory_definitions;
    expect(defs.map(d => [d.first_week_ending, d.last_week_ending])).toEqual([['2014-12-26', '2014-12-26'], ['2015-01-02', '2015-01-02']]);
    expect(defs[0].definition).toMatch(inclusive);
    expect(defs[1].definition).toMatch(exclusive);
    const warned = out.warnings.join(' ');
    expect(warned).toMatch(/crosses EIA's change of definition at the week ending 2015-01-02/);
    expect(75650 - 72005).toBe(3645);
    expect(warned).toMatch(/75650 .* 72005 thousand barrels, a difference of 3645/);
    expect(out.method.references.join(' ')).toMatch(/pet_sum_sndw_a_epllpz_sae_mbbl_w\.htm/);
  });

  test('propane in 1993 is labelled as including propylene at terminals', () => {
    const out = call(propane('1993-03-05', '1993-06-30')).structuredContent;
    expect(out.result.inventory_definitions).toHaveLength(1);
    expect(out.result.inventory_definitions[0]).toMatchObject({ first_week_ending: '1993-03-05', last_week_ending: '1993-04-30' });
    expect(out.result.inventory_definitions[0].definition).toMatch(inclusive);
    expect(out.warnings.join(' ')).toMatch(/before 2015-01-02: they include propylene held at terminals/);
  });

  test('propane from 2015-01-02 on carries the exclusive definition and no definition warning', () => {
    const out = call(propane('2015-01-02', '2015-01-09')).structuredContent;
    expect(out.result.inventory_definitions).toHaveLength(1);
    expect(out.result.inventory_definitions[0].definition).toMatch(exclusive);
    expect(out.warnings.join(' ')).not.toMatch(/propylene/);
  });

  test('880 propane weeks before 2015-01-02 carry the inclusive definition', () => {
    const { values } = require('../../mcp-server/tools/eia-weekly-series').loadSnapshot();
    const cut = Date.parse('2015-01-02T00:00:00Z') / 86400000;
    expect([...values.petroleum_weekly.WPRSTUS1.keys()].filter(d => d < cut)).toHaveLength(880);
  });

  test('total stocks across 2015-01-02 keep both values and identify the assumed earlier basis in the report', () => {
    const args = { ...crude('2014-12-26', '2015-01-02'), series: 'WTTSTUS1' };
    const out = call(args).structuredContent;
    expect(out.result.weeks).toEqual([
      { week_ending: '2014-12-26', value: 1797611 },
      { week_ending: '2015-01-02', value: 1802762 },
    ]);
    expect(out.result.inventory_definitions).toEqual([
      { first_week_ending: '2014-12-26', last_week_ending: '2014-12-26', definition: expect.stringMatching(/including propylene held at terminals.*assumed/i) },
      { first_week_ending: '2015-01-02', last_week_ending: '2015-01-02', definition: expect.stringMatching(exclusive) },
    ]);
    expect(out.warnings).toEqual([expect.stringMatching(/crosses.*2015-01-02.*assumed.*propylene/i)]);
    expect(out.method.references.join(' ')).toContain('pet_stoc_wstk_dcu_nus_w.htm');
    expect(out.assumptions.join(' ')).toMatch(/WTTSTUS1.*assumed/i);
    const { evidence } = require('../../mcp-server/tools/eia-weekly-series');
    expect(evidence.known_limits).toContainEqual(expect.stringMatching(/WTTSTUS1.*2015-01-02.*assumed/i));
    const { answer } = require('../../scripts/mcp/report-tools/eia_weekly_series');
    expect(answer(args, out.result, String)).toMatch(/WTTSTUS1.*including propylene.*assumed.*excluding propylene/i);
  });

  test('total stocks before the revision warn about an assumption without claiming the EIA name excludes propylene', () => {
    const out = call({ ...crude('2014-12-19', '2015-01-01'), series: 'WTTSTUS1' }).structuredContent;
    expect(out.result.inventory_definitions).toEqual([{
      first_week_ending: '2014-12-19', last_week_ending: '2014-12-26',
      definition: expect.stringMatching(/including propylene held at terminals.*assumed/i),
    }]);
    expect(out.warnings).toEqual([expect.stringMatching(/before 2015-01-02.*assumed.*propylene/i)]);
    expect(out.warnings[0]).not.toMatch(/crosses|series name/i);
  });

  test('only returned weeks determine whether total stocks cross the revision', () => {
    const out = call({ ...crude('2015-01-01', '2015-01-09'), series: 'WTTSTUS1' }).structuredContent;
    expect(out.result.inventory_definitions).toEqual([{
      first_week_ending: '2015-01-02', last_week_ending: '2015-01-09', definition: expect.stringMatching(exclusive),
    }]);
    expect(out.warnings).toEqual([]);
  });

  test('total stocks can warn about both the 2015 revision and the September 2016 anomaly', () => {
    const out = call({ ...crude('2014-12-26', '2016-09-30'), series: 'WTTSTUS1' }).structuredContent;
    expect(out.warnings).toEqual(expect.arrayContaining([
      expect.stringMatching(/crosses.*2015-01-02/), expect.stringMatching(/2016-09-30.*lease stocks/),
    ]));
  });

  test('total stocks retain the published values and flag the possible break in comparability', () => {
    const out = call({ ...crude('2016-09-23', '2016-10-07'), series: 'WTTSTUS1' }).structuredContent;
    expect(out.result.weeks.map(w => w.value)).toEqual([2052596, 2010784, 2036318]);
    expect(out.warnings).toEqual([expect.stringMatching(/WTTSTUS1.*2016-09-30.*assumed.*lease stocks/i)]);
    expect(out.method.references.join(' ')).toContain('id=28292');
    const { evidence } = require('../../mcp-server/tools/eia-weekly-series');
    expect(evidence.known_limits.join(' ')).toMatch(/WTTSTUS1.*2016-09-30/);
  });

  test('the total stock warning includes either endpoint and the single week only for the affected series', () => {
    for (const [start, end] of [['2016-09-23', '2016-09-30'], ['2016-09-30', '2016-10-07'], ['2016-09-30', '2016-09-30']]) {
      const args = { ...crude(start, end), series: 'WTTSTUS1' };
      expect(call(args).structuredContent.warnings.join(' ')).toMatch(/2016-09-30/);
    }
    for (const [start, end] of [['2016-09-23', '2016-09-29'], ['2016-10-01', '2016-10-07']]) {
      expect(call({ ...crude(start, end), series: 'WTTSTUS1' }).structuredContent.warnings).toEqual([]);
    }
    expect(call(crude('2016-09-23', '2016-10-07')).structuredContent.warnings).toEqual([]);
  });

  test('the definition is explicitly assumed for series without a verified history', () => {
    const out = call(crude('2016-09-23', '2016-10-07')).structuredContent;
    expect(out.assumptions.join(' ')).toMatch(/inventory_definitions.*assumed/i);
  });

  test('the loader rejects a completely empty series even with a matching CSV digest', () => {
    const fs = require('node:fs');
    const crypto = require('node:crypto');
    const folder = '../../mcp-server/data/';
    const meta = JSON.parse(fs.readFileSync(require.resolve(folder + 'eia_weekly_series.json'), 'utf8'));
    const entry = meta.feeds.petroleum_weekly;
    const csv = fs.readFileSync(require.resolve(folder + entry.csv), 'utf8')
      .replace(/\r\n/g, '\n').replace(/^(\d{4}-\d{2}-\d{2}),[^,]*/gm, '$1,');
    entry.csv_sha256 = crypto.createHash('sha256').update(csv).digest('hex');
    jest.isolateModules(() => {
      const { loadSnapshot } = require('../../mcp-server/tools/eia-weekly-series');
      const read = fs.readFileSync;
      const spy = jest.spyOn(fs, 'readFileSync').mockImplementation((file, ...args) => {
        if (file.endsWith(entry.csv)) return csv;
        if (file.endsWith('eia_weekly_series.json')) return JSON.stringify(meta);
        return read(file, ...args);
      });
      try {
        expect(loadSnapshot).toThrow(/WCESTUS1.*no values/);
      } finally {
        spy.mockRestore();
      }
    });
  });

  test('a series without a change of definition gives its EIA name as the one definition', () => {
    const r = result(crude('2026-11-20', '2026-12-11'));
    expect(r.inventory_definitions).toEqual([{ first_week_ending: '2026-11-20', last_week_ending: '2026-12-11', definition: r.series_name }]);
  });

  test('the report sentence gives the propane definition of each period, not only the EIA name', () => {
    const { answer } = require('../../scripts/mcp/report-tools/eia_weekly_series');
    const args = propane('2014-12-26', '2015-01-02');
    const text = answer(args, result(args), String);
    expect(text).toMatch(/^WPRSTUS1 \(2014-12-26 to 2014-12-26: Propane and propylene stocks including propylene held at terminals/);
    expect(text).toMatch(/2015-01-02 to 2015-01-02: Propane and propylene stocks excluding propylene held at terminals/);
    expect(text).not.toMatch(/Excluding Propylene at Terminal, Weekly/);
    const crudeText = answer(crude('2026-11-20', '2026-12-11'), result(crude('2026-11-20', '2026-12-11')), String);
    expect(crudeText).toBe('U.S. Ending Stocks excluding SPR of Crude Oil, Weekly: 4 weeks from 2026-11-20 (418906) to 2026-12-11 (422481), in Thousand Barrels.');
  });

  test('the report sentence says "1 week" for a single-week result', () => {
    const { answer } = require('../../scripts/mcp/report-tools/eia_weekly_series');
    const args = crude('2026-12-11', '2026-12-11');
    expect(answer(args, result(args), String)).toBe('U.S. Ending Stocks excluding SPR of Crude Oil, Weekly: 1 week from 2026-12-11 (422481) to 2026-12-11 (422481), in Thousand Barrels.');
  });

  test.each([
    ['an end after the weeks held', crude('2026-12-01', '2027-01-01'), /end_date: .*1982-08-20 to 2026-12-11/],
    ['a start before the weeks held', crude('1982-08-01', '1982-09-01'), /start_date: .*1982-08-20 to 2026-12-11/],
    ['a series of the other feed', { ...crude('2026-12-01', '2026-12-11'), feed: 'gas_storage_weekly' }, /series: .*not held for gas_storage_weekly/],
    ['a range over 530 weeks', crude('2000-01-01', '2012-01-01'), /end_date: .*530 weeks/],
    ['an end before the start', crude('2026-12-12', '2026-12-11'), /end_date: .*before start_date/],
    ['a range with no week ending in it', crude('2026-12-05', '2026-12-10'), /end_date: .*no published week/],
    ['a day that is not in the calendar', crude('2026-02-30', '2026-12-10'), /start_date: .*not a calendar date/],
    ['a Boolean date', { ...propane('2014-12-26', '2015-01-02'), start_date: true }, /start_date: /],
    ['a number date', { ...propane('2014-12-26', '2015-01-02'), end_date: 20150102 }, /end_date: /],
    ['a null date', { ...propane('2014-12-26', '2015-01-02'), start_date: null }, /start_date: /],
    ['a timestamp', { ...propane('2014-12-26', '2015-01-02'), end_date: '2015-01-02T00:00' }, /end_date: /],
    ['a padded date', { ...propane('2014-12-26', '2015-01-02'), start_date: ' 2014-12-26' }, /start_date: /],
    ['a number series', { ...propane('2014-12-26', '2015-01-02'), series: 1 }, /series: /],
    ['a feed list', { ...propane('2014-12-26', '2015-01-02'), feed: ['petroleum_weekly'] }, /feed: /],
  ])('refuses %s', (label, args, pattern) => {
    expect(refusal(args)).toMatch(pattern);
  });
});
