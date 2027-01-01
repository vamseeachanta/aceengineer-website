/** First purchase prices from EIA PET.F000000__3.A and .M, pinned in worldenergydata. */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { ROOT, server, toolNamed } = require('./mcp-tools/_helpers');
const { RefusedInput } = require('../../mcp-server/tools/common');

const tool = toolNamed('oil_price_history');
const call = args => server().call(tool.name, args);
const result = args => call(args).structuredContent.result;
const refusal = args => {
  const r = call(args);
  expect(r.isError).toBe(true);
  return r.content[0].text;
};
const series = 'us_first_purchase';
const month = { series, start: '2020-03', end: '2020-03' };
const dataDir = path.join(ROOT, 'mcp-server/data');
const metadata = require('../../mcp-server/data/oil_price_history.json');

describe('oil_price_history', () => {
  test('WTI is neither offered nor served while redistribution is unresolved', () => {
    expect(refusal({ ...month, series: 'wti_spot_monthly' })).toMatch(/series: .*us_first_purchase/);
    expect(tool.inputSchema.properties.series.enum).toEqual([series]);
    expect(fs.existsSync(path.join(dataDir, 'oil_price_wti_monthly.csv'))).toBe(false);
    expect(metadata).not.toHaveProperty('licence');
    expect(metadata.withheld.wti_spot_monthly.licence).toMatch(/Thomson Reuters/);
    expect(metadata.withheld.wti_spot_monthly.licence).not.toMatch(/public domain/i);
  });

  test('the example uses the first six months and reports the earlier low on a tie', () => {
    expect(tool.example).toEqual({ series, start: '1974-01', end: '1974-06' });
    const r = result(tool.example);
    expect(r.n_periods).toBe(6);
    expect(r.mean_usd_per_bbl).toBeCloseTo(41.08 / 6, 12);
    expect(r.lowest).toEqual({ date: '1974-03', usd_per_bbl: 6.77 });
    expect(r.highest).toEqual({ date: '1974-01', usd_per_bbl: 6.95 });
  });

  test('a year on the monthly series covers January to December', () => {
    const r = result({ series, start: '2020', end: '2020' });
    expect(r.n_periods).toBe(12);
    expect(r.prices[2]).toEqual({ date: '2020-03', usd_per_bbl: 31.01 });
    expect(r.mean_usd_per_bbl).toBeCloseTo(436.42 / 12, 12);
  });

  test('US first purchase price 1859 is 16.00 USD/bbl (annual series)', () => {
    const r = result({ series, start: '1859', end: '1859', frequency: 'annual' });
    expect(r.prices).toEqual([{ date: '1859', usd_per_bbl: 16 }]);
    expect(r.frequency).toBe('annual');
  });

  test('first purchase has its own licence and both EIA series in the catalogue', () => {
    const r = result(month);
    expect(metadata.series[series].licence).toBe('US Government work, public domain');
    expect(r.source.licence).toBe(metadata.series[series].licence);
    expect(r.source.url).toBe('https://www.eia.gov/opendata/bulk/PET.zip');
    expect(r.source.terms).toBe('https://www.eia.gov/about/copyrights_reuse.php');
    expect(r.source.retrieved).toBe('2026-12-18');
    expect(r.source.last_period).toBe('2026-09');
    const entry = require('../../mcp-server/catalogue.json').tools.find(t => t.name === tool.name);
    expect(entry.method_references.join(' ')).toMatch(/PET\.F000000__3\.A and PET\.F000000__3\.M/);
  });

  test.each(['series', 'start', 'end', 'frequency'])('direct calls also validate %s', field => {
    for (const value of [NaN, null, false, true, 2020, new Int32Array([2020]), new Date(), {}, [], '', '2020-13', '2020\n']) {
      expect(() => tool.compute({ ...month, [field]: value })).toThrow(RefusedInput);
      expect(refusal({ ...month, [field]: value })).toContain(field);
    }
  });

  test.each([
    ['a monthly first purchase request before 1974',
      { series, start: '1973-12', end: '1974-01' }, /start: .*1974-01 to 2026-09.*annual/],
    ['a range after the file', { series, start: '2026-09', end: '2026-10' }, /end: .*1974-01 to 2026-09/],
    ['a partial last year requested as a full year', { series, start: '2026', end: '2026' }, /end: .*2026-09/],
    ['a range before the file', { series, start: '1858', end: '1859', frequency: 'annual' }, /start: .*1859 to 2025/],
    ['a reversed monthly range', { series, start: '2020-03', end: '2020-02' }, /end: .*before start.*1974-01 to 2026-09/],
    ['a reversed annual range', { series, start: '1860', end: '1859', frequency: 'annual' }, /end: .*before start.*1859 to 2025/],
    ['a month in an annual request', { series, start: '2020-01', end: '2020', frequency: 'annual' }, /start: .*YYYY/],
    ['month 13', { series, start: '2020-13', end: '2020-12' }, /start/],
    ['an unknown series', { ...month, series: 'brent_spot' }, /series/],
  ])('refuses %s', (label, args, pattern) => {
    expect(refusal(args)).toMatch(pattern);
  });

  test.each([
    ['a gap', text => text.replace(/monthly,2020-03,.*\n/, ''), /gap after 2020-02/],
    ['a missing price column', text => text.replace(/,[^,\n]+$/gm, ''), /header/],
    ['a missing monthly table', text => text.replace(/^monthly,.*\n/gm, ''), /monthly/],
    ['a month beyond the recorded end', text => text + 'monthly,2026-10,1.00\n', /monthly/],
    ['a non-finite price', text => text.replace('1859,16.00', '1859,NaN'), /invalid price/],
    ['a repeated year', text => text.replace('1860,9.59', '1859,9.59'), /repeated/],
    ['an extra column', text => text.replace('1859,16.00', '1859,16.00,extra'), /invalid/],
  ])('never caches a snapshot with %s even if re-pinned', (_, alter, error) => {
    const description = JSON.parse(JSON.stringify(metadata));
    const entry = description.series[series];
    const csv = path.join(dataDir, entry.csv);
    const changed = alter(fs.readFileSync(csv, 'utf8').replace(/\r\n/g, '\n'));
    entry.csv_sha256 = crypto.createHash('sha256').update(changed).digest('hex');
    entry.rows = changed.trimEnd().split('\n').length - 1;
    jest.isolateModules(() => {
      const { loadTables } = require('../../mcp-server/tools/oil-price-history');
      const read = fs.readFileSync;
      const spy = jest.spyOn(fs, 'readFileSync').mockImplementation((file, ...options) => {
        if (file === csv) return changed;
        if (file === path.join(dataDir, 'oil_price_history.json')) return JSON.stringify(description);
        return read(file, ...options);
      });
      try {
        expect(loadTables).toThrow(error);
        expect(loadTables).toThrow(error);
      } finally {
        spy.mockRestore();
      }
    });
  });
});
