'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const decline = require('../../mcp-server/tools/decline-eur');
const bsee = require('../../mcp-server/tools/bsee-lookup');
const { pyRound, fsum, percentile } = require('../../mcp-server/numeric');

test('an exponential factor can underflow before the fitted rate reaches the limit', () => {
  const { result } = decline.compute({ ...decline.example, economic_limit_bopd: 1e-300,
    monthly_oil_rate_bopd: [1e6, 1e6, 1e6, 1e-203, 1e-203, 1e-203] });
  // Independent log-linear fit at days 0,31,60,91,121,152 evaluated at day 182.625.
  expect(result.months_to_economic_limit).toBe(1);
  expect(result.forecast[0].oil_rate_bopd / 1.169034258e-288).toBeCloseTo(1, 9);
});

test('the monthly forecast stops when the fitted rate reaches the economic limit', () => {
  const args = { ...decline.example, max_forecast_months: 1 };
  const first = decline.compute(args).result.forecast[0];
  const { result } = decline.compute({ ...args, economic_limit_bopd: first.oil_rate_bopd });
  expect(result.economic_limit_reached).toBe(true);
  expect(result.months_to_economic_limit).toBe(0);
  expect(result.remaining_bbl).toBe(0);
  expect(result.eur_bbl).toBe(result.produced_in_history_bbl);
});

test('a zero harmonic intercept gives no finite initial rate', () => {
  // At days 31, 61, 92, 123, 153, 184 the least-squares line for 360/q is 3t/28.
  expect(() => decline.compute({ ...decline.example, first_month: '2023-05', model: 'harmonic',
    monthly_oil_rate_bopd: [0, 120, 45, 36, 36, 20, 18], economic_limit_bopd: 10 })).toThrow(/does not fit/);
});

test('a long initial shut-in amplifies slope error at the harmonic intercept', () => {
  // On days 2953, 2981, 3012, 3042, 3073 and 3103 the fitted line is 27720/q = 9t/956.
  const rates = Array(97).fill(0).concat([770, 990, 1320, 1260, 1155, 693]);
  const args = { ...decline.example, first_month: '2017-01', model: 'harmonic', monthly_oil_rate_bopd: rates };
  expect(() => decline.compute(args)).toThrow(/finite positive initial rate/);

  // The same dates with a slightly higher last rate give a positive intercept of 1421/1735.
  rates[rates.length - 1] = 694;
  expect(decline.compute(args).result.initial_rate_qi_bopd).toBeCloseTo(27720 * 1735 / 1421, 8);
});

test('a harmonic forecast exactly at the limit adds no production despite roundoff', () => {
  // 42840/q = 2757/478 + 12t/239 gives 2868 bbl/day at t = 182.625 days.
  const args = { ...decline.example, first_month: '2023-02', model: 'harmonic',
    monthly_oil_rate_bopd: [7140, 5355, 5355, 4760, 3570, 3060], economic_limit_bopd: 2868 };
  expect(decline.compute(args).result).toMatchObject({
    economic_limit_reached: true, months_to_economic_limit: 0, remaining_bbl: 0, eur_bbl: 876095, forecast: [],
  });
  expect(decline.compute({ ...args, economic_limit_bopd: 2867.999999 }).result.months_to_economic_limit).toBe(1);
});

test('symmetric reciprocal rates have zero harmonic decline', () => {
  // Equal rates pair about day 76.5, so the covariance with elapsed days is zero.
  expect(() => decline.compute({ ...decline.example, first_month: '2023-03', model: 'harmonic',
    monthly_oil_rate_bopd: [90, 90, 100, 100, 90, 90] })).toThrow(/does not decline/);
});

test('rounding close reciprocal rates cannot turn zero harmonic decline into a forecast', () => {
  // At days 0, 31, 59, 90, 120, 151 the sum of (6t - 451)/q is -548/274 + 93/279 + 455/273 = 0.
  expect(() => decline.compute({ ...decline.example, first_month: '2023-01', model: 'harmonic',
    monthly_oil_rate_bopd: [274, 279, 274, 279, 279, 273], economic_limit_bopd: 50,
    max_forecast_months: 600 })).toThrow(/does not decline/);
});

