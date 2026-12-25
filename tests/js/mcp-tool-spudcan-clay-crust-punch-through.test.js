/**
 * spudcan_clay_crust_punch_through: tests specific to this tool. Shared checks run in mcp-server.test.js.
 *
 * Expected values are hand calculations of the weak-layer paper (2015) equation 6 with 4 alpha = 3,
 * q_net = min(N su_t, N su_b + 3 su_t (H - z) / D), the same ones digitalmodel pins in
 * tests/contracts/mcp_candidate_functions.yaml (#7713) and tests/geotechnical/test_spudcan_clay_crust_7713.py.
 * Inputs are assumed, not a published case: D = 12 m, H = 3 m, su = 80 over 15 kPa, 7 and 6 kN/m3.
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');

const AREA = (Math.PI / 4) * 12 * 12;

describe('spudcan_clay_crust_punch_through', () => {
  const tool = TOOLS.find(t => t.name === 'spudcan_clay_crust_punch_through');
  const { call } = server();
  const run = args => call('spudcan_clay_crust_punch_through', args);
  const ok = args => run(args).structuredContent;
  const rel = (actual, expected, tol = 1e-12) => expect(Math.abs(actual - expected)).toBeLessThanOrEqual(tol * Math.abs(expected));

  test('the example agrees with the hand calculation; the lower 6.05 factor governs', () => {
    const { result } = ok(tool.example);
    expect(result.governing_method).toBe('punching_6.05');
    // Peak at the mudline: (6.05 x 15 + 3 x 80 x 3 / 12) kPa x pi / 4 x 12^2 m2.
    rel(result.peak_reaction_kn, 17049.42333103181);
    rel(result.peak_reaction_kn, (6.05 * 15 + 60) * AREA);
    expect(result.peak_reaction_depth_m).toBe(0);
    // Interface: (6.05 x 15 + 7 x 3) kPa x area.
    rel(result.interface_load_kn, 12638.627245391737);
    rel(result.preload_to_peak_ratio, 1.759590305051358);
    rel(result.punch_through_margin_kn, 17049.42333103181 - 30000);
    expect(result.punch_through_flag).toBe(true);
    rel(result.peak_load_6_34_kn, (6.34 * 15 + 60) * AREA);
    rel(result.spread_ratio, (6.34 * 15 + 60) / (6.05 * 15 + 60));
  });

  test('the curve holds the mudline, nine crust points, the interface and the soft-clay bottom', () => {
    const { curve } = ok(tool.example).result;
    expect(curve.map(p => p.tip_depth_m)).toEqual([0, 0.3, 0.6, 0.9, 1.2, 1.5, 1.8, 2.1, 2.4, 2.7, 3, 24].map(
      (d, i) => (i >= 1 && i <= 9 ? (3 * i) / 10 : d)));
    expect(curve[0].branch).toBe('crust_punching');
    expect(curve[10].branch).toBe('soft_clay_general_shear');
    rel(curve[11].pressure_kpa, 6.05 * 15 + 21 + 6 * 21);
  });

  test('a preload below the peak is not flagged', () => {
    const { result } = ok({ ...tool.example, preload_kn: 10000 });
    expect(result.punch_through_flag).toBe(false);
    rel(result.punch_through_margin_kn, (6.05 * 15 + 60) * AREA - 10000);
  });

  test('the optional cone factor scales the crust strength and is reported', () => {
    const envelope = ok({ ...tool.example, crust_cone_factor: 1.7 });
    rel(envelope.result.su_crust_used_kpa, 136);
    rel(envelope.result.peak_reaction_kn, (6.05 * 15 + (3 * 136 * 3) / 12) * AREA);
    expect(envelope.assumptions.join(' ')).toMatch(/cone factor 1\.7/);
    const off = ok(tool.example);
    expect(off.result.crust_cone_factor).toBeNull();
    const outside = ok({ ...tool.example, crust_cone_factor: 2.5 });
    expect(outside.warnings.join(' ')).toMatch(/outside the stated range 1\.5-1\.9/);
  });

  test('the not-established methods and the mitigation note are stated', () => {
    const envelope = ok(tool.example);
    expect(envelope.result.not_established).toEqual(['iso_19905_1_2016', 'sname_5_5a_brown_meyerhof']);
    expect(envelope.assumptions.join(' ')).toMatch(/perforation drilling/);
    expect(envelope.validity_range.join(' ')).toMatch(/not an installation acceptance/);
  });

  test.each([
    ['a crust weaker than the soft clay', { su_crust_kpa: 10 }, /crust must be stronger than the soft clay/],
    ['a soft-clay bottom above the crust base', { soft_bottom_m: 2 }, /soft_bottom_m: must lie below the crust base/],
    ['a depth grid, which this tool does not take', { depths_m: [1, 10] }, /unknown field/],
  ])('%s is refused', (_, change, message) => {
    const reply = run({ ...tool.example, ...change });
    expect(reply.isError).toBe(true);
    expect(reply.content[0].text).toMatch(message);
  });
});
