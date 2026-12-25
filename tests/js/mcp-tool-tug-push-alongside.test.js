/**
 * tug_push_alongside: tests specific to this tool. Shared checks run in mcp-server.test.js.
 * Comparators are worked by hand from the drag form F = 1/2 rho V^2 A C_y, M = 1/2 rho V^2 A L C_n and the
 * two-support statics F_fwd + F_aft = F, F_fwd x_fwd + F_aft x_aft = M, after tests/tug/test_push_alongside_7718.py
 * in digitalmodel. 1 tf = 9.80665 kN (exact).
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');

const TF_N = 9806.65;
const WIND_F = 0.5 * 1.225 * 20 ** 2 * 3000 * 0.9; // 661 500 N
const WIND_M = 0.5 * 1.225 * 20 ** 2 * 3000 * 200 * 0.05; // 7 350 000 N m
const CURR_F = 0.5 * 1025 * 0.5 ** 2 * 2000 * 0.6; // 153 750 N
const F = WIND_F + CURR_F;
const F_FWD = (WIND_M - F * -60) / 120; // 468 875 N
const F_AFT = F - F_FWD;

describe('tug_push_alongside', () => {
  const tool = TOOLS.find(t => t.name === 'tug_push_alongside');
  const { call } = server();
  const run = args => call('tug_push_alongside', args);
  const ok = args => run(args).structuredContent;

  test('the tool is listed', () => {
    expect(tool).toBeDefined();
  });

  test('lateral force, yaw moment and the wind and current parts agree with the hand values', () => {
    const { result: r } = ok(tool.example);
    expect(r.lateral_force_kn).toBeCloseTo(F / 1000, 9);
    expect(r.yaw_moment_kn_m).toBeCloseTo(WIND_M / 1000, 9);
    expect(r.wind_force_kn).toBeCloseTo(661.5, 9);
    expect(r.current_force_kn).toBeCloseTo(153.75, 9);
  });

  test('the forward and aft push and the tugs needed: 468.875 kN forward needs 2 tugs of 40 tf push', () => {
    const { result: r } = ok(tool.example);
    expect(F_FWD).toBeCloseTo(468875, 6);
    expect(r.push_required_forward_tf).toBeCloseTo(F_FWD / TF_N, 9);
    expect(r.push_required_aft_tf).toBeCloseTo(F_AFT / TF_N, 9);
    expect(r.push_capacity_per_tug_tf).toBeCloseTo(40, 12);
    expect(r.tugs_needed_forward).toBe(2);
    expect(r.tugs_needed_aft).toBe(1);
    expect(r.tugs_needed_total).toBe(3);
    expect(r.status_forward).toBe('sized');
  });

  test('the limiting wind speed for one tug at each position uses exactly the forward capacity', () => {
    const fleet = { ...tool.example, tugs_fwd: 1, tugs_aft: 1 };
    const v = ok(fleet).result.limiting_wind_speed_m_s;
    const cap = 40 * TF_N;
    const expected = Math.sqrt((cap - CURR_F * 0.5) / (0.5 * 1.225 * 3000 * (54 + 10) / 120));
    expect(v).toBeCloseTo(expected, 9);
    const atLimit = ok({ ...fleet, wind_speed_m_s: v }).result;
    expect(Math.max(atLimit.utilisation_forward, atLimit.utilisation_aft)).toBeCloseTo(1, 9);
    expect(ok(fleet).result.status_forward).toBe('fail');
  });

  test('a negative share is a pull, outside the screen, and is warned', () => {
    const out = ok({ ...tool.example, wind_cn: 0.5 });
    expect(out.result.push_required_aft_tf).toBeLessThan(0);
    expect(out.result.status_aft).toBe('not established');
    expect(out.result.tugs_needed_aft).toBeNull();
    expect(out.result.tugs_needed_total).toBeNull();
    expect(out.warnings.join(' ')).toMatch(/pull/);
  });

  test('the forward position must lie forward of the aft position, and the push fraction at most 1', () => {
    expect(run({ ...tool.example, tug_fwd_m: -60 }).isError).toBe(true);
    expect(run({ ...tool.example, push_fraction: 1.5 }).isError).toBe(true);
  });

  test('the coefficient and push-fraction sources are named as not established', () => {
    const text = ok(tool.example).validity_range.join(' ');
    expect(text).toMatch(/coefficients .*not established/);
    expect(text).toMatch(/push fraction .*not established/);
  });

  test('tools/list keeps the entry under 1,850 characters and states the units', () => {
    const reply = server().post({ jsonrpc: '2.0', id: 1, method: 'tools/list' });
    const listed = reply.json.result.tools.find(t => t.name === 'tug_push_alongside');
    expect(JSON.stringify(listed).length + 1).toBeLessThan(1850);
    expect(listed.inputSchema.properties.bollard_pull_tf.title).toContain('[tf]');
  });
});
