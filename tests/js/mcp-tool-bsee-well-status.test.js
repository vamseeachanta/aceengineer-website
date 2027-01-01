/**
 * bsee_well_status: tests specific to this tool. Shared checks run in mcp-server.test.js.
 * Expected values are the issue #917 golden rows, read from the BSEE borehole file 5010.txt (retrieved 31 Dec 2026)
 * with grep, and agree with worldenergydata.bsee.borehole_status.mcp_tool; they are not the tool's own output.
 */
const { server } = require('./mcp-tools/_helpers');

const call = args => server().call('bsee_well_status', args);
const result = args => call(args).structuredContent.result;

describe('bsee_well_status golden rows (issue #917)', () => {
  test('API 608124005900: completed bore, WR 29, lease G16942', () => {
    const r = result({ api: '608124005900' });
    expect(r.found).toBe(true);
    expect(r.bores).toHaveLength(1);
    expect(r.bores[0]).toMatchObject({
      api12: '608124005900', status_code: 'COM', status_meaning: 'Borehole completed', spud_date: '2013-02-24',
      water_depth_ft: 5189, measured_depth_ft: 23217, true_vertical_depth_ft: 21452, surface_area: 'WR', surface_block: '0029',
      bottom_lease: 'G16942', surface_latitude: 26.932543, surface_longitude: -90.520195, masked_in_source: [],
    });
  });

  test('the datum caveat is specific to the borehole file layout', () => {
    // BSEE names the Gulf datum on its separate online query page.
    const out = call({ api: '608124005900' }).structuredContent;
    const labels = require('../../scripts/mcp/report-labels');
    const limits = require('../../mcp-server/tools/bsee-well-status').evidence.known_limits;
    for (const text of [out.validity_range.join(' '), limits.join(' '), labels.surface_latitude[0], labels.surface_longitude[0]]) {
      expect(text).toMatch(/layout.*datum|datum.*layout/i);
    }
  });

  test('a 10-digit API returns every bore under it, in API order', () => {
    const r = result({ api: '6081240020' });
    expect(r.bores.length).toBeGreaterThan(1);
    expect(r.bores.every(b => b.api12.startsWith('6081240020'))).toBe(true);
    expect(r.bores.map(b => b.api12)).toEqual([...r.bores.map(b => b.api12)].sort());
  });

  test('a leading-zero API keeps its zero: 012032016500, MO 827, 45 ft of water', () => {
    expect(result({ api: '012032016500' }).bores[0]).toMatchObject({
      api12: '012032016500', status_code: 'COM', water_depth_ft: 45, measured_depth_ft: 21678, surface_lease: 'S00538' });
  });

  test('an addition block keeps its letter: 427024000100, cell MUA0029, is area MU, block A0029', () => {
    // BSEE layout (https://www.data.bsee.gov/Main/HtmlPage.aspx?page=borehole): area 2 characters, block 6, no separator.
    expect(result({ api: '427024000100' }).bores[0]).toMatchObject({
      api12: '427024000100', status_code: 'PA', water_depth_ft: 240, surface_area: 'MU', surface_block: 'A0029',
      bottom_area: 'MU', bottom_block: 'A0029' });
  });

  test('every bore in the snapshot has a 2-letter area and a block', () => {
    const tool = require('../../mcp-server/tools/bsee-well-status');
    const { rows } = tool.loadSnapshot();
    const bad = [];
    for (let i = 0; i < rows.length; i += 1) {
      const api = rows[i]['API Well Number'];
      if (i && api.slice(0, 10) === rows[i - 1]['API Well Number'].slice(0, 10)) continue;
      for (const b of tool.compute({ api: api.slice(0, 10) }).result.bores) {
        for (const side of ['surface', 'bottom']) {
          if (!/^[A-Z]{2}$/.test(b[`${side}_area`]) || !/^[A-Z]?\d{4}[A-Z]?$/.test(b[`${side}_block`] || '')) bad.push(`${b.api12} ${side}`);
        }
      }
    }
    expect(bad.slice(0, 5)).toEqual([]);
    expect(bad).toHaveLength(0);
  });

  test('a masked depth is null and named, with a warning', () => {
    const out = call({ api: '177034089400' }).structuredContent;
    expect(out.result.bores[0]).toMatchObject({ measured_depth_ft: null, true_vertical_depth_ft: null,
      masked_in_source: ['BH Total MD', 'True Vertical Depth'] });
    expect(out.warnings.join(' ')).toMatch(/BSEE masks depths? of 177034089400/);
  });

  test('an unknown API returns found false, never an empty success', () => {
    const out = call({ api: '608124999999' }).structuredContent;
    expect(out.result).toMatchObject({ found: false, bores: [], not_found: 'API 608124999999 not found in the BSEE borehole snapshot' });
    expect(out.warnings[0]).toMatch(/not found/);
  });

  test('every answer names the file, its retrieval date and the snapshot age', () => {
    const out = call({ api: '608124005900' }).structuredContent;
    expect(out.result.source).toMatchObject({ address: 'https://www.data.bsee.gov/Well/Files/5010delimit.zip', retrieved: '2026-12-31' });
    expect(JSON.stringify(out)).toMatch(/the snapshot is \d+ days old on the day of this call/);
    expect(require('../../mcp-server/tools/bsee-well-status').ageDays('2026-12-31', new Date('2027-01-02T10:00:00Z'))).toBe(2);
  });
});

describe('bsee_well_status refusals', () => {
  test('direct lookups enforce the same API schema as the handler', () => {
    const { compute } = require('../../mcp-server/tools/bsee-well-status');
    const { RefusedInput } = require('../../mcp-server/tools/common');
    const invalid = ['', '60812400590', '６０８１２４００５９００', '608124005900\n', 608124005900,
      NaN, true, false, null, new Date(0), ['608124005900'], { real: 1, imaginary: 2 }];
    for (const api of invalid) expect(() => compute({ api })).toThrow(RefusedInput);
    expect(() => compute({})).toThrow(/api: field required/);
    expect(() => compute({ api: '608124005900', extra: null })).toThrow(/unknown field/);
  });

  test.each([
    [{ api: '60812400590' }, /api/],
    [{ api: '60812400590A' }, /api/],
    [{ api: '608124005900', depth_ft: 100 }, /depth_ft/],
    [{}, /api: field required/],
  ])('%j is refused', (args, message) => {
    const r = call(args);
    expect(r.isError).toBe(true);
    expect(r.content[0].text).toMatch(message);
  });

  test('an altered snapshot raises', () => {
    const zlib = require('zlib');
    const gunzip = zlib.gunzipSync;
    jest.resetModules();
    const fresh = require('../../mcp-server/tools/bsee-well-status');
    const spy = jest.spyOn(zlib, 'gunzipSync').mockImplementation(buf => Buffer.from(
      gunzip(buf).toString('utf8').replace(',23217,', ',23218,'), 'utf8'));
    try {
      expect(() => fresh.compute({ api: '608124005900' })).toThrow(/sha256/);
    } finally {
      spy.mockRestore();
    }
  });
});
