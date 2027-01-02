/**
 * offshore_operator_production: tests specific to this tool. Shared checks run in mcp-server.test.js.
 * Expected numbers come from scripts/mcp/build_offshore_operator_production.py (Python csv over the worldenergydata
 * table, tests/js/fixtures/offshore-operator-production-expected.json) and BSEE's 2025 PDFs.
 */
const { server } = require('./mcp-tools/_helpers');
const { compute, example, inputSchema, loadTable } = require('../../mcp-server/tools/offshore-operator-production');
const { RefusedInput } = require('../../mcp-server/tools/common');
const expected = require('./fixtures/offshore-operator-production-expected.json');

const call = args => server().call('offshore_operator_production', args);
const result = args => call(args).structuredContent.result;

describe('offshore_operator_production golden rows (issue #921)', () => {
  test('the example reproduces the 2025 US Gulf rank file and annual summary', () => {
    expect(example).toEqual({ region: 'US Gulf', year: 2025, top_n: 2 });
    const r = result(example);
    const total = (710605340 + 756543342 / 6) / 365000;
    expect(r.region_total.total_kboed).toBeCloseTo(total, 3);
    expect(r.operators).toHaveLength(2);
    // BSEE PDRANKOP rows 00689 and 02481, barrels and Mcf before conversion.
    for (const [rank, operator, oil, gas] of [
      [1, 'Shell Offshore Inc.', 187946386 + 1594805, 7464298 + 195188383],
      [2, 'BP Exploration & Production Inc.', 144816275, 97755578],
    ]) {
      const row = r.operators[rank - 1];
      const production = (oil + gas / 6) / 365000;
      expect(row).toMatchObject({ operator, rank, share_of_region_pct: Math.round(1000 * production / total) / 10 });
      expect(row.liquids_kbd).toBeCloseTo(oil / 365000, 3);
      expect(row.gas_mmcfd).toBeCloseTo(gas / 365000, 1);
      expect(row.gas_kboed).toBeCloseTo(gas / 2190000, 3);
      expect(row.total_kboed).toBeCloseTo(production, 3);
    }
  });

  test.each(expected.cases.map(c => [c.label, c]))('%s matches the Python reading of the table', (label, c) => {
    const r = result(c.arguments);
    expect(r.region_total.total_kboed).toBe(c.expected.region_total_kboed);
    expect(r.operators.map(o => ({
      operator: o.operator, rank: o.rank, liquids_kbd: o.liquids_kbd, gas_mmcfd: o.gas_mmcfd, gas_kboed: o.gas_kboed,
      total_kboed: o.total_kboed, share_of_region_pct: o.share_of_region_pct,
    }))).toEqual(c.expected.operators);
  });
});

