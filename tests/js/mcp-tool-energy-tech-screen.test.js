/**
 * energy_tech_screen: tests specific to this tool. Shared checks run in mcp-server.test.js.
 *
 * Comparators are written by hand from the capital recovery factor and the fixed-charge-rate levelised cost, as in
 * tests/field_development/test_energy_tech_screen_8068.py of digitalmodel. No expected value is read from the tool.
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');

const CASE = {
  technology: 'onshore wind (synthetic)', capacity_factor: 0.4, capex_usd_per_kw: 1000, fixed_om_usd_per_kw_yr: 20,
  variable_om_usd_per_mwh: 2, fuel_usd_per_mwh: 0, wacc: 0.07, life_years: 30,
};
// CRF = 0.07 x 1.07^30 / (1.07^30 - 1); E = 8760 x 0.4 / 1000 = 3.504 MWh/kW a year.
const G = 1.07 ** 30;
const CRF = 0.07 * G / (G - 1);

describe('energy_tech_screen', () => {
  const tool = TOOLS.find(t => t.name === 'energy_tech_screen');
  const { call } = server();
  const ok = args => call('energy_tech_screen', args).structuredContent;

  test('the tool is listed, ports the digitalmodel screen and its example is the hand-check plant', () => {
    expect(tool).toBeDefined();
    expect(tool.example).toEqual(CASE);
    expect(tool.portedFrom).toEqual(['digitalmodel.economics.energy_tech_screen.energy_tech_screen']);
  });

  test('hand check: CRF 0.0805864, 22.998 + 5.708 + 2.000 = 30.706 USD/MWh', () => {
    const r = ok(CASE).result;
    expect(r.capital_recovery_factor).toBeCloseTo(CRF, 14);
    expect(r.capital_recovery_factor).toBeCloseTo(0.0805864, 7);
    expect(r.annual_energy_mwh_per_kw).toBeCloseTo(3.504, 14);
    expect(r.components_usd_per_mwh.capital).toBeCloseTo(CRF * 1000 / 3.504, 11);
    expect(r.components_usd_per_mwh.fixed_om).toBeCloseTo(20 / 3.504, 12);
    expect(r.lcoe_usd_per_mwh).toBeCloseTo(CRF * 1000 / 3.504 + 20 / 3.504 + 2, 11);
    expect(r.lcoe_usd_per_mwh).toBeCloseTo(30.706, 3);
    expect(r.cost_basis).toBe('not established');
    expect(r.trl_risk_note).toMatch(/^not established: no technology readiness level was given/);
  });

  test('zero cost of capital gives CRF = 1/n; fuel adds one for one', () => {
    const r = ok({ ...CASE, wacc: 0, life_years: 20, fuel_usd_per_mwh: 28 }).result;
    expect(r.capital_recovery_factor).toBeCloseTo(0.05, 15);
    expect(r.lcoe_usd_per_mwh).toBeCloseTo(0.05 * 1000 / 3.504 + 20 / 3.504 + 2 + 28, 11);
  });

  test('half the capacity factor doubles the capital and fixed parts; the band spans every row', () => {
    const r = ok({ ...CASE, capacity_factor_range: [0.2, 0.5], wacc_range: [0.05, 0.09] }).result;
    const [low, ref, high] = r.sensitivity.capacity_factor;
    expect(ref.lcoe_usd_per_mwh).toBeCloseTo(r.lcoe_usd_per_mwh, 12);
    expect(low.lcoe_usd_per_mwh - 2).toBeCloseTo(2 * (r.lcoe_usd_per_mwh - 2), 11);
    expect(high.capacity_factor).toBe(0.5);
    const every = [r.lcoe_usd_per_mwh, ...r.sensitivity.capacity_factor.map(x => x.lcoe_usd_per_mwh),
      ...r.sensitivity.wacc.map(x => x.lcoe_usd_per_mwh)];
    expect(r.lcoe_band_usd_per_mwh).toEqual({ low: Math.min(...every), high: Math.max(...every) });
    expect(r.lcoe_band_usd_per_mwh.high).toBe(low.lcoe_usd_per_mwh);
  });

  test('a readiness level and a cost basis are echoed, not scored', () => {
    const out = ok({ ...CASE, trl: 6, cost_basis: 'caller source, retrieved 2026-12-26' });
    expect(out.result.trl).toBe(6);
    expect(out.result.cost_basis).toBe('caller source, retrieved 2026-12-26');
    expect(out.result.trl_risk_note).toMatch(/level 6 is not established here/);
    expect(out.warnings.join(' ')).not.toMatch(/cost_basis not given/);
    expect(ok(CASE).warnings.join(' ')).toMatch(/cost_basis not given/);
  });
});

// Follow-up to #637 (after-merge read). Comparators are by hand: for small i, CRF = 1/n + (n + 1) i / (2 n) + O(i^2),
// checked against 65-digit decimal arithmetic (mpmath): at i = 1e-15, n = 30, CRF = 0.03333333333333385 and
// LCOE = (1000 CRF + 20) / 3.504 + 2 = 17.220700152207148 USD/MWh; at i = 0, 17.220700152207001 USD/MWh.
describe('energy_tech_screen after-merge read of #637', () => {
  const { validate } = require('../../mcp-server/validate');
  const tool = TOOLS.find(t => t.name === 'energy_tech_screen');
  const ok = args => server().call('energy_tech_screen', args).structuredContent;
  // Many-case sweeps go round the server's per-client call limit: the same validator, then the tool's compute.
  const direct = args => {
    expect(validate(tool.inputSchema, args)).toBeNull();
    expect(tool.crossCheck(args)).toBeNull();
    return tool.compute(args).result;
  };
  const lcoe = (crf, extra = {}) => {
    const a = { ...CASE, ...extra };
    const e = 8760 * a.capacity_factor / 1000;
    return (crf * a.capex_usd_per_kw + a.fixed_om_usd_per_kw_yr) / e + a.variable_om_usd_per_mwh + a.fuel_usd_per_mwh;
  };

  test('point 1: a cost of capital of 1e-15 gives CRF 1/30 and 17.220700 USD/MWh, not 0.0300240 and 16.276', () => {
    const r = ok({ ...CASE, wacc: 1e-15 }).result;
    expect(r.capital_recovery_factor).toBeCloseTo(1 / 30 + (31 / 60) * 1e-15, 15);
    expect(r.lcoe_usd_per_mwh).toBeCloseTo(17.220700152207148, 11);
    expect(r.lcoe_usd_per_mwh).toBeGreaterThanOrEqual(ok({ ...CASE, wacc: 0 }).result.lcoe_usd_per_mwh);
  });

  test('point 1: the rows of wacc_range [0, 1e-15] are 17.220700, 30.706165 and 17.220700 USD/MWh', () => {
    const r = ok({ ...CASE, wacc_range: [0, 1e-15] }).result;
    const atZero = lcoe(1 / 30);
    expect(r.sensitivity.wacc[0].lcoe_usd_per_mwh).toBeCloseTo(atZero, 12);
    // Rows are low, reference (0.07) and high: the high row at 1e-15 was 16.276255 and set the band low on main.
    expect(r.sensitivity.wacc[2].lcoe_usd_per_mwh).toBeCloseTo(17.220700152207148, 11);
    expect(r.lcoe_band_usd_per_mwh.low).toBeCloseTo(atZero, 12);
    expect(r.lcoe_band_usd_per_mwh.high).toBe(r.lcoe_usd_per_mwh);
  });

  test('point 1: CRF matches the small-rate series and the closed form, and rises with the rate, over every life', () => {
    for (const n of [0.5, 1, 15.5, 30, 100, 1000]) {
      let previous = 1 / n;
      for (let k = -300; k <= 0; k += 1) {
        const i = 10 ** k;
        const r = direct({ ...CASE, capex_usd_per_kw: 0, wacc: i, life_years: n });
        const crf = r.capital_recovery_factor;
        if (i * n < 1e-8) expect(Math.abs(crf / (1 / n + ((n + 1) / (2 * n)) * i) - 1)).toBeLessThan(1e-15);
        if (i >= 1e-2) expect(Math.abs(crf / ((i * (1 + i) ** n) / ((1 + i) ** n - 1)) - 1)).toBeLessThan(1e-12);
        expect(crf).toBeGreaterThanOrEqual(previous);
        previous = crf;
      }
    }
  });

  test('point 1: subnormal rates and very short lives keep CRF = 1/n (1 + (n + 1) i / 2) to rounding', () => {
    // Checked against 65-digit mpmath: at i = 5e-324, n = 15.5 the expm1 form alone gave 0.0625, not 1/15.5 = 0.0645161.
    for (const [i, n] of [[5e-324, 15.5], [1e-310, 0.5], [1e-310, 1e-6], [1e-20, 1e-300], [1e-15, 1e-300]]) {
      const crf = direct({ ...CASE, capex_usd_per_kw: 0, wacc: i, life_years: n }).capital_recovery_factor;
      expect(Math.abs(crf / ((1 / n) * (1 + ((n + 1) / 2) * i)) - 1)).toBeLessThan(1e-15);
    }
  });

  test('point 2: a blank cost source reads "not established" and keeps the warning; a padded one is trimmed', () => {
    for (const blank of ['   ', '\u00a0\u2003', '']) {
      const out = ok({ ...CASE, cost_basis: blank });
      expect(out.result.cost_basis).toBe('not established');
      expect(out.warnings.join(' ')).toMatch(/cost_basis not given/);
      expect(out.method.references.join(' ')).toMatch(/cost source not established/);
    }
    const named = ok({ ...CASE, cost_basis: '  caller source, retrieved 2026-12-26  ' });
    expect(named.result.cost_basis).toBe('caller source, retrieved 2026-12-26');
    expect(named.warnings.join(' ')).not.toMatch(/cost_basis not given/);
  });

  test('point 3: a readiness level alone attributes no citation to the caller; the cost-source line is conditional', () => {
    const out = ok({ ...CASE, trl: 4 });
    expect(out.result.trl_risk_note).not.toMatch(/the caller cites/);
    expect(out.result.trl_risk_note).toMatch(/assumed to be on the DOE technology readiness scale/);
    expect(out.method.references.join(' ')).not.toMatch(/caller supplied with their source/);
    expect(out.method.references.join(' ')).toMatch(/cost source not established/);
    const named = ok({ ...CASE, trl: 4, cost_basis: 'caller source' });
    expect(named.method.references.join(' ')).toMatch(/cost source as named in cost_basis/);
  });

  // Accepted domain: numbers are finite JSON numbers inside the published bounds, trl a whole number 1 to 9, the ranges
  // lists of exactly two such numbers, the texts JSON strings within their lengths without control characters or
  // unpaired surrogates. The repository validator (mcp-server/validate.js) refuses everything else.
  const NUMERIC = ['capacity_factor', 'capex_usd_per_kw', 'fixed_om_usd_per_kw_yr', 'variable_om_usd_per_mwh',
    'fuel_usd_per_mwh', 'wacc', 'life_years', 'trl'];
  const TEXT = ['technology', 'cost_basis'];
  const RANGES = ['capacity_factor_range', 'wacc_range'];
  // JSON has no NumPy, masked, timedelta, datetime or complex type: they arrive as text, objects or lists.
  const NOT_NUMBERS = [true, false, null, NaN, Infinity, -Infinity, '0.07', '', 'nan', '1 day', '2026-12-26T00:00:00',
    '1+2j', {}, { real: 1, imag: 2 }, { days: 1 }, [0.1], [], { mask: true, data: 0.1 }];
  const refuses = (key, value) => {
    const message = validate(tool.inputSchema, { ...CASE, [key]: value }) || tool.crossCheck({ ...CASE, [key]: value });
    expect([key, value, message]).toEqual([key, value, expect.stringMatching(new RegExp(`${key}`))]);
  };

  test('every numeric input refuses booleans, null, NaN, infinities, text, objects and lists', () => {
    for (const key of NUMERIC) for (const value of NOT_NUMBERS) refuses(key, value);
    refuses('trl', 4.5);
  });

  test('every text input refuses non-text and malformed text', () => {
    for (const key of TEXT) {
      for (const value of [true, null, NaN, 0, {}, [], ['a'], 'a\u0000b', 'tab\there', 'line\nbreak', '\ud800', 'x\udc00']) {
        refuses(key, value);
      }
      expect(validate(tool.inputSchema, { ...CASE, [key]: 'wind \u2014 caf\u00e9 \ud83c\udf2c' })).toBeNull();
    }
  });

  test('round 2: every C0 and C1 control and DEL is refused in both texts; U+00A0 onward is text', () => {
    // U+0085 (NEL) is White_Space and Cc in the Unicode Character Database, and String.prototype.trim keeps it, so a
    // cost_basis of '\u0085' passed as a named source with no missing-source warning before this fix.
    const controls = [];
    for (let c = 0x00; c <= 0x1f; c += 1) controls.push(c);
    for (let c = 0x7f; c <= 0x9f; c += 1) controls.push(c);
    for (const key of TEXT) {
      for (const c of controls) {
        const value = `a${String.fromCharCode(c)}b`;
        expect([key, c, tool.crossCheck({ ...CASE, [key]: value })])
          .toEqual([key, c, expect.stringMatching(new RegExp(`^${key}: remove control characters`))]);
      }
      for (const c of [0x7e, 0xa0, 0xa1, 0x2028]) {
        expect([key, c, tool.crossCheck({ ...CASE, [key]: `a${String.fromCharCode(c)}b` })]).toEqual([key, c, null]);
      }
    }
    expect(tool.crossCheck({ ...CASE, cost_basis: '\u0085' })).toMatch(/^cost_basis: remove control characters/);
  });

  test('every range refuses non-lists and any non-number end', () => {
    for (const key of RANGES) {
      for (const value of [true, null, 0.1, '0.1,0.2', {}]) refuses(key, value);
      for (const end of NOT_NUMBERS) refuses(key, [0.1, end]);
    }
  });
});
