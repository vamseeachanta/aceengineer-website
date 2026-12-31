/**
 * offshore_operator_production: tests specific to this tool. Shared checks run in mcp-server.test.js.
 * Expected numbers come from scripts/mcp/build_offshore_operator_production.py (Python csv over the worldenergydata
 * table, tests/js/fixtures/offshore-operator-production-expected.json) and the issue #921 golden rows, not from the tool.
 */
const { server } = require('./mcp-tools/_helpers');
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

  test('the listed operators plus all others are compared with the published total', () => {
    const out = call({ region: 'US Gulf', year: 2019 }).structuredContent;
    expect(out.warnings.join(' ')).toMatch(/published region total is 2371.098 kboe\/d/);
    expect(out.result.all_other_operators.total_kboed).toBe(103.792);
  });

  test('Brazil carries the operator matching warning and the unconfirmed terms', () => {
    const out = call({ region: 'Brazil', year: 2025 }).structuredContent;
    expect(out.warnings.join(' ')).toMatch(/matched per field/);
    expect(out.warnings.join(' ')).toMatch(/to confirm before release/);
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