test('rounding in the reciprocal transform cannot turn zero harmonic decline into a forecast', () => {
  // Producing days 0, 487, 943, 974, 1005, 1461, 1948 (mean 974). The scaled reciprocals
  // 1774473.75/q are 145, 148, 111, 216, 111, 144, 147, and the sum of
  // (t - 974) * 1774473.75/q is exactly zero.
  const rates = Array(65).fill(0);
  const positive = [12237.75, 11989.6875, 15986.25, 8215.15625, 15986.25, 12322.734375, 12071.25];
  [0, 16, 31, 32, 33, 48, 64].forEach((i, j) => { rates[i] = positive[j]; });
  expect(() => decline.compute({ first_month: '2018-12', monthly_oil_rate_bopd: rates, model: 'harmonic',
    economic_limit_bopd: 50, max_forecast_months: 600 })).toThrow(/does not decline/);
});

test('rounding in the logarithms cannot turn zero exponential decline into a forecast', () => {
  // Weights 6t - 451 are -451, -265, -97, 89, 269, 455. Grouping equal rates gives
  // -362 ln 6400 - 362 ln 10000 + 724 ln 8000 = 0, since 6400 * 10000 = 8000^2.
  expect(() => decline.compute({ first_month: '2023-01', monthly_oil_rate_bopd: [6400, 10000, 10000, 6400, 8000, 8000],
    model: 'exponential', economic_limit_bopd: 50, max_forecast_months: 600 })).toThrow(/does not decline/);
});

test('a one-step drop in the last three rates retains its small harmonic decline', () => {
  const high = 900000;
  const low = high - 2 ** -33;
  const { result } = decline.compute({ ...decline.example, first_month: '2023-01', model: 'harmonic',
    monthly_oil_rate_bopd: [high, high, high, low, low, low] });
  // Exact regression of 1/q on the same days, annualised as 365.25 * slope / intercept.
  expect(result.nominal_decline_di_per_year / 4.040771570939904e-16).toBeCloseTo(1, 12);
});

test('direct decline calls validate each field and every monthly observation', () => {
  const args = decline.example;
  for (const bad of [true, false, null, NaN, Infinity, 'bad', '2023-02-01', '12:00', new Date(0),
    { days: 1 }, { real: 1, imag: 2 }, { masked: true }]) {
    for (const field of Object.keys(args)) {
      expect(() => decline.compute({ ...args, [field]: bad })).toThrow(field);
    }
    const rates = [...args.monthly_oil_rate_bopd];
    rates[5] = bad;
    expect(() => decline.compute({ ...args, monthly_oil_rate_bopd: rates })).toThrow(/monthly_oil_rate_bopd/);
  }
  const sparse = [...args.monthly_oil_rate_bopd, , 700];
  for (const rates of [sparse, Array(6).fill(null), [0, 0, 0, 0, 0, 1]]) {
    expect(() => decline.compute({ ...args, monthly_oil_rate_bopd: rates })).toThrow(/monthly_oil_rate_bopd|at least 6 months/);
  }
});

test('history uses actual month lengths, including a leap February and shut-in months', () => {
  const rates = [1000, 950, 900, 0, 800, 750, 700];
  const { result } = decline.compute({ ...decline.example, monthly_oil_rate_bopd: rates });
  expect(result.produced_in_history_bbl).toBe(31 * 1000 + 29 * 950 + 31 * 900 + 31 * 800 + 30 * 750 + 31 * 700);
});

test.each(['exponential', 'harmonic'])('a nearly flat rising history cannot produce a declining %s fit', model => {
  const rates = Array.from({ length: 115 }, (_, i) => i < 58 ? 900000 : 900000 + 2 ** -33);
  expect(() => decline.compute({ ...decline.example, model, monthly_oil_rate_bopd: rates })).toThrow(/does not decline/);
});

test('a nearly flat exponential decline still returns a finite R squared no greater than one', () => {
  // The two rate levels differ by one unit in the last place. R squared is on the
  // rate scale (as digitalmodel), so its value here is set by rounding in the fitted
  // rates and is not meaningful; the check is only that it stays a finite number.
  const rates = Array.from({ length: 12 }, (_, i) => i < 6 ? 900000 : 900000 - 2 ** -33);
  const { result } = decline.compute({ ...decline.example, monthly_oil_rate_bopd: rates });
  expect(Number.isFinite(result.r_squared)).toBe(true);
  expect(result.r_squared).toBeLessThanOrEqual(1);
});

