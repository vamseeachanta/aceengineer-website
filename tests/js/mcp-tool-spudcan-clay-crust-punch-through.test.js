/**
 * spudcan_clay_crust_punch_through: tests specific to this tool. Shared checks run in mcp-server.test.js.
 *
 * Expected values are hand calculations of the weak-layer paper (2015) equation 6 with 4 alpha = 3,
 * q_net = min(N su_t, N su_b + 3 su_t (H - z) / D), the same ones digitalmodel pins in
 * tests/contracts/mcp_candidate_functions.yaml (#7713) and tests/geotechnical/test_spudcan_clay_crust_7713.py.
 * Inputs are assumed, not a published case: D = 12 m, H = 3 m, su = 80 over 15 kPa, 7 and 6 kN/m3.
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');

const { answer } = require('../../scripts/mcp/report-answer');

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

  test('both uniform factors peak between the last crust sample and the interface', () => {
    const args = { ...tool.example, crust_thickness_m: 6, su_crust_kpa: 40, su_soft_kpa: 39.5, preload_kn: 35000 };
    const { result } = ok(args);
    // 10 kPa/m of punching resistance puts the crossings at 5.6975 and 5.683 m.
    rel(result.peak_reaction_depth_m, 5.6975);
    rel(result.peak_load_6_05_kn, 281.8825 * AREA);
    rel(result.peak_load_6_34_kn, 293.381 * AREA);
    rel(result.interface_load_kn, 280.975 * AREA);
    expect(result.capacity_drop).toBe(true);
    expect(result.punch_through_flag).toBe(true);
    expect(ok({ ...args, preload_kn: 31880 }).result.punch_through_flag).toBe(false);
  });

  test('a positive gradient can move the governing peak between samples', () => {
    const args = {
      diameter_m: 15, crust_thickness_m: 5, su_crust_kpa: 45, su_soft_kpa: 40, soft_bottom_m: 20,
      crust_weight_kn_m3: 6, soft_weight_kn_m3: 6, preload_kn: 56000, soft_gradient_kpa_m: 3.5,
    };
    const { result } = ok(args);
    // 2.3 kPa between the cap and the interface support, at 9 kPa/m.
    rel(result.peak_reaction_depth_m, 5 - 2.3 / 9);
    rel(result.peak_reaction_kn, 55447.14684045135);
    rel(result.interface_load_kn, 55311.665657265294);
    expect(result.capacity_drop).toBe(true);
    expect(result.punch_through_flag).toBe(true);
  });

  test.each([
    [9, 135.75, /rises/],
    [6, 120.75, /constant/],
  ])('the report describes a crust with unit weight %i and no interior peak', (weight, pressure, trend) => {
    const inputs = { ...tool.example, diameter_m: 20, crust_thickness_m: 5, su_crust_kpa: 40,
      crust_weight_kn_m3: weight, preload_kn: 50000 };
    const { result } = ok(inputs);
    rel(result.peak_reaction_kn, pressure * AREA_20);
    if (weight === 9) expect(result.peak_reaction_depth_m).toBe(5);
    expect(result.capacity_drop).toBe(false);
    expect(result.punch_through_flag).toBe(false);
    const summary = answer({ tool: tool.name, inputs, result });
    expect(summary).toMatch(trend);
    expect(summary).not.toMatch(/falling|falls/);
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

  // digitalmodel #7790: su_b(z) = su_b + k max(0, z - H) with the Hu et al. (2015) equation 5 reference q = 6.34 su_b(z) + 0.56 k D.
  // Lee et al. (2015) Group II geometry (D = 20 m, H = 10 m, 100 over 25 kPa, k = 2 kPa/m, 5.88 kN/m3), soft clay to 100 m.
  const groupII = {
    diameter_m: 20, crust_thickness_m: 10, su_crust_kpa: 100, su_soft_kpa: 25, soft_bottom_m: 100,
    crust_weight_kn_m3: 5.88, soft_weight_kn_m3: 5.88, preload_kn: 100000, soft_gradient_kpa_m: 2,
  };
  const AREA_20 = (Math.PI / 4) * 20 * 20;

  test('a soft-clay gradient raises the punching support by Hu equation 5; only the 6.34 factor runs', () => {
    const envelope = ok(groupII);
    const { result } = envelope;
    // 6.34 x 25 + 0.56 x 2 x 20 + 3 x 100 x 10 / 20 = 158.5 + 22.4 + 150 = 330.9 kPa at the mudline.
    rel(result.peak_reaction_kn, 330.9 * AREA_20, 1e-9);
    expect(result.peak_reaction_depth_m).toBe(0);
    // Crust base: 180.9 kPa net plus 5.88 x 10 overburden.
    rel(result.interface_load_kn, (180.9 + 58.8) * AREA_20, 1e-9);
    expect(result.governing_method).toBe('punching_6.34');
    expect(result.peak_load_6_05_kn).toBeNull();
    expect(result.spread_ratio).toBe(1);
    expect(result.soft_gradient_kpa_m).toBe(2);
    expect(result.not_established).toEqual(['punching_6.05', 'iso_19905_1_2016', 'sname_5_5a_brown_meyerhof']);
    // Soft-clay bottom: su_b(100) = 25 + 2 x 90 = 205 kPa; 6.34 x 205 + 22.4 = 1322.1 kPa net; 5.88 x 100 overburden.
    const bottom = result.curve[result.curve.length - 1];
    expect(bottom.tip_depth_m).toBe(100);
    rel(bottom.pressure_kpa, 1322.1 + 588, 1e-9);
    expect(envelope.assumptions.join(' ')).toMatch(/gradient 2 kPa\/m/);
  });

  test('the published support equation holds the interface strength through the crust', () => {
    const { method, assumptions, result } = ok(groupII);
    expect(method.description).toContain('su_b(z) = su_b + k max(0, z - H)');
    expect(assumptions.join(' ')).toContain('su_b(z) = 25 + 2 max(0, z - 10)');
    rel(result.curve[0].pressure_kpa, 330.9);
    const page = require('node:fs').readFileSync('docs/mcp/tools/spudcan_clay_crust_punch_through.md', 'utf8');
    expect(page).toContain('su_b(z) = su_b + k max(0, z - H)');
  });

  test('a zero gradient leaves the uniform screen unchanged', () => {
    const zero = ok({ ...tool.example, soft_gradient_kpa_m: 0 });
    const base = ok(tool.example);
    expect({ ...zero.result, soft_gradient_kpa_m: undefined }).toEqual({ ...base.result, soft_gradient_kpa_m: undefined });
    expect(zero.result.soft_gradient_kpa_m).toBe(0);
    expect(zero.warnings).toEqual(base.warnings);
  });

  test.each([
    ['a crust weaker than the soft clay', { su_crust_kpa: 10 }, /crust must be stronger than the soft clay/],
    ['a soft-clay bottom above the crust base', { soft_bottom_m: 2 }, /soft_bottom_m: must lie below the crust base/],
    ['a depth grid, which this tool does not take', { depths_m: [1, 10] }, /unknown field/],
    ['a negative soft-clay gradient', { soft_gradient_kpa_m: -1 }, /soft_gradient_kpa_m: must be at least 0/],
  ])('%s is refused', (_, change, message) => {
    const reply = run({ ...tool.example, ...change });
    expect(reply.isError).toBe(true);
    expect(reply.content[0].text).toMatch(message);
  });
});
