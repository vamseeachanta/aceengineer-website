/**
 * offshore_operator_production: tests specific to this tool. Shared checks run in mcp-server.test.js.
 * Expected numbers come from scripts/mcp/build_offshore_operator_production.py (Python csv over the worldenergydata
 * table, tests/js/fixtures/offshore-operator-production-expected.json) and the issue #921 golden rows, not from the tool.
 */
const { server } = require('./mcp-tools/_helpers');
const { compute } = require('../../mcp-server/tools/offshore-operator-production');
const { RefusedInput } = require('../../mcp-server/tools/common');
const { notes } = require('../../mcp-server/data/offshore_operator_production.json');
const expected = require('./fixtures/offshore-operator-production-expected.json');

const call = args => server().call('offshore_operator_production', args);
const result = args => call(args).structuredContent.result;

describe('offshore_operator_production golden rows (issue #921)', () => {
  test('Brazil 2025 rank 1: 3,347.831 kb/d, 5,284.5 MMcf/d, 4,289.046 kboe/d, 92.2 % of 4,654.191 kboe/d', () => {
    const r = result({ region: 'Brazil', year: 2025, top_n: 2 });
    expect(r.region_total.total_kboed).toBe(4654.191);
    expect(r.operators[0]).toMatchObject({
      rank: 1, liquids_kbd: 3347.831, gas_mmcfd: 5284.5, total_kboed: 4289.046, share_of_region_pct: 92.2,
    });
    expect(r.operators[1]).toMatchObject({ rank: 2, total_kboed: 79.57 });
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
    expect(r.operators[0].note).toBe(notes.n62);
    expect(r.all_other_operators.note).toBe(notes.n63);
  });

  test('Norway allocates the full year of net saleable production even after a transfer', () => {
    const out = call({ region: 'Norway', year: 2022, operator: 'OKEA ASA' }).structuredContent;
    expect(out.result.basis).toMatch(/net saleable.*before equity division/i);
    expect(out.result.basis).toMatch(/full year.*31 December 2022/);
    expect(out.assumptions.join(' ')).not.toMatch(/gross/i);
    expect(out.warnings.join(' ')).toMatch(/before the takeover/);
  });

  test.each([2019, 2020, 2021, 2022, 2023])('Brazil %i uses the operator of each well each month', year => {
    const out = call({ region: 'Brazil', year, operator: 'Petrobras' }).structuredContent;
    expect(out.assumptions.join(' ')).toMatch(/operator of each well in each month/i);
    expect(out.result.operators[0].note).toBe(notes.n40);
    expect(out.warnings.join(' ')).not.toMatch(/matched per field|register/);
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

  test.each([2024, 2025])('Brazil %i warns about field matching and unconfirmed terms', year => {
    const out = call({ region: 'Brazil', year }).structuredContent;
    expect(out.result.operators[0].note).toBe(notes.n50);
    expect(out.warnings.join(' ')).toMatch(/December 2023.*register/);
    expect(out.warnings.join(' ')).toMatch(/matched per field/);
    expect(out.warnings.join(' ')).toMatch(/to confirm before release/);
  });

  test('direct calls refuse invalid types in every field before ranking or slicing', () => {
    const args = { region: 'Brazil', year: 2020, operator: 'Petrobras', top_n: 1 };
    for (const field of Object.keys(args)) {
      for (const value of [true, false, null, NaN, Infinity, new Date(), { days: 1 }, { re: 2, im: 1 }, [null], '2x']) {
        expect(() => compute({ ...args, [field]: value })).toThrow(RefusedInput);
      }
    }
  });

  test('an altered table raises', () => {
    const fs = require('fs');
    const read = fs.readFileSync;
    jest.resetModules();
    const fresh = require('../../mcp-server/tools/offshore-operator-production');
    const spy = jest.spyOn(fs, 'readFileSync').mockImplementation((p, enc) => {
      const text = read(p, enc);
      return String(p).endsWith('offshore_operator_production.csv') ? text.replace(',4289.046,', ',4289.047,') : text;
    });
    try {
      expect(() => fresh.compute({ region: 'Brazil', year: 2025 })).toThrow(/sha256/);
    } finally {
      spy.mockRestore();
    }
  });
});
