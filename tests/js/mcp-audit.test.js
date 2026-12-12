'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const decline = require('../../mcp-server/tools/decline-eur');
const bsee = require('../../mcp-server/tools/bsee-lookup');
const { pyRound, fsum, percentile } = require('../../mcp-server/numeric');

test('the monthly forecast stops when the fitted rate reaches the economic limit', () => {
  const args = { ...decline.example, max_forecast_months: 1 };
  const first = decline.compute(args).result.forecast[0];
  const { result } = decline.compute({ ...args, economic_limit_bopd: first.oil_rate_bopd });
  expect(result.economic_limit_reached).toBe(true);
  expect(result.months_to_economic_limit).toBe(0);
  expect(result.remaining_bbl).toBe(0);
  expect(result.eur_bbl).toBe(result.produced_in_history_bbl);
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

test('a nearly flat exponential decline has a finite log-space R squared between zero and one', () => {
  const rates = Array.from({ length: 12 }, (_, i) => i < 6 ? 900000 : 900000 - 2 ** -33);
  const { result } = decline.compute({ ...decline.example, monthly_oil_rate_bopd: rates });
  // Squared Pearson correlation of the 12 calendar-day offsets with a binary
  // six-low/six-high step, from Python statistics.correlation.
  expect(result.r_squared).toBeCloseTo(0.7557508588049447, 12);
});

test('a code with no records for the requested years has unknown volumes', () => {
  const { result } = bsee.compute({ lookup_by: 'lease', code: 'G35662', first_year: 2020, last_year: 2021 });
  const volumes = { oil_bbl: null, gas_mcf: null, water_bbl: null };
  expect(result.total).toEqual(volumes);
  expect(result.annual_production).toEqual([2020, 2021].map(year => ({ year, ...volumes, months_covered: 12 })));
});

test('reported zeros stay numeric and partial-year coverage belongs to the source file', () => {
  const { result } = bsee.compute({ lookup_by: 'lease', code: '00067', first_year: 2026, last_year: 2026 });
  expect(result.annual_production[0]).toEqual({
    year: 2026, oil_bbl: 14827, gas_mcf: 29011, water_bbl: 0, months_covered: 9,
  });
});

test('mixed BSEE coverage names the missing years and sums only the reported years', () => {
  const { result, warnings } = bsee.compute({ lookup_by: 'lease', code: 'G35662', first_year: 2020, last_year: 2022 });
  expect(result.total).toEqual({ oil_bbl: 5707181, gas_mcf: 3952799, water_bbl: 123305 });
  expect(warnings).toContain('No records for this code in 2020, 2021. Totals cover only years with records.');
});

test.each([
  ['missing volume', 'lease,field,year,oil_bbl,gas_mcf,water_bbl\nG1234,GC123,2024,,2,3\n'],
  ['missing column', 'lease,field,year,water_bbl,gas_mcf,typo\nG1234,GC123,2024,3,2,1\n'],
  ['undeclared source year', 'lease,field,year,oil_bbl,gas_mcf,water_bbl\nG1234,GC123,2023,1,2,3\n'],
])('a checksummed but malformed BSEE table is refused for %s', (_label, csv) => {
  const manifest = {
    rows: 1, csv_sha256: crypto.createHash('sha256').update(csv).digest('hex'),
    years: { 2024: { months_covered: 12 } },
  };
  jest.isolateModules(() => {
    const lookup = require('../../mcp-server/tools/bsee-lookup');
    const read = jest.spyOn(fs, 'readFileSync')
      .mockReturnValueOnce(JSON.stringify(manifest)).mockReturnValueOnce(csv);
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