test('R squared is on the rate scale for both models', () => {
  // q = 1000, 900, 800, 700, 600, 500 on the first of each month from 2021-01.
  // Independent check: the exponential fit gives the rates below, and
  // R squared = 1 - SS_res / SS_tot is evaluated against the measured rates.
  const rates = [1000, 900, 800, 700, 600, 500];
  for (const model of ['exponential', 'harmonic']) {
    const { result } = decline.compute({ ...decline.example, first_month: '2021-01', model, monthly_oil_rate_bopd: rates });
    const days = [0, 31, 59, 90, 120, 151];
    const d = result.nominal_decline_di_per_year / 365.25;
    const fitted = days.map(t => (model === 'exponential'
      ? result.initial_rate_qi_bopd * Math.exp(-d * t)
      : result.initial_rate_qi_bopd / (1 + d * t)));
    const mean = rates.reduce((s, q) => s + q, 0) / rates.length;
    const ssRes = rates.reduce((s, q, i) => s + (q - fitted[i]) ** 2, 0);
    const ssTot = rates.reduce((s, q) => s + (q - mean) ** 2, 0);
    expect(result.r_squared).toBeCloseTo(1 - ssRes / ssTot, 12);
    expect(result.r_squared_basis).toMatch(/^on the rates/);
  }
});

test('a code with no record for the requested years has unknown volumes', () => {
  const { result, warnings } = bsee.compute({ lookup_by: 'lease', code: 'G35662', first_year: 2005, last_year: 2006 });
  const volumes = { oil_bbl: null, gas_mcf: null, water_bbl: null };
  expect(result.total).toEqual(volumes);
  expect(result.annual_production)
    .toEqual([2005, 2006].map(year => ({ year, ...volumes, record_status: 'no_record', months_covered: 12 })));
  expect(result.source).not.toHaveProperty('zero_record_files');
  expect(warnings).toEqual([
    'No record for this code in 2005, 2006 in the BSEE files retrieved 2026-11-25 and 2026-12-19. '
      + 'Null means no record, not zero production. Totals cover only years with records.',
  ]);
});

// The independent check counted 33 OGOR-A records for field WR627 in 2015, all zero. The server said "no records".
test('a year whose records are all zero is reported as zero, with the record count and the retrieval date', () => {
  const { result, warnings } = bsee.compute({ lookup_by: 'field', code: 'WR627', first_year: 2015, last_year: 2016 });
  expect(result.annual_production).toEqual([
    { year: 2015, oil_bbl: 0, gas_mcf: 0, water_bbl: 0, record_status: 'zero_reported', months_covered: 12 },
    { year: 2016, oil_bbl: 3665204, gas_mcf: 364348, water_bbl: 18829, record_status: 'volumes_reported', months_covered: 12 },
  ]);
  expect(result.total).toEqual({ oil_bbl: 3665204, gas_mcf: 364348, water_bbl: 18829 });
  expect(result.source.zero_record_files).toEqual([expect.objectContaining({
    year: 2015, source_url: 'https://www.data.bsee.gov/Production/Files/ogora2015delimit.zip', retrieved_utc: '2026-12-19T18:34:07Z',
  })]);
  expect(warnings).toEqual([
    'BSEE has 33 monthly records for this code in 2015, all with zero oil, gas and water (file retrieved 2026-12-19). '
      + 'This is reported zero production, not missing data.',
  ]);
});

test('a lease that only ever reported zero is found, not refused', () => {
  const { result } = bsee.compute({ lookup_by: 'lease', code: 'G20361', first_year: 2007, last_year: 2007 });
  expect(result.annual_production[0]).toMatchObject({ oil_bbl: 0, record_status: 'zero_reported' });
});

test('an altered zero-production table raises', () => {
  jest.isolateModules(() => {
    const lookup = require('../../mcp-server/tools/bsee-lookup');
    const original = fs.readFileSync;
    const read = jest.spyOn(fs, 'readFileSync')
      .mockImplementation((file, ...rest) => (String(file).endsWith('bsee_zero_production.csv') ? 'changed' : original(file, ...rest)));
    try {
      expect(() => lookup.loadTable()).toThrow(/zero-production table does not match its recorded sha256/);
    } finally {
      read.mockRestore();
    }
  });
});

test('reported zeros stay numeric and partial-year coverage belongs to the source file', () => {
  const { result } = bsee.compute({ lookup_by: 'lease', code: '00067', first_year: 2026, last_year: 2026 });
  expect(result.annual_production[0]).toEqual({
    year: 2026, oil_bbl: 14827, gas_mcf: 29011, water_bbl: 0, record_status: 'volumes_reported', months_covered: 9,
  });
});