describe('offshore_operator_production source and allocation', () => {
  test('US Gulf boe uses the worldenergydata assumption on BSEE oil and gas volumes', () => {
    const out = call({ region: 'US Gulf', year: 2022 }).structuredContent;
    const total = (632150533 + 784646367 / 6) / 365000;
    expect(out.result.region_total.total_kboed).toBeCloseTo(total, 3);
    expect(out.method.description).toMatch(/BSEE publishes oil and gas volumes/);
    expect(out.method.description).toMatch(/worldenergydata assumes 6 Mcf per boe/);
    expect(out.method.description).not.toMatch(/regulator's rule|published region total/);
  });

  test('Norway keeps the source note for the selected operator and the remaining operators', () => {
    const r = result({ region: 'Norway', year: 2022, operator: 'OKEA ASA' });
    expect(r.operators[0].note).toMatch(/^Net saleable volumes.*31 Dec 2022/);
    expect(r.all_other_operators.note).toMatch(/^Sum of the remaining operators.*31 Dec 2022/);
  });

  test('Norway allocates the full year of net saleable production even after a transfer', () => {
    const out = call({ region: 'Norway', year: 2022, operator: 'OKEA ASA' }).structuredContent;
    expect(out.result.basis).toMatch(/net saleable.*before equity division/i);
    expect(out.result.basis).toMatch(/full year.*31 December 2022/);
    expect(out.assumptions.join(' ')).not.toMatch(/gross/i);
    expect(out.warnings.join(' ')).toMatch(/before the takeover/);
  });

  test.each([2020, 2023])('Norway %i explains the gap in year-end operator history', year => {
    const out = compute({ region: 'Norway', year });
    expect(out.result.basis).toMatch(/last operator.*none.*listed/i);
    expect(out.warnings.join(' ')).toMatch(/last operator/i);
  });

  test('Norway identifies the publisher of each series and supplies dated attribution', () => {
    const { result: r, references } = compute({ region: 'Norway', year: 2025 });
    expect(r.source.publisher).toMatch(/Norsk Petroleum/);
    expect(references[0]).toContain(`Norsk Petroleum: ${r.region_total.source_url}`);
    expect(references[1]).toMatch(/Sodir.*factpages.sodir.no/);
    expect(r.source.required_attribution).toContain(r.region_total.source_url);
    expect(r.source.required_attribution).toContain(r.source.retrieved);
    expect(r.source.terms).toContain('https://data.norge.no/nlod/en/2.0');
  });
});

describe('offshore_operator_production limits', () => {
  test('oil, gas and total come together with the region boe rule and the source terms', () => {
    const r = result({ region: 'Norway', year: 2019, operator: 'equinor energy as' });
    expect(r.operators).toHaveLength(1);
    expect(r.boe_rule).toBe('1 thousand Sm3 = 6.2898 boe');
    expect(r.source.required_attribution).toMatch(/NLOD/);
    expect(r.basis).toMatch(/^operated/);
  });

  test('an unknown operator is refused with near matches and no numbers', () => {
    const out = call({ region: 'US Gulf', year: 2024, operator: 'Shell' });
    expect(out.isError).toBe(true);
    expect(out.content[0].text).toMatch(/operator: Shell is not a listed US Gulf operator in 2024\. Near matches: .*Shell Offshore Inc\./);
  });

  test('the discrepancy warning identifies the calculated region total', () => {
    const out = call({ region: 'US Gulf', year: 2019 }).structuredContent;
    expect(out.warnings.join(' ')).toMatch(/calculated region total is 2371.098 kboe\/d/);
    expect(out.result.all_other_operators.total_kboed).toBe(103.792);
  });

  test.each([2019, 2020, 2021, 2022, 2023, 2024, 2025])('refuses Brazil %i before ranking', year => {
    const args = { region: 'Brazil', year, top_n: 2 };
    expect(() => compute(args)).toThrow(/region: must be one of/);
    const out = call(args);
    expect(out.isError).toBe(true);
    expect(out.structuredContent).toBeUndefined();
  });

  test('only released regions and their notes are shipped', () => {
    const { description, rows } = loadTable();
    const regions = ['US Gulf', 'Norway'];
    expect(inputSchema.properties.region.enum).toEqual(regions);
    expect(Object.keys(description.regions)).toEqual(regions);
    expect(new Set(rows.map(r => r.region))).toEqual(new Set(regions));
    expect(new Set(rows.map(r => r.note_id))).toEqual(new Set(Object.keys(description.notes)));
    expect(JSON.stringify([rows, description.notes, expected])).not.toMatch(/\bANP\b|gov\.br|Brazil/);
  });

  test('direct calls refuse invalid types in every field before ranking or slicing', () => {
    const args = { region: 'US Gulf', year: 2025, operator: 'Shell Offshore Inc.', top_n: 1 };
    expect(compute(args).result.operators[0].operator).toBe(args.operator);
    for (const field of Object.keys(args)) {
      for (const value of [true, false, null, NaN, Infinity, new Date(), { days: 1 }, { re: 2, im: 1 }, [null], ' ', '2x', '2025-01-01']) {
        expect(() => compute({ ...args, [field]: value })).toThrow(RefusedInput);
      }
    }
  });

  test.each([
    ['altered table', text => text.replace(',611.826,', ',611.827,'), /sha256/],
    ['missing column', text => text.replace('gas_mmcfd,', ''), /header/],
    ...['', ' ', 'NaN', '0x10', 'null', '1e500', '-1', '1+2i', '12:30'].map(value =>
      [`invalid volume "${value}"`, text => text.replace(',611.826,', `,${value},`), /invalid volume/]),
  ])('rejects %s', (label, edit, error) => {
    const fs = require('fs');
    const crypto = require('crypto');
    const read = fs.readFileSync;
    jest.resetModules();
    const fresh = require('../../mcp-server/tools/offshore-operator-production');
    const data = require('../../mcp-server/data/offshore_operator_production.json');
    const csv = edit(read(require.resolve('../../mcp-server/data/offshore_operator_production.csv'), 'utf8'));
    // Re-pin malformed inputs to exercise the parser, independently of the hash guard.
    const csv_sha256 = label === 'altered table' ? data.csv_sha256 : crypto.createHash('sha256').update(csv).digest('hex');
    const spy = jest.spyOn(fs, 'readFileSync').mockImplementation((p, enc) => {
      if (String(p).endsWith(data.csv)) return csv;
      if (String(p).endsWith('offshore_operator_production.json')) return JSON.stringify({ ...data, csv_sha256 });
      return read(p, enc);
    });
    try {
      expect(() => fresh.loadTable()).toThrow(error);
    } finally {
      spy.mockRestore();
    }
  });
});
