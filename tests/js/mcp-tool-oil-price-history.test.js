/**
 * oil_price_history: tests specific to this tool. Shared checks run in mcp-server.test.js.
 * Expected values are rows of the worldenergydata files (data/wti-monthly.csv and
 * data/modules/oil_price/us_crude_oil_first_purchase_price.csv), the golden cases of issue #922, not the tool's.
 */
const { server } = require('./mcp-tools/_helpers');

const call = args => server().call('oil_price_history', args);
const result = args => call(args).structuredContent.result;
const refusal = args => {
  const r = call(args);
  expect(r.isError).toBe(true);
  return r.content[0].text;
};

describe('oil_price_history', () => {
  test('WTI March 2020 is 29.21 USD/bbl (file row 2020-03-15)', () => {
    const r = result({ series: 'wti_spot_monthly', start: '2020-03', end: '2020-03' });
    expect(r.prices).toEqual([{ date: '2020-03', usd_per_bbl: 29.21 }]);
    expect(r.n_periods).toBe(1);
  });

  test('WTI mean 2015-01 to 2020-12 is 50.64 USD/bbl over 72 months', () => {
    const r = result({ series: 'wti_spot_monthly', start: '2015-01', end: '2020-12' });
    expect(r.n_periods).toBe(72);
    expect(r.mean_usd_per_bbl).toBeCloseTo(50.644444, 5);
    expect(r.prices[0].date).toBe('2015-01');
    expect(r.prices[71].date).toBe('2020-12');
    expect(r.lowest.usd_per_bbl).toBeLessThanOrEqual(r.mean_usd_per_bbl);
    expect(r.highest.usd_per_bbl).toBeGreaterThanOrEqual(r.mean_usd_per_bbl);
  });

  test('a year range on the monthly WTI series covers January to December', () => {
    const r = result({ series: 'wti_spot_monthly', start: '2020', end: '2020' });
    expect(r.n_periods).toBe(12);
    expect(r.prices[2]).toEqual({ date: '2020-03', usd_per_bbl: 29.21 });
  });

  test('US first purchase price 1859 is 16.00 USD/bbl (annual series)', () => {
    const r = result({ series: 'us_first_purchase', start: '1859', end: '1859', frequency: 'annual' });
    expect(r.prices).toEqual([{ date: '1859', usd_per_bbl: 16 }]);
    expect(r.frequency).toBe('annual');
  });

  test('US first purchase monthly starts in 1974', () => {
    const r = result({ series: 'us_first_purchase', start: '1974-01', end: '1974-02' });
    expect(r.prices).toEqual([{ date: '1974-01', usd_per_bbl: 6.95 }, { date: '1974-02', usd_per_bbl: 6.87 }]);
  });

  test('every answer names its source, terms and retrieval date', () => {
    const r = result({ series: 'wti_spot_monthly', start: '2020-03', end: '2020-03' });
    expect(r.source.url).toBe('https://www.eia.gov/dnav/pet/PET_PRI_SPT_S1_M.htm');
    expect(r.source.terms).toBe('https://www.eia.gov/about/copyrights_reuse.php');
    expect(r.source.retrieved).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(r.source.last_period).toBe('2026-11');
  });

  test.each([
    ['a monthly first purchase request before 1974',
      { series: 'us_first_purchase', start: '1973-12', end: '1974-01' }, /start: .*1974-01/],
    ['a range after the file', { series: 'wti_spot_monthly', start: '2026-11', end: '2027-01' }, /end: .*1986-01 to 2026-11/],
    ['a range before the file', { series: 'wti_spot_monthly', start: '1985-12', end: '1986-01' }, /start: .*1986-01 to 2026-11/],
    ['an end before the start', { series: 'wti_spot_monthly', start: '2020-03', end: '2020-01' }, /end: .*before start/],
    ['an annual WTI request', { series: 'wti_spot_monthly', start: '2020', end: '2020', frequency: 'annual' }, /frequency: /],
    ['a month in an annual request', { series: 'us_first_purchase', start: '2020-01', end: '2020', frequency: 'annual' }, /start: .*YYYY/],
    ['month 13', { series: 'wti_spot_monthly', start: '2020-13', end: '2020-12' }, /start/],
    ['an unknown series', { series: 'brent_spot', start: '2020', end: '2020' }, /series/],
  ])('refuses %s', (label, args, pattern) => {
    expect(refusal(args)).toMatch(pattern);
  });
});
