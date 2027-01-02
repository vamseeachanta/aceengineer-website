/**
 * carbon_breakeven_price: tests specific to this tool. Shared checks run in mcp-server.test.js.
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');

describe('carbon_breakeven_price', () => {
  const tool = TOOLS.find(t => t.name === 'carbon_breakeven_price');
  const { call } = server();
  const run = args => call('carbon_breakeven_price', args).structuredContent;
  // Annuity factor of four end-of-year flows at 10 %: 1/1.1 + 1/1.1^2 + 1/1.1^3 + 1/1.1^4.
  const a4 = [1, 2, 3, 4].reduce((s, t) => s + 1 / 1.1 ** t, 0); // 3.16986544634

  test('the invented example agrees with the closed form', () => {
    const { result } = run(tool.example);
    // NPV(p) = -1e6 + (400 000 - 2000 p) a4, so NPV(0) = 400 000 a4 - 1e6 and p* = 200 - 500 / a4.
    expect(result.npv_at_zero_carbon_price).toBeCloseTo(400000 * a4 - 1e6, 6); // 267 946.18
    expect(result.npv_at_zero_carbon_price).toBeCloseTo(267946.17853, 4);
    expect(result.breakeven_carbon_price).toBeCloseTo(200 - 500 / a4, 5); // 42.2646
    expect(result.breakeven_carbon_price).toBeCloseTo(42.26457, 4);
    expect(result.npv_by_carbon_price.map(p => p.carbon_price)).toEqual([0, 25, 50, 100]);
    result.npv_by_carbon_price.forEach(({ carbon_price: p, npv }) => expect(npv).toBeCloseTo(-1e6 + (400000 - 2000 * p) * a4, 6));
  });

  test('no break-even price when the field loses money without a carbon price, or above the search limit', () => {
    const losing = run({ ...tool.example, net_cash_flows: [-2000000, 400000, 400000, 400000, 400000] });
    expect(losing.result.breakeven_carbon_price).toBeNull();
    expect(losing.result.breakeven_note).toMatch(/below zero with no carbon price/);
    expect(losing.warnings.join(' ')).toMatch(/No carbon price/);
    // p* = 42.26 lies above an upper limit of 40.
    const capped = run({ ...tool.example, search_upper_carbon_price: 40 });
    expect(capped.result.breakeven_carbon_price).toBeNull();
    expect(capped.result.breakeven_note).toMatch(/above 40/);
    expect(run({ ...tool.example, search_upper_carbon_price: 50 }).result.breakeven_carbon_price).toBeCloseTo(200 - 500 / a4, 5);
  });

  test('no emissions: the carbon price changes nothing', () => {
    const none = run({ ...tool.example, emissions_tco2: [0, 0, 0, 0, 0] });
    expect(none.result.breakeven_carbon_price).toBeNull();
    expect(new Set(none.result.npv_by_carbon_price.map(p => p.npv)).size).toBe(1);
  });

  test('no emissions and a loss: the note says the NPV does not depend on the carbon price', () => {
    // NPV = -200 + 100 = -100 at every price (rate 0, no carbon cost).
    const args = { net_cash_flows: [-200, 100], emissions_tco2: [0, 0], discount_rate_percent: 0, carbon_prices: [0, 100] };
    const loss = run(args);
    expect(loss.result.npv_by_carbon_price.map(p => p.npv)).toEqual([-100, -100]);
    expect(loss.result.breakeven_carbon_price).toBeNull();
    const text = [loss.result.breakeven_note, ...loss.warnings, require('../../scripts/mcp/report-tools/carbon_breakeven_price')
      .answer(args, loss.result, String)].join(' ');
    expect(text).not.toMatch(/only lowers/);
    expect(loss.result.breakeven_note).toMatch(/does not depend on the carbon price/);
    expect(loss.result.breakeven_note).toMatch(/below zero/);
  });

  test('no emissions and an NPV of zero: every carbon price breaks even and 0 is returned', () => {
    const args = { net_cash_flows: [-100, 100], emissions_tco2: [0, 0], discount_rate_percent: 0, carbon_prices: [0, 100] };
    const flat = run(args);
    expect(flat.result.npv_by_carbon_price.map(p => p.npv)).toEqual([0, 0]);
    expect(flat.result.breakeven_carbon_price).toBe(0); // the engine's numeric return
    expect(flat.result.breakeven_note).toMatch(/every carbon price/);
    expect(flat.warnings.join(' ')).toMatch(/every carbon price/);
    const answer = require('../../scripts/mcp/report-tools/carbon_breakeven_price').answer(args, flat.result, String);
    expect(answer).not.toMatch(/falls to zero/);
    expect(answer).toMatch(/every carbon price/);
    expect(flat.method.description).toMatch(/no emissions/);
  });

  test('an NPV that is zero on paper but not in floating point breaks even at 0', () => {
    // -100 + 110 / 1.1 = 0 exactly; in floating point 110 / 1.1 = 99.99999999999999.
    const args = { net_cash_flows: [-100, 110], emissions_tco2: [0, 20], discount_rate_percent: 10, carbon_prices: [0, 1] };
    const even = run(args);
    expect(even.result.npv_at_zero_carbon_price).toBe(0);
    expect(even.result.breakeven_carbon_price).toBe(0);
    expect(even.result.breakeven_note).toBe('the NPV is zero with no carbon price');
    expect(even.warnings).toEqual([]);
    // NPV(1) = -20 / 1.1 = -18.1818...
    expect(even.result.npv_by_carbon_price[1].npv).toBeCloseTo(-20 / 1.1, 12);
    // No emissions: zero at every price, so every price breaks even.
    const flat = run({ ...args, emissions_tco2: [0, 0] });
    expect(flat.result.npv_by_carbon_price.map(p => p.npv)).toEqual([0, 0]);
    expect(flat.result.breakeven_carbon_price).toBe(0);
    expect(flat.result.breakeven_note).toMatch(/every carbon price/);
    // The reviewer's sweep: [-c, 1.1 c] at 10 % is zero on paper for every c.
    for (let c = 100; c <= 2000; c += 100) {
      expect(run({ ...args, net_cash_flows: [-c, 1.1 * c], emissions_tco2: [0, 2000] }).result.breakeven_carbon_price).toBe(0);
    }
    // The other sign: -0.3 + 0.1 + 0.2 = 5.55e-17 in floating point.
    const up = run({ net_cash_flows: [-0.3, 0.1, 0.2], emissions_tco2: [0, 0, 0], discount_rate_percent: 0, carbon_prices: [0] });
    expect(up.result.breakeven_carbon_price).toBe(0);
    // A real NPV of one part in 1e9 of the flows is not rounding: -1e9 + 1 000 000 001 = 1.
    const small = run({ net_cash_flows: [-1e9, 1e9 + 1], emissions_tco2: [0, 1], discount_rate_percent: 0, carbon_prices: [0] });
    expect(small.result.npv_at_zero_carbon_price).toBe(1);
    expect(small.result.breakeven_carbon_price).toBe(1);
  });

  test('a break-even on the search limit is found when every year cancels there', () => {
    // 2.1 - 3 x 0.7 = 0 in each year on paper; in floating point 3 x 0.7 = 2.0999999999999996.
    const args = { net_cash_flows: [2.1, 2.1], emissions_tco2: [3, 3], discount_rate_percent: 0, carbon_prices: [0.7], search_upper_carbon_price: 0.7 };
    [0, 10].forEach((rate) => {
      const r = run({ ...args, discount_rate_percent: rate });
      expect(r.result.npv_by_carbon_price[0].npv).toBe(0);
      expect(r.result.breakeven_carbon_price).toBeCloseTo(0.7, 12);
      expect(r.warnings).toEqual([]);
    });
    // The second reader's sweep: flows = emissions x limit in both years (compute directly; the inputs are valid).
    for (let e = 1; e <= 20; e += 1) {
      for (let p = 0.01; p <= 100; p *= 1.37) {
        const r = tool.compute({ net_cash_flows: [e * p, e * p], emissions_tco2: [e, e], discount_rate_percent: 10, carbon_prices: [p], search_upper_carbon_price: p });
        expect(r.result.breakeven_carbon_price).not.toBeNull();
        expect(r.result.breakeven_carbon_price).toBeCloseTo(p, 9);
      }
    }
  });

  test('very small flows: the sign test does not underflow', () => {
    // NPV(0) = 1e-170 and NPV(2000) = 1e-170 - 2000 x 1e-170 < 0; their product underflows to -0.
    const r = run({ net_cash_flows: [-1e-170, 2e-170], emissions_tco2: [0, 1e-170], discount_rate_percent: 0, carbon_prices: [0] });
    expect(r.result.breakeven_carbon_price).toBeCloseTo(1, 12);
    const loss = run({ net_cash_flows: [-2e-170, 1e-170], emissions_tco2: [0, 1e-170], discount_rate_percent: 0, carbon_prices: [0] });
    expect(loss.result.breakeven_carbon_price).toBeNull();
    expect(loss.result.breakeven_note).toMatch(/below zero with no carbon price/);
  });

  test('the report answer with no break-even reads as a sentence', () => {
    const args = { ...tool.example, net_cash_flows: [-2000000, 400000, 400000, 400000, 400000] };
    const answer = require('../../scripts/mcp/report-tools/carbon_breakeven_price').answer(args, run(args).result, String);
    expect(answer).toMatch(/; there is no break-even carbon price \(the NPV is below zero/);
  });

  test('series of different lengths are refused by name', () => {
    const r = call('carbon_breakeven_price', { ...tool.example, emissions_tco2: [0, 2000, 2000] });
    expect(r.isError).toBe(true);
    expect(JSON.stringify(r.content)).toMatch(/emissions_tco2.*net_cash_flows|net_cash_flows.*emissions_tco2/);
  });

  test('the result says it is arithmetic, not investment advice', () => {
    expect(run(tool.example).validity_range.join(' ')).toMatch(/not investment advice/);
  });
});
