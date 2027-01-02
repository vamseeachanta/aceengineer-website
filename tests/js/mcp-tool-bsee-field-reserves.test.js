/**
 * bsee_field_reserves: tests specific to this tool. Shared checks run in mcp-server.test.js.
 * The MC807 values are the 2024 row of the BOEM workbook (2024 Hist.zip, sheet 2024 OFFLDHIST, retrieved 31 Dec 2026),
 * read from the source and divided by 1,000,000 by hand; remaining = original - cumulative holds in the row.
 * The synthetic cases are those of worldenergydata tests/fixtures/mcp/bsee_field_reserves.json (rows of
 * tests/fixtures/bsee/fieldreserves/synthetic_history.csv); they are the engine's values, not the tool's.
 */
const zlib = require('zlib');
const { server } = require('./mcp-tools/_helpers');
const tool = require('../../mcp-server/tools/bsee-field-reserves');
const { renderReport } = require('../../scripts/mcp-report');
const { RefusedInput } = require('../../mcp-server/tools/common');

const call = args => server().call('bsee_field_reserves', args);
const result = args => call(args).structuredContent.result;

// The worldenergydata synthetic rows in the snapshot layout (write_field_reserves_snapshot).
const HEADER = 'FIELD_NAME_CODE,YEAR,DISCOVERY_YEAR,ORIGINAL_OIL_RESERVES,ORIGINAL_GAS_RESERVES,ORIGINAL_BOE,CUMULATIVE_OIL,'
  + 'CUMULATIVE_GAS,CUMULATIVE_BOE,REMAINING_OIL_RESERVES,REMAINING_GAS_RESERVES,REMAINING_BOE,FIELD_CLASS';
const SYNTHETIC = [HEADER,
  'ZZ001,2022,2020,100.0,560.0,200.0,10.0,56.0,20.0,90.0,504.0,180.0,PDP',
  'ZZ001,2023,2020,120.0,560.0,220.0,20.0,112.0,40.0,100.0,448.0,180.0,PDP',
  'ZZ002,2023,2021,0.0,560.0,100.0,0.0,0.0,0.0,0.0,560.0,100.0,PDP', ''].join('\n');

function synthetic(text = SYNTHETIC, rows = 3) {
  const crypto = require('crypto');
  const packed = zlib.gzipSync(Buffer.from(text, 'utf8'));
  const hash = data => crypto.createHash('sha256').update(data).digest('hex');
  return tool.parseSnapshot(packed, {
    csv_sha256: hash(Buffer.from(text, 'utf8')), gz_sha256: hash(packed), rows,
    source: {
      dataset: 'Synthetic reserve history rows', address: 'https://www.data.boem.gov/FieldReserves/Files/2024%20Hist.zip', member: 'synthetic',
      sheet: 'synthetic', member_modified: '2026-10-11T00:00:00', retrieved_utc: '2026-10-11T00:00:00Z', terms_url: 'none',
    },
  });
}

