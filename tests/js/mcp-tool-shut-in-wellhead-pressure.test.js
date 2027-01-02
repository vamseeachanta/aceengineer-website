/**
 * shut_in_wellhead_pressure: tests specific to this tool. Shared checks run in mcp-server.test.js.
 *
 * Expected values are the golden cases of digitalmodel issue 7827, from a re-implementation of a legacy workbook's
 * macro functions with synthetic inputs (not from this tool and not from digitalmodel). Issue tolerances: relative
 * 1e-6 on the pseudo-criticals, gas gravity and Z, 1e-5 on the stepwise wellhead pressure. The bottom-hole gradient
 * is checked at 5e-5: the workbook density uses 459.69 for degF to degR, the engine 459.67 (0.02 / 709.67 = 2.82e-5
 * relative in case 1; against the rounded table values the gaps are 2.67e-5, 2.42e-5 and 3.37e-5).
 *
 * The workbook and the pinned engine stop each step iteration at an absolute 0.1 psi and keep the previous value. This tool
 * iterates to 1e-12 of the pressure (review round 2), so its wellhead pressures sit 0.058, 0.102 and 0.079 psi above
 * the workbook values (7.2e-6, 8.7e-6 and 1.7e-5 relative); they are checked against the workbook at 2e-5. The
 * integration itself is checked against `rk4`: an independent fourth-order Runge-Kutta integration of the same ODE,
 * dp/dz = -0.01875 gamma_g p / (Z T_R) with Z from bisection on the Hall-Yarborough function, at 2,000 and 4,000
 * steps (the two agree to 1e-12). Written in Python for review round 2, not derived from this tool.
 * A requested step is refined until a half-step column agrees within 5e-7 (review round 3). On these golden columns
 * the pressure stays within 7e-7 of `rk4` at every step; the check is not a bound (review round 4, below).
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');

const ORDER = ['N2', 'C1', 'CO2', 'C2', 'H2S', 'C3', 'iC4', 'nC4', 'iC5', 'nC5', 'C6'];
const comp = values => Object.fromEntries(ORDER.map((k, i) => [k, values[i]]).filter(([, v]) => v !== 0));

const CASES = [
  {
    args: { composition: comp([1, 90, 2, 4, 0, 2, 0.5, 0.5, 0, 0, 0]), p_bh_psia: 10000, t_bh_f: 250, t_s_f: 60, tvd_ft: 15000 },
    tpc: 362.241406, ppc: 672.159491, gamma: 0.630662, z: 1.387722, g: 0.12, whp: 8049.4289, rk4: 8049.486133,
  },
  {
    args: { composition: comp([0.5, 80, 5, 6, 5, 2, 0.5, 0.5, 0.25, 0.25, 0]), p_bh_psia: 15000, t_bh_f: 300, t_s_f: 70, tvd_ft: 20000 },
    tpc: 379.815701, ppc: 693.133007, gamma: 0.708076, z: 1.721627, g: 0.152178, whp: 11754.0172, rk4: 11754.118616,
  },
  {
    args: { composition: comp([1, 75, 0, 10, 0, 6, 2, 3, 1, 1, 1]), p_bh_psia: 6000, t_bh_f: 200, t_s_f: 50, tvd_ft: 10000 },
    tpc: 418.6924, ppc: 659.007, gamma: 0.800233, z: 1.071875, g: 0.127244, whp: 4610.7495, rk4: 4610.828216,
  },
];

describe('shut_in_wellhead_pressure', () => {
  const tool = TOOLS.find(t => t.name === 'shut_in_wellhead_pressure');
  const { call } = server();
  const run = args => call('shut_in_wellhead_pressure', args);
  const ok = args => run(args).structuredContent;
  const rel = (actual, expected, tol) => expect(Math.abs(actual - expected)).toBeLessThanOrEqual(tol * Math.abs(expected));

  test('the tool is listed, ports the digitalmodel gas column, and its example is golden case 1 of issue 7827', () => {
    expect(tool).toBeDefined();
    expect(tool.portedFrom).toEqual([
      'digitalmodel.well.gas_column.pseudo_criticals',
      'digitalmodel.well.gas_column.pressure_profile',
    ]);
    expect(tool.example).toEqual(CASES[0].args);
  });

  test.each(CASES.map((c, i) => [i + 1, c]))('golden case %i: pseudo-criticals, Z, bottom gradient and wellhead pressure', (_, c) => {
    const { result: r } = ok(c.args);
    rel(r.tpc_corrected_r, c.tpc, 1e-6);
    rel(r.ppc_corrected_psia, c.ppc, 1e-6);
    rel(r.gamma_g, c.gamma, 1e-6);
    rel(r.z_bottom, c.z, 1e-6);
    rel(r.gradient_bottom_psi_ft, c.g, 5e-5);
    rel(r.wellhead_pressure_psia, c.whp, 2e-5);
    rel(r.wellhead_pressure_psia, c.rk4, 5e-7);
    expect(r.wellhead_pressure_psia).toBeLessThan(c.args.p_bh_psia);
    expect(r.column_steps).toBe(Math.round(c.args.tvd_ft / 100));
  });

  test('a 10 ft step converges to the integrated column (review round 2, point 1)', () => {
    const { result: r, warnings } = ok({ ...CASES[0].args, step_ft: 10 });
    expect(r.column_steps).toBe(1500);
    rel(r.wellhead_pressure_psia, CASES[0].rk4, 1e-8);
    expect(warnings).toEqual([]);
  });

  // Review round 3, point 1: a coarse step is refined until a half-step column agrees within 5e-7, so every step
  // gives the integrated column within 7e-7 (4/3 of 5e-7 for this second-order step).
  test.each([10, 100, 250, 1000, 5000])('step %i ft stays within 7e-7 of the integrated column for every golden case', step => {
    for (const c of CASES) rel(ok({ ...c.args, step_ft: step }).result.wellhead_pressure_psia, c.rk4, 7e-7);
  });

  test('a 5000 ft step on a 12,000 ft N2-CO2 column is refined, not 1.6 % high (review round 3, point 1)', () => {
    const args = { composition: { N2: 30, CO2: 70 }, p_bh_psia: 4500, t_bh_f: 110, t_s_f: 60, tvd_ft: 12000 };
    // rk4 at 1,000 and 2,000 steps: 1797.5315920 psia (the reviewer's RK4 at 4,000 steps: 1797.531592).
    const RK4 = 1797.531592;
    const coarse = ok({ ...args, step_ft: 5000 });
    rel(coarse.result.wellhead_pressure_psia, RK4, 7e-7);
    expect(coarse.result.column_steps).toBeGreaterThan(2);
    expect(coarse.warnings.join(' ')).toMatch(/requested step of 5000 ft did not converge; the column was refined to \d+ steps/);
    // The default 100 ft step gave 1797.540250 (4.8e-6 high) before the refinement.
    rel(ok(args).result.wellhead_pressure_psia, RK4, 7e-7);
  });

  // Review round 4, point 1: the 5e-7 half-step check is not a bound. rk4 values at 400/800 and 1,000/2,000 steps
  // (agree within 1e-14): methane 1869.400768 psia (the second reader found 5.39e-7 at a 1000 ft step), steep column
  // 2420.202984 psia, where 2 and 4 steps agree within 3.9e-7 but 2 steps are 2.58e-6 high.
  test('the refinement check is not a bound: stated accuracy matches a natural and a steep column (review round 4, point 1)', () => {
    const methane = { composition: { C1: 1 }, p_bh_psia: 2000, t_bh_f: 120, t_s_f: 70, tvd_ft: 3000 };
    for (const step of [10, 100, 250, 1000, 5000]) rel(ok({ ...methane, step_ft: step }).result.wellhead_pressure_psia, 1869.400768, 7e-7);
    const steep = { composition: { CO2: 7.383, C6: 4.195, iC5: 9.28, C1: 59.587386 }, p_bh_psia: 2470.3, t_bh_f: 360, t_s_f: 135.7, tvd_ft: 623 };
    const r = ok({ ...steep, step_ft: 250 });
    expect(r.result.column_steps).toBe(2);
    expect(r.warnings).toEqual([]);
    const gap = (r.result.wellhead_pressure_psia - 2420.202984) / 2420.202984;
    expect(gap).toBeGreaterThan(2.5e-6);
    expect(gap).toBeLessThan(2.7e-6);
    const limit = tool.evidence.known_limits.join(' ');
    expect(limit).toMatch(/This is a check, not a bound/);
    expect(limit).toMatch(/0\.05 degF\/ft were within 7e-7 \(largest 6\.7e-7\)/);
    expect(limit).toMatch(/0\.36 degF\/ft column of 623 ft was 2\.6e-6 high/);
    expect(limit).not.toMatch(/5\.1e-7|six columns/);
  });

  test.each([10, 50, 100, 250, 5000])('pure CO2 below its critical temperature is refused at a %i ft step', step => {
    // Tpr at 60 degF is 519.67 / 547.49 = 0.949: the Hall-Yarborough Z jumps between roots and no column converges.
    // Before the refinement the 50, 100 and 250 ft steps returned 739.75, 738.77 and 735.66 psia.
    const reply = run({ composition: { CO2: 70 }, p_bh_psia: 4500, t_bh_f: 110, t_s_f: 60, tvd_ft: 12000, step_ft: step });
    expect(reply.isError).toBe(true);
    expect(reply.content[0].text).toMatch(/did not converge/);
  });

  test('a positive depth shorter than half a step still takes one step (review round 2, point 2)', () => {
    const args = { composition: { C1: 100 }, p_bh_psia: 1000, t_bh_f: 90, t_s_f: 70, tvd_ft: 2000, step_ft: 5000 };
    const { result: r } = ok(args);
    // One step is 2.3e-6 above rk4 (957.383577 psia at 400 steps), so the refinement adds steps.
    expect(r.column_steps).toBeGreaterThanOrEqual(1);
    rel(r.wellhead_pressure_psia, 957.383577, 7e-7);
    const shallow = ok({ ...CASES[0].args, tvd_ft: 1, step_ft: 5000 }).result;
    expect(shallow.column_steps).toBe(1);
    expect(shallow.wellhead_pressure_psia).toBeLessThan(10000);
  });

  test.each([
    ['a boolean pressure', a => { a.p_bh_psia = true; }, /p_bh_psia: must be a number/],
    ['a null depth', a => { a.tvd_ft = null; }, /tvd_ft/],
    ['a boolean step', a => { a.step_ft = false; }, /step_ft: must be a number/],
    ['a step as text with a unit', a => { a.step_ft = '100 ft'; }, /step_ft: must be a number/],
    ['a date as a temperature', a => { a.t_s_f = '2026-12-31'; }, /t_s_f: must be a number/],
    ['an array as a temperature', a => { a.t_bh_f = [250]; }, /t_bh_f: must be a number/],
    ['a boolean mole fraction', a => { a.composition = { ...a.composition, C1: true }; }, /composition\.C1: must be a number/],
    ['a null mole fraction', a => { a.composition = { ...a.composition, C1: null }; }, /composition\.C1/],
    ['a composition as text', a => { a.composition = 'C1'; }, /composition/],
  ])('%s is refused by the shared validator', (_, mutate, message) => {
    const args = JSON.parse(JSON.stringify(CASES[0].args));
    mutate(args);
    const reply = run(args);
    expect(reply.isError).toBe(true);
    expect(reply.content[0].text).toMatch(message);
  });

  test('mole percent and mole fraction give the same answer', () => {
    const fractions = Object.fromEntries(Object.entries(CASES[0].args.composition).map(([k, v]) => [k, v / 100]));
    const a = ok(CASES[0].args).result;
    const b = ok({ ...CASES[0].args, composition: fractions }).result;
    rel(b.wellhead_pressure_psia, a.wellhead_pressure_psia, 1e-12);
  });

  test('a zero-depth column returns the bottom-hole pressure', () => {
    const { result: r } = ok({ ...CASES[0].args, tvd_ft: 0 });
    expect(r.wellhead_pressure_psia).toBe(10000);
    expect(r.column_steps).toBe(0);
  });

  test('a C7+ fraction is refused, as the engine does', () => {
    const reply = run({ ...CASES[0].args, composition: { ...CASES[0].args.composition, 'C7+': 1 } });
    expect(reply.isError).toBe(true);
    expect(reply.content[0].text).toMatch(/C7\+/);
  });

  test('a surface temperature below the assumed screening limits gives a warning, and case 1 gives none', () => {
    const envelope = ok({ ...CASES[0].args, t_s_f: -30 }); // Tpr at the top 429.67/362.24 = 1.186
    expect(envelope.warnings.join(' ')).toMatch(/Hall-Yarborough outside the assumed screening limits 1.2 <= Tpr <= 3, Ppr <= 30/);
    expect(ok(CASES[0].args).warnings).toEqual([]);
  });
});
