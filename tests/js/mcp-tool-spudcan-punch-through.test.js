/**
 * spudcan_punch_through: tests specific to this tool. Shared checks run in mcp-server.test.js.
 *
 * Expected values are independent of the tool: digitalmodel tests/geotechnical/test_spudcan_tool_7321.py
 * pins them from a separate 60-digit evaluation of Hu et al. (2015) equations 4-14 for the
 * Hossain et al. (2019) Site 3 inputs (peak 405.06105400 kPa, 46,460.50289356 kN;
 * clay q(z) = 363.13709091 + 13.90772727 (z - 4.9) kPa; area 114.7 m2).
 */
const { answer } = require('../../scripts/mcp/report-answer');
const { server, TOOLS } = require('./mcp-tools/_helpers');

describe('spudcan_punch_through', () => {
  const tool = TOOLS.find(t => t.name === 'spudcan_punch_through');
  const { call } = server();
  const run = args => call('spudcan_punch_through', args);
  const ok = args => run(args).structuredContent;
  const rel = (actual, expected, tol) => expect(Math.abs(actual - expected)).toBeLessThanOrEqual(tol * Math.abs(expected));

  test('the report follows the change in reaction from the sand peak to the interface', () => {
    const thin = ok({ ...tool.example, sand_thickness_m: 2 });
    expect(thin.result.capacity_drop).toBe(false);
    expect(thin.result.peak_load_kn).toBeCloseTo(31787.129, 3);
    expect(thin.result.interface_load_kn).toBeCloseTo(32774.534, 3);
    expect(answer(thin)).toContain('rising to');
    expect(answer(ok(tool.example))).toContain('falling to');
  });

  test('uniform clay cannot support the preload even when the interface reaction rises', () => {
    const out = ok({ ...tool.example, sand_thickness_m: 2, clay_gradient_kpa_m: 0 });
    expect(out.result.punch_through_flag).toBe(false);
    expect(out.result.preload_equilibrium_depth_m).toBeNull();
    expect(out.warnings.join(' ')).toMatch(/no finite equilibrium/i);
    expect(answer(out)).toMatch(/no finite equilibrium/i);
  });

  test('the Site 3 example agrees with the independent evaluation', () => {
    const { result } = ok(tool.example);
    rel(result.peak_load_kn, 46460.50289356, 3e-8);
    expect(result.peak_depth_m).toBeCloseTo(0.588, 12);
    rel(result.interface_load_kn, 41651.82432727, 1e-9);
    expect(result.interface_depth_m).toBe(4.9);
    rel(result.post_peak_drop_kn, 46460.50289356 - 41651.82432727, 1e-7);
    expect(result.capacity_drop).toBe(true);
    expect(result.preload_reaches_peak).toBe(false);
    expect(result.punch_through_flag).toBe(false);
    // Linear mobilisation assumption: z = (35600 / 46460.50289356) x 0.588.
    rel(result.preload_equilibrium_depth_m, 0.45055044, 3e-8);
    rel(result.preload_utilisation_of_peak, 35600 / 46460.50289356, 3e-8);
  });

  test('without a grid the curve holds the mudline, the peak and the interface', () => {
    const { curve } = ok(tool.example).result;
    expect(curve.map(p => p.bearing_depth_m)).toEqual([0, 0.588, 4.9]);
    expect(curve.map(p => p.curve_branch)).toEqual(['illustrative_mobilization', 'peak', 'clay']);
    rel(curve[2].pressure_kpa, 363.13709091, 1e-9);
  });

  test('a preload past the peak is flagged, with the static recovery depths', () => {
    const { result } = ok({ ...tool.example, preload_kn: 60000 });
    expect(result.punch_through_flag).toBe(true);
    // z = 4.9 + (load / 114.7 - 363.13709091) / 13.90772727.
    rel(result.peak_recovery_depth_m, 7.91443667, 3e-8);
    rel(result.preload_equilibrium_depth_m, 16.40199848, 3e-8);
  });

  test('zero clay gradient gives no finite recovery, which is not a safe outcome', () => {
    const envelope = ok({ ...tool.example, clay_gradient_kpa_m: 0, preload_kn: 60000 });
    expect(envelope.result.peak_recovery_depth_m).toBeNull();
    expect(envelope.result.preload_equilibrium_depth_m).toBeNull();
    expect(envelope.warnings.join(' ')).toMatch(/no finite recovery/);
  });

  test('the illustrative method assumptions are echoed', () => {
    const envelope = ok(tool.example);
    expect(envelope.result.critical_state_friction_deg).toBe(31);
    expect(envelope.result.log_crushing_strength_kpa).toBe(10);
    expect(envelope.result.base_cone_angle_deg).toBe(13);
    expect(envelope.assumptions.join(' ')).toMatch(/illustrative values held by digitalmodel/);
  });

  test.each([
    ['H/D above 1, outside the Hu calibration', { sand_thickness_m: 13 }, /0\.16 <= H\/D <= 1\.0/],
    ['an area that does not match the diameter', { spudcan_area_m2: 200 }, /differ by more than 2 percent/],
    ['a depth grid, which this tool does not take', { depths_m: [1, 10] }, /unknown field/],
  ])('%s is refused', (_, change, message) => {
    const reply = run({ ...tool.example, ...change });
    expect(reply.isError).toBe(true);
    expect(reply.content[0].text).toMatch(message);
  });

  test('the result is a screen and accepts no installation', () => {
    expect(ok(tool.example).validity_range.join(' ')).toMatch(/not an installation acceptance/);
  });
});