describe('bsee_field_reserves on the BOEM 2024 reserve history', () => {
  test('MC807: latest estimate as of 2024, in MMbbl and Bcf', () => {
    const r = result({ field: 'MC807' });
    expect(r).toMatchObject({
      field_code: 'MC807', field_name: 'MC807', discovery_year: 1989, field_class: 'PDP', as_of_year: 2024,
      original_oil_mmbbl: 2102.900219, original_gas_bcf: 2657.588093, remaining_oil_mmbbl: 303.624668, remaining_gas_bcf: 373.889038,
    });
    const last = r.history[r.history.length - 1];
    expect(last).toEqual({
      year: 2024, field_class: 'PDP', original_oil_bbl: 2102900219, original_gas_mcf: 2657588093, original_boe_bbl: 2575780666,
      cumulative_oil_bbl: 1799275551, cumulative_gas_mcf: 2283699055, cumulative_boe_bbl: 2205627696,
      remaining_oil_bbl: 303624668, remaining_gas_mcf: 373889038, remaining_boe_bbl: 370152970,
    });
    expect(last.original_oil_bbl - last.cumulative_oil_bbl).toBe(last.remaining_oil_bbl);
    expect(r.history.map(h => h.year)).toEqual([...r.history.map(h => h.year)].sort((a, b) => a - b));
  });

  test('EI330 keeps the BOEM figures and flags both 2024 imbalances in the reply and reports', () => {
    const out = call({ field: 'EI330' }).structuredContent;
    expect(out.result.history.at(-1)).toMatchObject({
      year: 2024, original_oil_bbl: 501101590, cumulative_oil_bbl: 533410178, remaining_oil_bbl: 31314736,
      original_gas_mcf: 1984710181, cumulative_gas_mcf: 1994413913, remaining_gas_mcf: 65469503,
    });
    expect(out.result).toMatchObject({ remaining_oil_mmbbl: 31.314736, remaining_gas_bcf: 65.469503 });
    expect(out.warnings).toEqual([
      expect.stringMatching(/EI330.*2024.*oil.*-32,308,588 bbl.*31,314,736 bbl/),
      expect.stringMatching(/EI330.*2024.*gas.*-9,703,732 Mcf.*65,469,503 Mcf/),
    ]);
    const report = server().call('write_report', { results: [out] }).structuredContent.result;
    for (const text of [renderReport(JSON.stringify(out)), report.markdown, report.html]) {
      for (const warning of out.warnings) expect(text).toContain(warning);
    }
  });

  test('MC807 history reflects the 2024 vintage and only the available years', () => {
    const out = call({ field: 'MC807' }).structuredContent;
    expect(out.result.history.find(row => row.year === 2008).remaining_oil_bbl).toBe(501350586);
    expect(out.result.history.slice(-3).map(row => row.year)).toEqual([2019, 2023, 2024]);
    expect(out.warnings).toEqual([]);
    expect(out.assumptions.join(' ')).toMatch(/2024 vintage.*may differ from earlier publications/);
    expect(out.method.description).toMatch(/every available year/);
    expect(out.result.notes.join(' ')).toMatch(/2024 vintage.*2020.*2022/);
  });

  test('direct lookups enforce the field schema before normalising the code', () => {
    for (const field of ['MC\t807', 'MC807\n', 'MC807        ', '2024-12-31', '12:00', '1+2j', true, false,
      NaN, null, undefined, new Date(), new Int32Array([807]), 807, {}, []]) {
      expect(() => tool.compute({ field })).toThrow(RefusedInput);
    }
  });

  test('case and spaces in the code are ignored', () => {
    expect(result({ field: ' mc 807 ' })).toEqual({ ...result({ field: 'MC807' }), query: { field: ' mc 807 ' } });
  });

  test('every answer names the file, its retrieval date and the snapshot age', () => {
    const out = call({ field: 'MC807' }).structuredContent;
    expect(out.result.source).toMatchObject({
      address: 'https://www.data.boem.gov/FieldReserves/Files/2024%20Hist.zip', retrieved_utc: expect.stringMatching(/^2026-12-31T/),
      archive_sha256: expect.stringMatching(/^[0-9a-f]{64}$/),
    });
    expect(JSON.stringify(out.validity_range)).toMatch(/the snapshot is \d+ days old on the day of this call/);
    expect(tool.ageDays('2026-12-31T10:55:09Z', new Date('2027-01-02T01:00:00Z'))).toBe(2);
  });

  test('a partial code is refused with the candidate fields, never guessed', () => {
    const r = call({ field: 'MC80' });
    expect(r.isError).toBe(true);
    expect(r.content[0].text).toMatch(/MC80 is not one field code; \d+ fields match: .*MC807/);
  });

  test('an unknown code is refused', () => {
    const r = call({ field: 'QQ123' });
    expect(r.isError).toBe(true);
    expect(r.content[0].text).toMatch(/No field QQ123 in the BOEM reserve history/);
  });

  test('the naming rule is stated as usual only: TS001 is refused, Tiger Shoal is TS000', () => {
    const r = call({ field: 'TS001' });
    expect(r.isError).toBe(true);
    expect(r.content[0].text).toMatch(/it is usually the area code and block of the discovery, such as MC807/);
    for (const code of ['TS000', 'LP000', 'CP000', 'BM002']) expect(result({ field: code }).field_code).toBe(code);
  });

  test.each([[{ field: '807' }, /field/], [{ field: 'MC807', year: 2020 }, /year/], [{}, /field: field required/]])(
    '%j is refused by the schema', (args, message) => {
      const r = call(args);
      expect(r.isError).toBe(true);
      expect(r.content[0].text).toMatch(message);
    },
  );
});