test('mixed BSEE coverage names the missing years and sums only the reported years', () => {
  const { result, warnings } = bsee.compute({ lookup_by: 'lease', code: 'G35662', first_year: 2016, last_year: 2022 });
  expect(result.annual_production.map(row => row.record_status))
    .toEqual(['no_record', ...Array(5).fill('zero_reported'), 'volumes_reported']);
  expect(result.total).toEqual({ oil_bbl: 5707181, gas_mcf: 3952799, water_bbl: 123305 });
  expect(warnings).toContainEqual(expect.stringMatching(/^No record for this code in 2016 in the BSEE files/));
});

test.each([
  ['both codes blank', 'lease,field,year,oil_bbl,gas_mcf,water_bbl\n,,2024,1,2,3\n'],
  ['invalid code', 'lease,field,year,oil_bbl,gas_mcf,water_bbl\nG1234,GC-12,2024,1,2,3\n'],
  ['missing volume', 'lease,field,year,oil_bbl,gas_mcf,water_bbl\nG1234,GC123,2024,,2,3\n'],
  ['missing column', 'lease,field,year,water_bbl,gas_mcf,typo\nG1234,GC123,2024,3,2,1\n'],
  ['undeclared source year', 'lease,field,year,oil_bbl,gas_mcf,water_bbl\nG1234,GC123,2004,1,2,3\n'],
])('a checksummed but malformed BSEE table is refused for %s', (_label, csv) => {
  const manifest = {
    rows: 1, csv_sha256: crypto.createHash('sha256').update(csv).digest('hex'),
    years: require('../../mcp-server/data/bsee_annual_production.json').years,
  };
  jest.isolateModules(() => {
    const lookup = require('../../mcp-server/tools/bsee-lookup');
    const read = jest.spyOn(fs, 'readFileSync')
      .mockReturnValueOnce(JSON.stringify(manifest)).mockReturnValueOnce(csv);
    try {
      expect(() => lookup.loadTable()).toThrow(/BSEE table/);
    } finally {
      read.mockRestore();
    }
  });
});

test('one missing identifier leaves the other index intact', () => {
  const { byLease, byField } = bsee.loadTable();
  expect(byLease.has('')).toBe(false);
  expect(byField.has('')).toBe(false);
  expect(byLease.get('G05889').get(2014)[2]).toBe(184593);
  expect(byField.get('BM002').get(2024)[0]).toBe(1232325);
});

test('a changed production table cannot populate the lookup cache', () => {
  jest.isolateModules(() => {
    const lookup = require('../../mcp-server/tools/bsee-lookup');
    const manifest = require('../../mcp-server/data/bsee_annual_production.json');
    const read = jest.spyOn(fs, 'readFileSync')
      .mockReturnValueOnce(JSON.stringify(manifest)).mockReturnValueOnce('changed');
    try {
      expect(() => lookup.loadTable()).toThrow(/sha256/);
    } finally {
      read.mockRestore();
    }
    expect(lookup.loadTable().byField.has('GC478')).toBe(true);
  });
});

test('the lookup schema advertises only the bundled production years', () => {
  for (const field of ['first_year', 'last_year']) {
    expect(bsee.inputSchema.properties[field]).toMatchObject({ minimum: 2005, maximum: 2026 });
  }
});

test.each([
  ['sha256', undefined], ['retrieved_utc', 'bad date'], ['months_covered', 12],
  ['source_url', ''], ['last_month', '202613'], ['retrieved_utc', '2026-02-30T00:00:00Z'],
])('incomplete or inconsistent BSEE provenance is refused for %s', (key, value) => {
  const description = JSON.parse(fs.readFileSync(require.resolve('../../mcp-server/data/bsee_annual_production.json'), 'utf8'));
  description.years['2026'][key] = value;
  jest.isolateModules(() => {
    const lookup = require('../../mcp-server/tools/bsee-lookup');
    const read = jest.spyOn(fs, 'readFileSync').mockReturnValueOnce(JSON.stringify(description));
    try {
      expect(() => lookup.loadTable()).toThrow(/BSEE/);
    } finally {
      read.mockRestore();
    }
  });
});

test('rounding preserves already-integral large doubles and signed zero', () => {
  expect(pyRound(1e21, 2)).toBe(1e21);
  expect(pyRound(-0, 2)).toBe(-0);
  expect(pyRound(0.015625, 5)).toBe(0.01562);
});

test('compensated sum and linear interpolation cover a rounding boundary and percentile endpoints', () => {
  expect(fsum([1, 2 ** -53, 2 ** -54])).toBe(1 + Number.EPSILON);
  expect(percentile([6, 1, 4], 0)).toBe(1);
  expect(percentile([6, 1, 4], 100)).toBe(6);
});

