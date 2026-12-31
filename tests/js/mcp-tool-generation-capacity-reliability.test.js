/**
 * generation_capacity_reliability: tests specific to this tool. Shared checks run in mcp-server.test.js.
 *
 * Comparators are written by hand from the two-state unit model and the capacity outage probability table
 * (Billinton and Allan, Reliability Evaluation of Power Systems, 2nd ed., 1996, chapter 2), as in
 * tests/power/test_generation_screens_8065.py of digitalmodel. No expected value is read from the tool.
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');

// Synthetic hand-check plant: two 50 MW units, forced outage rate 0.02 each, 60 MW load.
const CASE = { unit_ratings_mw: [50, 50], forced_outage_rates: [0.02, 0.02], load_mw: 60, n_plus_k: 1 };

describe('generation_capacity_reliability', () => {
  const tool = TOOLS.find(t => t.name === 'generation_capacity_reliability');
  const { call } = server();
  const ok = args => call('generation_capacity_reliability', args).structuredContent;

  test('the tool is listed, ports the digitalmodel screen and its example is the two-unit plant', () => {
    expect(tool).toBeDefined();
    expect(tool.example).toEqual(CASE);
    expect(tool.portedFrom).toEqual(['digitalmodel.power.generation_screens.generation_capacity_reliability']);
  });

  test('two-unit capacity outage table by hand: 0.98^2, 2 x 0.02 x 0.98, 0.02^2', () => {
    const r = ok(CASE).result;
    const t = r.capacity_outage_table;
    expect(t.map(row => [row.capacity_out_mw, row.capacity_available_mw])).toEqual([[0, 100], [50, 50], [100, 0]]);
    expect(t[0].probability).toBeCloseTo(0.9604, 15);
    expect(t[1].probability).toBeCloseTo(0.0392, 15);
    expect(t[2].probability).toBeCloseTo(0.0004, 15);
    expect(t.map(row => row.cumulative_probability)).toEqual([expect.closeTo(1, 15), expect.closeTo(0.0396, 15), expect.closeTo(0.0004, 15)]);
  });

  test('LOLP at 60 MW is P(50 MW or more out) = 0.0396, 346.896 h per year at constant load', () => {
    const r = ok(CASE).result;
    expect(r.installed_capacity_mw).toBe(100);
    expect(r.loss_of_load_probability).toBeCloseTo(0.0396, 15);
    expect(r.probability_load_served).toBeCloseTo(0.9604, 15);
    expect(r.loss_of_load_expectation_h_per_yr_constant_load).toBeCloseTo(0.0396 * 8760, 10);
    expect(r.expected_available_capacity_mw).toBeCloseTo(98, 12);
    expect(r.expected_capacity_availability).toBeCloseTo(0.98, 14);
    expect(r.n_plus_k).toEqual({ k: 1, capacity_after_outage_mw: 50, margin_mw: -10, passes: false });
  });

  test('at 50 MW one unit carries the load: LOLP = 0.02^2 and N+1 passes with zero margin', () => {
    const r = ok({ ...CASE, load_mw: 50 }).result;
    expect(r.loss_of_load_probability).toBeCloseTo(0.0004, 15);
    expect(r.n_plus_k).toEqual({ k: 1, capacity_after_outage_mw: 50, margin_mw: 0, passes: true });
  });

  test('decimal ratings at zero margin: N+1 passes within 1e-9 MW, as in digitalmodel#8118', () => {
    // 10.1 + 20.2 = 30.299999999999997 in floating point; the remaining units carry exactly the 30.3 MW load.
    const r = ok({ unit_ratings_mw: [10.1, 20.2, 60.7], forced_outage_rates: [0.02, 0.02, 0.02], load_mw: 30.3, n_plus_k: 1 }).result;
    expect(r.n_plus_k.capacity_after_outage_mw).toBeCloseTo(30.3, 12);
    expect(r.n_plus_k.passes).toBe(true);
    const short = ok({ unit_ratings_mw: [10.1, 20.2, 60.7], forced_outage_rates: [0.02, 0.02, 0.02], load_mw: 30.300001, n_plus_k: 1 }).result;
    expect(short.n_plus_k.passes).toBe(false);
  });

  // Binomial tails P(X > k). With exactly k units out, the remaining units meet the load.
  test.each([
    [7, 0.02, 5, 4, 6.49792e-8],
    [9, 0.05, 10, 3, 0.0006425746953125],
    [10, 0.05, 10, 4, 0.0000636898314453125],
  ])('%i units of 5/3 MW give the same load threshold in the table and N+k', (n, q, load, k, tail) => {
    const r = ok({ unit_ratings_mw: Array(n).fill(5 / 3), forced_outage_rates: Array(n).fill(q), load_mw: load, n_plus_k: k }).result;
    expect(r.n_plus_k.passes).toBe(true);
    expect(r.loss_of_load_probability).toBeCloseTo(tail, 15);
    expect(r.loss_of_load_expectation_h_per_yr_constant_load).toBeCloseTo(8760 * tail, 12);
    expect(r.capacity_outage_table).toHaveLength(n + 1);
    expect(r.capacity_outage_table[k].capacity_available_mw).toBeCloseTo(load, 12);
  });

  test('coincident outages can raise LOLP at 50 MW and lower it at 60 MW', () => {
    const coincident = 0.02; // Both units are out together with the same marginal rate.
    const peak = ok(CASE);
    expect(ok({ ...CASE, load_mw: 50 }).result.loss_of_load_probability).toBeLessThan(coincident);
    expect(peak.result.loss_of_load_probability).toBeGreaterThan(coincident);
    expect(peak.warnings.join(' ')).toMatch(/increase or decrease LOLP.*load.*outage model/);
  });

  test('a load duration curve can match peak LOLE and exceed mean-load LOLE', () => {
    const hours = load => ok({ ...CASE, load_mw: load }).result.loss_of_load_expectation_h_per_yr_constant_load;
    expect((hours(55) + hours(60)) / 2).toBeCloseTo(346.896, 10);
    expect((hours(40) + hours(60)) / 2).toBeCloseTo(175.2, 10);
    expect(hours(50)).toBeCloseTo(3.504, 10);
    expect(ok(CASE).assumptions.join(' ')).toMatch(/peak.*upper bound.*capacity threshold/);
  });

  test('a 768-state plant needs a larger table, with the two 256 MW units kept separate', () => {
    const reply = call(tool.name, {
      unit_ratings_mw: [1, 2, 4, 8, 16, 32, 64, 128, 256, 256],
      forced_outage_rates: Array(10).fill(0.1), load_mw: 256, n_plus_k: 1,
    });
    expect(reply.isError).toBe(true);
    expect(reply.content[0].text).toMatch(/512 rows.*solver.*full table/);
    expect(reply.content[0].text).not.toMatch(/group identical units/);
  });

  test('outage rates include 0 and 1 but exclude the next representable value above 1', () => {
    expect(ok({ ...CASE, forced_outage_rates: [0, 1] }).result.probability_load_served).toBe(0);
    const reply = call(tool.name, { ...CASE, forced_outage_rates: [0.1, 1 + Number.EPSILON] });
    expect(reply.isError).toBe(true);
    expect(reply.content[0].text).toMatch(/forced_outage_rates\.1.*0.*1/);
  });

  test('installed capacity equal to the load within 1e-9 MW is not flagged as below it', () => {
    const out = ok({ unit_ratings_mw: [10.1, 20.2], forced_outage_rates: [0.02, 0.02], load_mw: 30.3, n_plus_k: 0 });
    expect(out.result.n_plus_k.passes).toBe(true);
    expect(out.warnings.join(' ')).not.toMatch(/below the load/);
  });

  test('unequal units: 30 and 20 MW give four states; N+0 keeps the installed capacity', () => {
    const r = ok({ unit_ratings_mw: [30, 20], forced_outage_rates: [0.1, 0.05], load_mw: 25, n_plus_k: 0 }).result;
    expect(r.capacity_outage_table.map(row => row.capacity_out_mw)).toEqual([0, 20, 30, 50]);
    // Available below 25 MW: 20 MW (30 out) 0.1 x 0.95, 0 MW 0.1 x 0.05.
    expect(r.loss_of_load_probability).toBeCloseTo(0.1 * 0.95 + 0.1 * 0.05, 15);
    expect(r.n_plus_k.capacity_after_outage_mw).toBe(50);
  });

  test('the engine warnings reach the caller; installed capacity below the load is flagged', () => {
    const out = ok({ ...CASE, load_mw: 120 });
    expect(out.result.loss_of_load_probability).toBeCloseTo(1, 15);
    expect(out.warnings.join(' ')).toMatch(/installed capacity 100\.000 MW is below the load 120\.000 MW/);
    expect(out.warnings.join(' ')).toMatch(/common-cause outages/);
  });
});