describe('bsee_field_reserves on the worldenergydata synthetic rows', () => {
  const snapshot = synthetic();

  test('ZZ001: the engine fixture values', () => {
    const { result: r } = tool.compute({ field: 'ZZ001' }, snapshot);
    expect(r).toMatchObject({
      field_code: 'ZZ001', discovery_year: 2020, field_class: 'PDP', as_of_year: 2023,
      original_oil_mmbbl: 0.00012, original_gas_bcf: 0.00056, remaining_oil_mmbbl: 0.0001, remaining_gas_bcf: 0.000448,
    });
    expect(r.history.map(h => [h.year, h.original_oil_bbl, h.remaining_gas_mcf])).toEqual([[2022, 100, 504], [2023, 120, 448]]);
    expect(tool.compute({ field: 'zz 001' }, snapshot).result.field_code).toBe('ZZ001');
  });

  test('ZZ00 lists ZZ001 and ZZ002 and QQ123 has no match, as in the engine', () => {
    expect(() => tool.compute({ field: 'ZZ00' }, snapshot)).toThrow('ZZ00 is not one field code; 2 fields match: ZZ001, ZZ002');
    expect(() => tool.compute({ field: 'QQ123' }, snapshot)).toThrow(/^No field QQ123 in the BOEM reserve history/);
  });

  test('a blank oil column stays null and does not hide an earlier gas imbalance', () => {
    const lines = SYNTHETIC.trimEnd().split('\n').map(line => line.split(','));
    for (const row of lines.slice(1)) row[9] = '';
    lines[1][10] = '500.0'; // 560 - 56 = 504 Mcf, even though the latest year balances.
    const text = lines.map(row => row.join(',')).join('\n');
    const out = tool.compute({ field: 'ZZ001' }, synthetic(text));
    expect(out.result.remaining_oil_mmbbl).toBeNull();
    expect(out.result.history.map(row => row.remaining_oil_bbl)).toEqual([null, null]);
    expect(out.warnings).toEqual([expect.stringMatching(/ZZ001.*2022.*gas.*504 Mcf.*500 Mcf/)]);
    expect(tool.compute({ field: 'ZZ002' }, snapshot).warnings).toEqual([]);
    expect(() => synthetic(text.replace('REMAINING_OIL_RESERVES,', ''))).toThrow(/header/);
    expect(() => synthetic(text.replace('500.0', 'NaN'))).toThrow(/invalid number/);
  });

  test('an altered, repeated or unsorted snapshot raises', () => {
    const packed = zlib.gzipSync(Buffer.from(SYNTHETIC, 'utf8'));
    const about = { ...synthetic().about };
    expect(() => tool.parseSnapshot(zlib.gzipSync(Buffer.from(SYNTHETIC.replace('120.0', '121.0'))), about)).toThrow(/sha256/);
    expect(() => tool.parseSnapshot(packed, { ...about, rows: 4 })).toThrow(/row count/);
    const lines = SYNTHETIC.trimEnd().split('\n');
    expect(() => synthetic(`${[lines[0], lines[2], lines[1], lines[3]].join('\n')}\n`)).toThrow(/field and year order/);
    expect(() => synthetic(`${[lines[0], lines[1], lines[1], lines[3]].join('\n')}\n`)).toThrow(/field and year order/);
  });
});