test('SP027 includes state production only in the combined OGOR-A total', () => {
  const year = { first_year: 2024, last_year: 2024 };
  const field = bsee.compute({ ...year, lookup_by: 'field', code: 'SP027' });
  expect(field.result.total).toEqual({ oil_bbl: 110 + 138, gas_mcf: 20 + 36, water_bbl: 1625 + 3499 });
  expect(field.warnings.join(' ')).toMatch(/state lease.*S01012/i);
  expect(field.validity_range.join(' ')).toMatch(/OGOR-A/);
  expect(bsee.catalog.page.summary).not.toContain('federal offshore field');
  expect(bsee.compute({ ...year, lookup_by: 'lease', code: 'S01012' }).warnings.join(' ')).toMatch(/state lease/i);
  const federal = bsee.compute({ ...year, lookup_by: 'lease', code: '00353' });
  expect(federal.result.total.oil_bbl).toBe(110);
  expect(federal.warnings).toEqual([]);
});

test('WILD flags the aggregate across locations and directs callers to lease lookup', () => {
  const { result, warnings } = bsee.compute({ lookup_by: 'field', code: 'WILD', first_year: 2024, last_year: 2024 });
  expect(result.total).toEqual({ oil_bbl: 117370 + 880, gas_mcf: 587164 + 1893813, water_bbl: 531 + 33727 });
  expect(warnings.join(' ')).toMatch(/WILD.*multiple locations.*lease/i);
});

// The S-prefix rule is assumed, so the reply itself must say so: callers see neither the docs page nor the code comment.
test('the state-lease warning tells callers the S-prefix rule is assumed', () => {
  const stated = 'OGOR-A records include leases numbered with an S prefix, taken as state leases '
    + '(assumed; BSEE publishes no prefix rule): ';
  const tail = '. Totals include their reported volumes.';
  const sp027 = bsee.compute({ lookup_by: 'field', code: 'SP027', first_year: 2025, last_year: 2025 });
  expect(sp027.warnings).toContain(`${stated}S01011, S01012${tail}`);
  expect(sp027.result.total).toEqual({ oil_bbl: 0, gas_mcf: 0, water_bbl: 0 });
  const wild = bsee.compute({ lookup_by: 'field', code: 'WILD', first_year: 2024, last_year: 2024 });
  const wildState = wild.warnings.filter(text => text.startsWith('OGOR-A records include'));
  expect(wildState).toHaveLength(1);
  expect(wildState[0].startsWith(stated)).toBe(true);
  expect(wildState[0].endsWith(tail)).toBe(true);
  expect(wild.assumptions.join(' ')).toMatch(/S prefix.*state lease.*assumed/i);
  const gc478 = bsee.compute({ lookup_by: 'field', code: 'GC478', first_year: 2024, last_year: 2024 });
  expect(gc478.warnings.join(' ')).not.toMatch(/state lease/i);
});

// The S prefix as a state-lease marker is assumed: BSEE's OGOR-A layout defines LEASE_NUMBER only as
// the number assigned by the agency with jurisdiction. This pins every bundled S identifier and shows
// none is a serial in the bundled BOEM federal lease register, so a new or changed identifier fails here.
test('the state-lease warning covers exactly the 25 bundled S identifiers, none in the federal register', () => {
  const zlib = require('node:zlib');
  const path = require('node:path');
  const expected = ['S00192', 'S00340', 'S00538', 'S00539', 'S00800', 'S01007', 'S01008', 'S01011', 'S01012',
    'S01366', 'S01367', 'S01423', 'S02869', 'S03522', 'S03528', 'S03529', 'S03839', 'S03840', 'S03841',
    'S03978', 'S04418', 'S06894', 'S14432', 'S16676', 'S19323'];
  const flagged = [...new Set(bsee.loadTable().stateLeases.map(row => row.lease))].sort();
  expect(flagged).toEqual(expected);
  expect(flagged.every(lease => /^S\d{5}$/.test(lease))).toBe(true);
  const data = path.join(__dirname, '../../mcp-server/data');
  const about = JSON.parse(fs.readFileSync(path.join(data, 'bsee_lease_history.json'), 'utf8'));
  const serials = new Set(zlib.gunzipSync(fs.readFileSync(path.join(data, about.records_file))).toString('utf8')
    .trimEnd().split('\n').map(line => JSON.parse(line)).filter(Array.isArray).map(row => row[0]));
  expect(serials.size).toBe(5479);
  expect(expected.filter(lease => serials.has(lease))).toEqual([]);
});
