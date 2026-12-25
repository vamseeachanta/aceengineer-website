/**
 * shut_in_wellhead_pressure: tests specific to this tool. Shared checks run in mcp-server.test.js.
 *
 * Expected values are the golden cases of digitalmodel issue 7827, from a re-implementation of a legacy workbook's
 * macro functions with synthetic inputs (not from this tool and not from digitalmodel). Issue tolerances: relative
 * 1e-6 on the pseudo-criticals, gas gravity and Z, 1e-5 on the stepwise wellhead pressure. The bottom-hole gradient
 * is checked at 5e-5: the workbook density uses 459.69 for degF to degR, the engine 459.67 (2.8e-5 relative).
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');

const ORDER = ['N2', 'C1', 'CO2', 'C2', 'H2S', 'C3', 'iC4', 'nC4', 'iC5', 'nC5', 'C6'];
const comp = values => Object.fromEntries(ORDER.map((k, i) => [k, values[i]]).filter(([, v]) => v !== 0));

const CASES = [
  {
    args: { composition: comp([1, 90, 2, 4, 0, 2, 0.5, 0.5, 0, 0, 0]), p_bh_psia: 10000, t_bh_f: 250, t_s_f: 60, tvd_ft: 15000 },
    tpc: 362.241406, ppc: 672.159491, gamma: 0.630662, z: 1.387722, g: 0.12, whp: 8049.4289,
  },
  {
    args: { composition: comp([0.5, 80, 5, 6, 5, 2, 0.5, 0.5, 0.25, 0.25, 0]), p_bh_psia: 15000, t_bh_f: 300, t_s_f: 70, tvd_ft: 20000 },
    tpc: 379.815701, ppc: 693.133007, gamma: 0.708076, z: 1.721627, g: 0.152178, whp: 11754.0172,
  },
  {
    args: { composition: comp([1, 75, 0, 10, 0, 6, 2, 3, 1, 1, 1]), p_bh_psia: 6000, t_bh_f: 200, t_s_f: 50, tvd_ft: 10000 },
    tpc: 418.6924, ppc: 659.007, gamma: 0.800233, z: 1.071875, g: 0.127244, whp: 4610.7495,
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
    rel(r.wellhead_pressure_psia, c.whp, 1e-5);
    expect(r.wellhead_pressure_psia).toBeLessThan(c.args.p_bh_psia);
    expect(r.column_steps).toBe(Math.round(c.args.tvd_ft / 100));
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

  test('a surface temperature below the Standing-Katz fit gives a warning, and case 1 gives none', () => {
    const envelope = ok({ ...CASES[0].args, t_s_f: -30 }); // Tpr at the top 429.67/362.24 = 1.186
    expect(envelope.warnings.join(' ')).toMatch(/Hall-Yarborough outside its Standing-Katz fit/);
    expect(ok(CASES[0].args).warnings).toEqual([]);
  });
});
