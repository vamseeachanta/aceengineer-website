/**
 * drilling_riser_top_tension: tests specific to this tool. Shared checks run in mcp-server.test.js.
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');

describe('drilling_riser_top_tension', () => {
  const tool = TOOLS.find(t => t.name === 'drilling_riser_top_tension');
  const { call } = server();
  const run = args => call(tool.name, args).structuredContent;

  test('the invented example agrees with the hand calculation', () => {
    const { result } = run(tool.example);
    const area = Math.PI * 0.4826 ** 2 / 4;
    const contents = area * (1500 * 1520 - 1025 * 1500) * 9.80665 / 1000;
    const tsr = 9000 * 1.05 - 7000 * 0.96 + contents; // 4061.9 kN
    expect(result.slip_ring_tension_min_kn).toBeCloseTo(tsr, 9);
    expect(result.tensioner_factor_one_lost).toBeCloseTo(6 / (0.9 * 5), 12);
    expect(result.top_tension_one_lost_kn).toBeCloseTo(tsr * 6 / (0.9 * 5) * 1.02, 9); // 5524.2 kN
    expect(result.top_tension_one_lost_kn).toBeCloseTo(5524.2258, 3);
  });

  test('the parts add up to the totals', () => {
    const { result: r } = run(tool.example);
    expect(r.weight_term_kn + r.buoyancy_term_kn + r.contents_term_kn).toBeCloseTo(r.slip_ring_tension_min_kn, 9);
    expect(r.weight_term_kn - r.weight_tolerance_kn).toBeCloseTo(9000, 9);
    expect(-r.buoyancy_term_kn + r.buoyancy_loss_kn).toBeCloseTo(7000, 9);
    expect(r.top_tension_all_units_kn + r.tensioner_lost_allowance_kn).toBeCloseTo(r.top_tension_one_lost_kn, 9);
  });

  test('f_wt and f_bt are the values digitalmodel holds, and the assumption names their source', () => {
    const envelope = run(tool.example);
    expect(envelope.result).toMatchObject({ f_wt: 1.05, f_bt: 0.96 });
    expect(envelope.assumptions.join(' ')).toMatch(/ABS Guidance Notes on Drilling Riser Analysis \(2017\), Section 3\/3 iii\)/);
  });

  test('the digitalmodel test factor: 8 tensioners, Rf 0.9, fleet 1.02', () => {
    // test_minimum_top_tension_16q_composition: 1000 x 8 / (0.9 x 7) x 1.02.
    const r = run({ ...tool.example, tensioners: 8 }).result;
    expect(r.top_tension_one_lost_kn / r.slip_ring_tension_min_kn).toBeCloseTo(8 / (0.9 * 7) * 1.02, 12);
  });

  test('a production riser is refused with the reason', () => {
    const refused = call(tool.name, { ...tool.example, riser_type: 'production' });
    expect(refused.isError).toBe(true);
    expect(refused.content[0].text).toMatch(/marine drilling risers.*another basis/);
  });

  test('the result says it is a screening and approves nothing', () => {
    expect(run(tool.example).validity_range[0]).toMatch(/Marine drilling risers only.*approves no design/);
  });
});
