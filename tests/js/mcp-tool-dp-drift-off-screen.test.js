/**
 * dp_drift_off_screen: tests specific to this tool. Shared checks run in mcp-server.test.js.
 * Expected values are hand checks of the constant-acceleration drift (digitalmodel #9655 tests), not the tool.
 */
const { server, toolNamed } = require('./mcp-tools/_helpers');
const { calculate } = require('../../mcp-server/server');

// Constructed benchmark W2006: 113.2 m limit, 36,520 N on 1.0e7 kg, EDS 45 s, from rest.
const BASE = { r_watch_m: 113.2, f_env_n: 36520, m_eff_kg: 1.0e7, t_eds_s: 45 };

describe('dp_drift_off_screen', () => {
  const tool = toolNamed('dp_drift_off_screen');

  test('returns the W2006 constructed case by hand', () => {
    const r = server().call('dp_drift_off_screen', BASE).structuredContent.result;
    // a = 36,520 / 1.0e7 = 0.003652 m/s2; t = sqrt(2 x 113.2 / 0.003652) = 248.98 s.
    const t = Math.sqrt(2 * 113.2 / 0.003652);
    expect(r.status).toBe('drift_off');
    expect(r.f_net_n).toBe(36520);
    expect(r.time_to_limit_s).toBeCloseTo(t, 9);
    expect(r.time_to_limit_s).toBeCloseTo(248.98, 2);
    // margin 248.98 - 45 = 203.98 s; disconnect at 0.5 x 0.003652 x 203.98^2 = 75.98 m.
    expect(r.lead_time_margin_s).toBeCloseTo(t - 45, 9);
    expect(r.point_of_disconnect_m).toBeCloseTo(0.5 * 0.003652 * (t - 45) ** 2, 9);
    expect(r.point_of_disconnect_m).toBeCloseTo(75.98, 2);
  });

  test('station held: no time to limit, null in place of an infinite time', () => {
    // 50 % of 80 kN surviving thrust against 40 kN: net 0 N.
    const env = server().call('dp_drift_off_screen', {
      r_watch_m: 60, f_env_n: 40000, surviving_thrust_n: 80000, thrust_efficiency_frac: 0.5,
      m_eff_kg: 5.0e7, t_eds_s: 60,
    }).structuredContent;
    expect(env.result.status).toBe('station_held');
    expect(env.result.time_to_limit_s).toBeNull();
    expect(env.result.lead_time_margin_s).toBeNull();
    expect(env.result.point_of_disconnect_m).toBe(60);
    expect(env.warnings.join(' ')).toMatch(/station held/);
  });

  test('escalates when over the limit or the EDS does not fit', () => {
    const over = server().call('dp_drift_off_screen', {
      r_watch_m: 20, f_env_n: 1.0e5, m_eff_kg: 5.0e7, t_eds_s: 60, x0_m: 25, t_now_s: 10,
    }).structuredContent.result;
    expect([over.status, over.time_to_limit_s, over.point_of_disconnect_m, over.lead_time_margin_s])
      .toEqual(['escalate', 0, 25, -70]);
    // a = 2e-3 m/s2, 4 m left from 16 m at 0.1 m/s: t = (-0.1 + sqrt(0.026)) / 0.002 = 30.990 s < 60 s.
    const late = server().call('dp_drift_off_screen', {
      r_watch_m: 20, f_env_n: 1.0e5, m_eff_kg: 5.0e7, t_eds_s: 60, x0_m: 16, v0_mps: 0.1,
    }).structuredContent.result;
    expect(late.status).toBe('escalate');
    expect(late.time_to_limit_s).toBeCloseTo((-0.1 + Math.sqrt(0.026)) / 0.002, 9);
    expect(late.lead_time_margin_s).toBeCloseTo(late.time_to_limit_s - 60, 9);
    expect(late.point_of_disconnect_m).toBe(16);
  });

  test.each([
    ['a drift already under way', { v0_mps: 1 }, /v0_mps/],
    ['an offset at or beyond the watch circle', { x0_m: 60 }, /x0_m/],
  ])('refuses station held with %s, which the engine shortcut does not model', (_, extra, field) => {
    // Zero net force (50 % of 80 kN against 40 kN): at v0 = 1 m/s the vessel reaches 60 m in 60 s, so "station
    // held" would suppress an escalation. The engine returns station_held for these inputs; the tool refuses them.
    const args = { r_watch_m: 60, f_env_n: 40000, surviving_thrust_n: 80000, thrust_efficiency_frac: 0.5,
      m_eff_kg: 5.0e7, t_eds_s: 60, ...extra };
    const reply = server().call(tool.name, args);
    expect(reply.isError).toBe(true);
    expect(reply.content[0].text).toMatch(field);
    expect(() => tool.compute(args)).toThrow(field);
  });

  test('names its engine and the parts it leaves to the caller', () => {
    const env = server().call('dp_drift_off_screen', BASE).structuredContent;
    expect(tool.portedFrom).toEqual(['digitalmodel.drilling_riser.drift_off.drift_off_kinematics']);
    expect(env.warnings.join(' ')).toMatch(/lower bound/);
    expect(env.assumptions.join(' ')).toMatch(/watch-circle radius/);
  });

  test.each([
    ['a negative watch circle', 'r_watch_m', { ...BASE, r_watch_m: -1 }],
    ['a zero force', 'f_env_n', { ...BASE, f_env_n: 0 }],
    ['a zero mass', 'm_eff_kg', { ...BASE, m_eff_kg: 0 }],
    ['a zero EDS time', 't_eds_s', { ...BASE, t_eds_s: 0 }],
    ['an efficiency above 1', 'thrust_efficiency_frac', { ...BASE, thrust_efficiency_frac: 1.5 }],
    ['a negative thrust', 'surviving_thrust_n', { ...BASE, surviving_thrust_n: -1 }],
    ['a negative time now', 't_now_s', { ...BASE, t_now_s: -1 }],
    ['no mass: none defaults', 'm_eff_kg', (({ m_eff_kg, ...rest }) => rest)(BASE)],
  ])('direct calls and the server reject %s and name %s', (_, field, args) => {
    const reply = server().call(tool.name, args);
    expect(reply.isError).toBe(true);
    expect(reply.content[0].text).toContain(field);
    expect(() => tool.compute(args)).toThrow(field);
  });

  test('direct calls refuse nonnumeric values in every input', () => {
    for (const value of [true, null, NaN, Infinity, 'about 100', [1]]) {
      for (const field of Object.keys(BASE).concat(['x0_m', 'v0_mps'])) {
        expect(calculate({ name: tool.name, arguments: { ...BASE, [field]: value } }, {}).state).toBe('invalid_input');
        expect(() => tool.compute({ ...BASE, [field]: value })).toThrow(field);
      }
    }
  });
});
