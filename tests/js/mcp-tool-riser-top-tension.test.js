/**
 * riser_top_tension: tests specific to this tool. Shared checks run in mcp-server.test.js.
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');

describe('riser_top_tension', () => {
  const tool = TOOLS.find(t => t.name === 'riser_top_tension');
  const { call } = server();
  const run = args => call('riser_top_tension', args);
  const ok = args => run(args).structuredContent;

  test('the invented example agrees with the hand calculation', () => {
    const { result } = ok(tool.example);
    // Ws fwt = 4000 x 1.05; Bn fbt = 2500 x 0.96; Ai (dm Hm - dw Hw) = 0.19 (14 x 1520 - 10.05 x 1500).
    expect(result.submerged_weight_term_kn).toBeCloseTo(4200, 9);
    expect(result.buoyancy_term_kn).toBeCloseTo(-2400, 9);
    expect(result.contents_term_kn).toBeCloseTo(1178.95, 9);
    expect(result.slip_ring_tension_kn).toBeCloseTo(2978.95, 9);
    // N / (Rf (N - n)) = 6 / (0.9 x 5); T = T_SR x factor x fleet-angle factor.
    expect(result.tensioner_system_factor).toBeCloseTo(6 / 4.5, 12);
    expect(result.minimum_top_tension_kn).toBeCloseTo(2978.95 * (6 / 4.5) * 1.02, 9); // 4,051.372
    expect(result.minimum_top_tension_kn).toBeCloseTo(4051.372, 3);
  });

  test('the parts add up to the slip-ring tension and the top tension', () => {
    const { result: r } = ok(tool.example);
    const sr = r.submerged_weight_kn + r.weight_tolerance_kn - r.buoyancy_uplift_kn + r.buoyancy_loss_kn + r.contents_term_kn;
    expect(sr).toBeCloseTo(r.slip_ring_tension_kn, 9);
    expect(r.weight_tolerance_kn).toBeCloseTo(200, 9);
    expect(r.buoyancy_loss_kn).toBeCloseTo(100, 9);
    expect(r.slip_ring_tension_kn + r.efficiency_and_fleet_angle_kn + r.tensioners_lost_kn).toBeCloseTo(r.minimum_top_tension_kn, 9);
    // With no unit lost, the top tension is T_SR x 1/Rf x fleet-angle factor.
    expect(r.minimum_top_tension_no_unit_lost_kn).toBeCloseTo(2978.95 / 0.9 * 1.02, 9);
  });

  test('the tension with one tensioner lost is returned whatever the number of failed units given', () => {
    const two = ok({ ...tool.example, n_lost: 2 }).result;
    expect(two.minimum_top_tension_kn).toBeCloseTo(2978.95 * (6 / (0.9 * 4)) * 1.02, 9);
    expect(two.minimum_top_tension_one_unit_lost_kn).toBeCloseTo(ok(tool.example).result.minimum_top_tension_kn, 9);
    const single = ok({ ...tool.example, tensioners: 1, n_lost: 0 }).result;
    expect(single.minimum_top_tension_one_unit_lost_kn).toBeNull();
  });

  test('the factors held by digitalmodel are used when none is given, and the result says so', () => {
    const { f_wt, f_bt, ...bare } = tool.example;
    const envelope = ok(bare);
    expect(envelope.result.f_wt).toBe(1.05);
    expect(envelope.result.f_bt).toBe(0.96);
    expect(envelope.assumptions.join(' ')).toMatch(/f_wt = 1\.05 and f_bt = 0\.96 as held by digitalmodel/);
  });

  test('a production riser is refused, and the reason is given', () => {
    const reply = run({ ...tool.example, riser_type: 'production' });
    expect(reply.isError).toBe(true);
    expect(reply.content[0].text).toMatch(/drilling risers only/);
  });

  test('a riser with net uplift at the slip ring is refused with its tension', () => {
    const reply = run({ ...tool.example, buoyancy_kn: 6000 });
    expect(reply.isError).toBe(true);
    expect(reply.content[0].text).toMatch(/slip-ring tension is -381\.05 kN/);
  });

  test('the result is a screen and approves no design', () => {
    expect(ok(tool.example).validity_range.join(' ')).toMatch(/approves no design/);
  });
});
