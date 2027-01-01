/**
 * production_profile: tests specific to this tool. Shared checks run in mcp-server.test.js.
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');

describe('production_profile', () => {
  const tool = TOOLS.find(t => t.name === 'production_profile');
  const { call } = server();
  const run = args => call(tool.name, args).structuredContent;
  const Y = 365.25;
  const exponential = {
    ramp_years: 0, plateau_years: 0, plateau_rate_bopd: 1000, nominal_decline_di_per_year: 0.1,
    b_exponent: 0, economic_limit_bopd: 0, years: 1, recoverable_bbl: 2000000,
  };

  test('shut-in after 365.25 ln(1000/800) days leaves zero rate at year end', () => {
    const out = run({ ...exponential, nominal_decline_di_per_year: 1, economic_limit_bopd: 800, recoverable_bbl: 1e6 });
    expect(out.result.total_oil_bbl).toBeCloseTo((1000 - 800) * Y, 8);
    expect(out.assumptions.join(' ')).toMatch(/rate falls by 100(\.0+)? % in the first year/);
  });

  test('exponential shut-in fits exactly 73050 recoverable barrels but not one barrel less', () => {
    const volume = (1000 - 800) * Y;
    const args = { ...exponential, nominal_decline_di_per_year: 1, economic_limit_bopd: 800, recoverable_bbl: volume };
    const reply = call(tool.name, args);
    expect(reply.isError).not.toBe(true);
    expect(reply.structuredContent.result).toMatchObject({ total_oil_bbl: volume, eur_bbl: volume, share_of_recoverable: 1 });
    expect(call(tool.name, { ...args, recoverable_bbl: volume - 1 }).isError).toBe(true);
  });

  test('a one-year request need not be the last full year within recoverable volume', () => {
    const out = run(exponential);
    expect(out.result.eur_bbl).toBe(3652500);
    expect(run({ ...exponential, years: 7 }).result.total_oil_bbl).toBeCloseTo(1838722, 0);
    expect(call(tool.name, { ...exponential, years: 8 }).isError).toBe(true);
    expect(out.warnings.join(' ')).toMatch(/requested .*within/i);
    expect(out.warnings.join(' ')).not.toMatch(/only the years/i);
  });

  test('annual volumes are differences of cumulative volumes in days', () => {
    const out = run({ ...exponential, plateau_years: 3, years: 5, recoverable_bbl: 1e7 });
    expect(out.result.yearly_oil_bbl.slice(0, 3)).toEqual([365250, 365250, 365250]);
    expect(out.result.yearly[2].cumulative_oil_bbl).toBe(1095750);
    expect(out.method.description).toContain('N(t2) - N(t1)');
    expect(out.method.description).toMatch(/cumulative.*Q P/i);
    expect(out.method.description).toMatch(/days.*Di.*per day/i);
  });

  test('the invented example agrees with the hand integrals', () => {
    const { result } = run(tool.example);
    const q = 10000;
    // Build-up triangle, two plateau years, then the rate halves each year: year k of decline is q Y (2^-(k-1) - 2^-k) / ln 2.
    const hand = [q * Y / 2, q * Y, q * Y, ...[1, 2, 3].map(k => q * Y * (2 ** -(k - 1) - 2 ** -k) / Math.LN2)];
    hand.forEach((v, i) => expect(result.yearly_oil_bbl[i]).toBeCloseTo(v, 6));
    expect(result.total_oil_bbl).toBeCloseTo(q * Y * 2.5 + q * Y * 0.875 / Math.LN2, 6); // 13,742,013.2
    expect(result.total_oil_bbl).toBeCloseTo(13742013.18224, 4);
    expect(result.eur_bbl).toBeCloseTo(q * Y * 2.5 + q * Y / Math.LN2, 6); // 14,400,693.6
    expect(result.share_of_recoverable).toBeCloseTo(13742013.18224 / 15e6, 9);
    expect(result.yearly[0]).toMatchObject({ year: 1, average_rate_bopd: 5000 });
  });

  test('the cash flows go into cash_flow_value without retyping', () => {
    const { result } = run(tool.example);
    const args = result.cash_flow_value_arguments;
    expect(args.cash_flows[0]).toBe(-250000000);
    expect(args.cash_flows.slice(1)).toEqual(result.yearly_oil_bbl.map(v => v * 30));
    const value = call('cash_flow_value', { ...args, discount_rate_percent: 10 });
    expect(value.isError).toBe(false);
    const npv = args.cash_flows.reduce((s, cf, t) => s + cf / 1.1 ** t, 0);
    expect(value.structuredContent.result.npv).toBeCloseTo(npv, 3);
    // Without a netback and an investment there is nothing to value.
    const { netback_per_bbl, investment, ...volumesOnly } = tool.example;
    expect(run(volumesOnly).result.cash_flow_value_arguments).toBeNull();
  });

  test('a harmonic tail without a limit and a flat profile have no finite EUR, and say so', () => {
    const harmonic = run({ ...tool.example, b_exponent: 1, recoverable_bbl: 1e9 });
    expect(harmonic.result.eur_bbl).toBeNull();
    expect(harmonic.result.remaining_after_last_year_bbl).toBeNull();
    expect(harmonic.warnings.join(' ')).toMatch(/no finite EUR/);
    const flat = run({ ...tool.example, nominal_decline_di_per_year: 0, recoverable_bbl: 1e9 });
    expect(flat.result.yearly_oil_bbl.slice(1)).toEqual(Array(5).fill(10000 * Y));
  });

  test('a recoverable volume reached only after the last year is a warning, not a refusal', () => {
    const late = run({ ...tool.example, nominal_decline_di_per_year: 0.1, recoverable_bbl: 30e6 });
    expect(late.result.total_oil_bbl).toBeLessThan(30e6);
    expect(late.result.eur_bbl).toBeGreaterThan(30e6);
    expect(late.warnings.join(' ')).toMatch(/goes on producing after year 6/);
  });

  test('the shut-in rate ends production; the decline is read as nominal and its first-year drop is stated', () => {
    // b = 0, Di = ln 2: the rate reaches 2,500 bbl/day two years after the plateau, at the end of year 5.
    const limited = run({ ...tool.example, economic_limit_bopd: 2500 }).result;
    expect(limited.yearly_oil_bbl[5]).toBe(0);
    expect(limited.eur_bbl).toBeCloseTo(q2(10000, 2500), 6);
    const envelope = run(tool.example);
    expect(envelope.assumptions.join(' ')).toMatch(/not an effective decline: the rate falls by 50\.00 % in the first year/);
    function q2(peak, limit) { return peak * Y * 2.5 + (peak - limit) * Y / Math.LN2; }
  });

  test('a decline entered in percent is flagged as a unit question', () => {
    const percent = run({ ...tool.example, nominal_decline_di_per_year: 5, recoverable_bbl: 1e9 });
    expect(percent.warnings.join(' ')).toMatch(/Check the unit of nominal_decline_di_per_year/);
  });

  test('the result says it is a screening profile and approves nothing', () => {
    expect(run(tool.example).validity_range[0]).toMatch(/not a reserves estimate.*approves no design or investment/);
  });
});
