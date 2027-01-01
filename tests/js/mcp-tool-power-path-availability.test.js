/**
 * power_path_availability: tests specific to this tool. Shared checks run in mcp-server.test.js.
 *
 * Comparators are hand arithmetic on independent two-state units (Billinton and Allan, Reliability Evaluation of
 * Power Systems, 2nd ed., 1996, Chapter 2): the probability of exactly j of n identical units out is
 * C(n, j) q^j (1 - q)^(n - j). Each expected value below is written by hand, not read from the tool or the
 * digitalmodel port.
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');

const CASE = {
  unit_ratings_kw: [600, 600, 600],
  forced_outage_rates: [0.02, 0.02, 0.02],
  load_kw: 1000,
  n_plus_k: 1,
};

describe('power_path_availability', () => {
  const tool = TOOLS.find(t => t.name === 'power_path_availability');
  const { call } = server();
  const run = args => call('power_path_availability', args);
  const ok = args => run(args).structuredContent;

  test('three fractional units still serve 500 kW after four outages', () => {
    const r = ok({ unit_ratings_kw: Array(7).fill(166.6666666667), forced_outage_rates: Array(7).fill(0.05),
      load_kw: 500, n_plus_k: 4 }).result;
    // With three units supplying 500.0000000001 kW, loss starts at five failures.
    const loss = 21 * 0.05 ** 5 * 0.95 ** 2 + 7 * 0.05 ** 6 * 0.95 + 0.05 ** 7;
    expect(r.loss_of_load_probability).toBeCloseTo(loss, 16);
    expect(r.loss_of_load_h_per_yr).toBeCloseTo(loss * 8760, 12);
    expect(r.meets_n_plus_k).toBe(true);
    expect(r.capacity_outage_table[4].capacity_out_kw).toBe(666.6666666668);
  });

  test('mixed ratings distinguish a 500 kW outage from three smaller outages', () => {
    const r = ok({ unit_ratings_kw: [166.6666666667, 166.6666666667, 166.6666666667, 500],
      forced_outage_rates: [0.02, 0.02, 0.02, 0.02], load_kw: 750 }).result;
    const rows = r.capacity_outage_table;
    expect(rows.map(row => row.capacity_out_kw).slice(3, 5)).toEqual([500, 500.0000000001]);
    // At least 500 kW is out if the large unit fails or all three small units alone fail.
    expect(rows[3].probability).toBeCloseTo(0.02 * 0.98 ** 3, 15);
    expect(rows[4].probability).toBeCloseTo(0.98 * 0.02 ** 3, 15);
    expect(rows[3].cumulative_probability).toBeCloseTo(0.02000784, 15);
    expect(rows[4].cumulative_probability).toBeCloseTo(0.001184, 15);
    // At 750 kW the large unit or any two small units out cause loss of load.
    expect(r.loss_of_load_probability).toBeCloseTo(0.02116032, 15);
  });

  test('the installed capacity warning uses the same exact tolerance as the reserve check', () => {
    const out = ok({ unit_ratings_kw: [0.7], forced_outage_rates: [1], load_kw: 0.700000001 });
    expect(out.warnings).toContain('The serviceable units together cannot carry the load.');
  });

  test('the row limit preserves independent outage states in its advice', () => {
    // The smaller units total 400 kW. Losing either 500 kW unit loses load (1 - 0.98^2).
    const ratings = [500, 500, 1, 2, 4, 8, 16, 32, 64, 128, 145];
    const reply = run({ unit_ratings_kw: ratings, forced_outage_rates: ratings.map(() => 0.02), load_kw: 1000 });
    expect(reply.isError).toBe(true);
    expect(reply.content[0].text).toMatch(/more than 1000.*independent/i);
    expect(reply.content[0].text).not.toMatch(/group identical/i);
  });

  test('18 of 19 units carry exactly 3150007.2 kW with one in reserve', () => {
    const r = ok({ unit_ratings_kw: Array(19).fill(175000.4), forced_outage_rates: Array(19).fill(0.02),
      load_kw: 3150007.2, n_plus_k: 1 }).result;
    expect(r.units_required_n).toBe(18);
    expect(r.meets_n_plus_k).toBe(true);
    expect(r.loss_of_load_probability).toBeCloseTo(1 - 0.98 ** 19 - 19 * 0.02 * 0.98 ** 18, 14);
  });

  test('the cumulative probability of all four units out is q to the fourth power', () => {
    const r = ok({ unit_ratings_kw: Array(4).fill(500), forced_outage_rates: Array(4).fill(0.0001),
      load_kw: 1500, n_plus_k: 1 }).result;
    expect(r.capacity_outage_table.at(-1).cumulative_probability).toBeCloseTo(1e-16, 28);
  });

  test('a rate one floating-point step above one is refused before the N check', () => {
    const reply = run({ unit_ratings_kw: [500], forced_outage_rates: [1 + Number.EPSILON], load_kw: 500, n_plus_k: 0 });
    expect(reply.isError).toBe(true);
    expect(reply.content[0].text).toMatch(/forced_outage_rates/);
  });

  test('dependence can raise availability when both units are required and defeat redundancy otherwise', () => {
    const args = { unit_ratings_kw: [500, 500], forced_outage_rates: [0.1, 0.1], load_kw: 1000 };
    const out = ok(args);
    // Coincident outages give 0.90 at either load.
    expect(out.result.availability).toBeCloseTo(0.81, 14);
    expect(ok({ ...args, load_kw: 500 }).result.availability).toBeCloseTo(0.99, 14);
    expect(out.warnings.join(' ')).toMatch(/raise or lower availability/i);
    expect(out.warnings.join(' ')).toMatch(/common-cause failures can defeat redundancy/i);
  });

  test.each([
    [[0, 1, 1, 1, 1], 0],
    [[0.001, 0.1, 0.1, 0.1, 0.1], 0.001],
  ])('only loss of the 1000 kW unit loses load at rates %j', (rates, loss) => {
    const result = ok({ unit_ratings_kw: [1000, ...Array(4).fill(1000 / 6)],
      forced_outage_rates: rates, load_kw: 1000, n_plus_k: 0 }).result;
    expect(result.loss_of_load_probability).toBeCloseTo(loss, 14);
    expect(result.loss_of_load_h_per_yr).toBeCloseTo(8760 * loss, 10);
  });

  test.each([0.005, 0.001])('the final cumulative probability is q^7 for q = %s', q => {
    const result = ok({ unit_ratings_kw: Array(7).fill(600), forced_outage_rates: Array(7).fill(q), load_kw: 600 }).result;
    const last = result.capacity_outage_table.at(-1);
    expect(last.cumulative_probability / q ** 7).toBeCloseTo(1, 14);
    expect(last.cumulative_probability).toBe(last.probability);
  });

  test('coincident outages can increase availability when both units are needed', () => {
    const out = ok({ ...CASE, unit_ratings_kw: [600, 600], forced_outage_rates: [0.02, 0.02] });
    expect(out.result.availability).toBeLessThan(1 - 0.02);
    expect(out.warnings.join(' ')).toMatch(/raise or lower availability.*common-cause failures can defeat redundancy/i);
  });

  test('the tool is listed, ports the digitalmodel function and its example is three 600 kW units at q = 0.02', () => {
    expect(tool).toBeDefined();
    expect(tool.example).toEqual(CASE);
    expect(tool.portedFrom).toEqual(['digitalmodel.power.datacenter.critical_power_capacity.power_path_availability']);
  });

  test('3 x 600 kW, q = 0.02: rows 0.98^3, 3(0.02)(0.98)^2, 3(0.02)^2(0.98), 0.02^3; LOLP = 0.001176 + 0.000008', () => {
    const r = ok(CASE).result;
    const rows = r.capacity_outage_table;
    expect(rows.map(x => x.capacity_out_kw)).toEqual([0, 600, 1200, 1800]);
    expect(rows[0].probability).toBeCloseTo(0.941192, 14);
    expect(rows[1].probability).toBeCloseTo(0.057624, 14);
    expect(rows[2].probability).toBeCloseTo(0.001176, 14);
    expect(rows[3].probability).toBeCloseTo(0.000008, 14);
    expect(rows[0].cumulative_probability).toBe(1);
    expect(rows[2].cumulative_probability).toBeCloseTo(0.001184, 14);
    expect(r.installed_kw).toBe(1800);
    expect(r.units_required_n).toBe(2);
    expect(r.loss_of_load_probability).toBeCloseTo(0.001184, 14);
    expect(r.availability).toBeCloseTo(0.998816, 14);
    expect(r.loss_of_load_h_per_yr).toBeCloseTo(0.001184 * 8760, 10);
    expect(r.meets_n_plus_k).toBe(true);
  });

  test('2 x 600 kW at 1000 kW is N, not N+1: LOLP = 2(0.02)(0.98) + 0.02^2 = 0.0396', () => {
    const r = ok({ ...CASE, unit_ratings_kw: [600, 600], forced_outage_rates: [0.02, 0.02] }).result;
    expect(r.loss_of_load_probability).toBeCloseTo(0.0396, 14);
    expect(r.availability).toBeCloseTo(0.9604, 14);
    expect(r.units_required_n).toBe(2);
    expect(r.meets_n_plus_k).toBe(false);
  });

  test('unequal units: 1000 + 500 kW at q = 0.1 and 0.2 carry 900 kW unless the 1000 kW unit is out (LOLP = 0.1)', () => {
    const r = ok({ unit_ratings_kw: [1000, 500], forced_outage_rates: [0.1, 0.2], load_kw: 900 }).result;
    expect(r.capacity_outage_table.map(x => x.capacity_out_kw)).toEqual([0, 500, 1000, 1500]);
    expect(r.capacity_outage_table.map(x => x.probability).map(p => Number(p.toFixed(12))))
      .toEqual([0.72, 0.18, 0.08, 0.02]);
    expect(r.loss_of_load_probability).toBeCloseTo(0.1, 14);
    expect(r.units_required_n).toBe(2);
    expect(r).not.toHaveProperty('meets_n_plus_k');
  });

  test('a load above the installed capacity is lost with every unit running and says so', () => {
    const out = ok({ ...CASE, load_kw: 2000 });
    expect(out.result.loss_of_load_probability).toBeCloseTo(1, 14);
    expect(out.result.units_required_n).toBeNull();
    expect(out.result.meets_n_plus_k).toBe(false);
    expect(out.warnings.join(' ')).toMatch(/does not carry the load with every unit running/);
    expect(out.warnings.join(' ')).toMatch(/common-cause failure/);
  });

  test('only 600 of 1200 installed kW can serve the 1000 kW load', () => {
    const out = ok({ ...CASE, unit_ratings_kw: [600, 600], forced_outage_rates: [1, 0] });
    expect(out.result).toMatchObject({ installed_kw: 1200, units_required_n: null, loss_of_load_probability: 1 });
    expect(out.warnings).toContain('The serviceable units together cannot carry the load.');
    expect(out.warnings.join(' ')).not.toMatch(/installed capacity does not carry/);
  });

  test('a unit with q = 1 is always out: 3 x 600 kW with one dead unit at 1000 kW is N, not N+1 (digitalmodel #8646)', () => {
    // Two serviceable units and N = 2, so the check 2 >= 2 + 1 fails.
    // The dead unit is always out, so load is lost when either live unit is out: 1 - 0.98^2 = 0.0396.
    const out = ok({ ...CASE, forced_outage_rates: [1, 0.02, 0.02] });
    expect(out.result.units_required_n).toBe(2);
    expect(out.result.meets_n_plus_k).toBe(false);
    expect(out.result.loss_of_load_probability).toBeCloseTo(0.0396, 14);
    expect(out.warnings.join(' ')).toMatch(/outage probability 1 cannot supply load or reserve/);
  });

  test('ratings and outage rates of different lengths are refused', () => {
    const r = run({ ...CASE, forced_outage_rates: [0.02, 0.02] });
    expect(r.isError).toBe(true);
    expect(r.content[0].text).toMatch(/forced_outage_rates: give one forced outage rate per unit rating/);
  });

  test('distinct outages that print as one capacity are refused, as digitalmodel refuses them', () => {
    // 66.66666666666667 + 133.33333333333334 is 1e-14 kW above 200 exactly, but both outages print as 200 kW.
    // Merged, the 200 kW-or-more probability is 0.02 + 0.98(0.02)^2 = 0.020392; split, a row would show 0.001184.
    const r = run({ unit_ratings_kw: [200, 66.66666666666667, 133.33333333333334],
      forced_outage_rates: [0.02, 0.02, 0.02], load_kw: 150 });
    expect(r.isError).toBe(true);
    expect(r.content[0].text).toMatch(/unit_ratings_kw: these ratings give outages that differ by less than the output precision/);
  });

  test('ratings whose outages stay distinct in output are still accepted', () => {
    // 200 and 66.67 + 133.33 = 200 exactly merge into one 200 kW key: 0.02 + 0.98(0.02)^2 = 0.020392.
    const rows = ok({ unit_ratings_kw: [200, 66.67, 133.33], forced_outage_rates: [0.02, 0.02, 0.02], load_kw: 150 })
      .result.capacity_outage_table;
    const at200 = rows.filter(x => x.capacity_out_kw === 200);
    expect(at200).toHaveLength(1);
    expect(at200[0].cumulative_probability).toBeCloseTo(0.020392, 14);
  });
});
