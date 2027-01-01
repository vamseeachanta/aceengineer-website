/**
 * dp_drift_off_screen: tests specific to this tool. Shared checks run in mcp-server.test.js.
 * Expected values are hand checks of the constant-acceleration drift (digitalmodel #9655 tests), not the tool.
 */
const { server, toolNamed } = require('./mcp-tools/_helpers');
const { calculate } = require('../../mcp-server/server');
const { answer } = require('../../scripts/mcp/report-answer');
const { labels } = require('../../scripts/mcp/report-tools/dp_drift_off_screen');

// Constructed benchmark W2006: 113.2 m limit, 36,520 N on 1.0e7 kg, EDS 45 s, from rest.
const BASE = { r_watch_m: 113.2, f_env_n: 36520, m_eff_kg: 1.0e7, t_eds_s: 45 };
const SIGNED = { r_watch_m: 20, f_env_n: 100000, m_eff_kg: 50000000, t_eds_s: 60 };
const TIMED = { ...SIGNED, f_env_n: 200000 }; // x(t) = 0.002 t² reaches 20 m at 100 s.
const BALANCE = { surviving_thrust_n: 200000, thrust_efficiency_frac: 0.5 };
const DECIMAL_BALANCE = {
  r_watch_m: 90, f_env_n: 245000, surviving_thrust_n: 350000, thrust_efficiency_frac: 0.7,
  m_eff_kg: 6.5e7, t_eds_s: 40, x0_m: 10,
};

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

  test('holds station at rest when 70% of 350000 N balances 245000 N', () => {
    const env = server().call(tool.name, DECIMAL_BALANCE).structuredContent;
    expect(env.result).toEqual({
      status: 'station_held', f_net_n: 0, time_to_limit_s: null,
      lead_time_margin_s: null, point_of_disconnect_m: 90,
    });
    expect(answer(env)).toContain('holds station');
    expect(tool.crossCheck({ ...DECIMAL_BALANCE, x0_m: 90 })).toContain('x0_m');
  });

  test.each([0.1, 0.3, 0.5, 1, 2])('refuses decimal balance while coasting at %s m/s', v0_mps => {
    const args = { ...DECIMAL_BALANCE, v0_mps };
    expect(tool.crossCheck(args)).toContain('v0_mps');
    expect(() => tool.compute(args)).toThrow('v0_mps');
    expect(server().call(tool.name, args).isError).toBe(true);
  });

  test('resolves a small positive force beyond the balance tolerance', () => {
    // At 2 m/s, 80 m takes 40 s without acceleration. An extra 0.001 N shortens that time.
    const { result } = tool.compute({ ...DECIMAL_BALANCE, f_env_n: 245000.001, v0_mps: 2 });
    expect(result.time_to_limit_s).toBeCloseTo(39.999999993846, 10);
    expect(result.status).toBe('escalate');
    expect(result.point_of_disconnect_m).toBe(10);
  });

  test.each([60, 71])('escalates a rounded 71 s crossing with a %i s EDS and zero margin', t_eds_s => {
    // 0.003652 × 71² / 2 = 9.204866 m. For a 60 s EDS, x(11) = 0.220946 m.
    const args = { ...BASE, r_watch_m: 9.204866, t_eds_s, t_now_s: 71 - t_eds_s };
    const env = server().call(tool.name, args).structuredContent;
    expect(env.result.status).toBe('escalate');
    expect(env.result.time_to_limit_s).toBeCloseTo(71, 10);
    expect(env.result.lead_time_margin_s).toBeCloseTo(0, 10);
    expect(answer(env)).toContain('EDS margin is 0 s (status escalate)');
    if (t_eds_s === 71) {
      expect(env.result.point_of_disconnect_m).toBe(0);
      expect(answer(env)).toContain('EDS start offset is unavailable');
      expect(env.warnings.join(' ')).toContain('EDS start offset is unavailable');
    } else {
      expect(env.result.point_of_disconnect_m).toBeCloseTo(0.220946, 10);
      expect(tool.compute({ ...args, t_now_s: 10.999 }).result.status).toBe('drift_off');
    }
  });

  test('reports a rounded crossing at the current time as at the limit', () => {
    const args = { ...BASE, r_watch_m: 9.204866, t_eds_s: 60, t_now_s: 71 };
    const env = server().call(tool.name, args).structuredContent;
    expect(answer(env)).toContain('at the limit now');
  });

  test('escalates when over the limit or the EDS does not fit', () => {
    const over = server().call('dp_drift_off_screen', {
      r_watch_m: 20, f_env_n: 1.0e5, m_eff_kg: 5.0e7, t_eds_s: 60, x0_m: 25, t_now_s: 10,
    }).structuredContent.result;
    expect([over.status, over.time_to_limit_s, over.point_of_disconnect_m, over.lead_time_margin_s])
      .toEqual(['escalate', 0, 25, -70]);
    // a = 2e-3 m/s2, 4 m left from 16 m at 0.1 m/s: t = (-0.1 + sqrt(0.026)) / 0.002 = 30.622577 s < 60 s.
    const late = server().call('dp_drift_off_screen', {
      r_watch_m: 20, f_env_n: 1.0e5, m_eff_kg: 5.0e7, t_eds_s: 60, x0_m: 16, v0_mps: 0.1,
    }).structuredContent.result;
    expect(late.status).toBe('escalate');
    expect(late.time_to_limit_s).toBeCloseTo((-0.1 + Math.sqrt(0.026)) / 0.002, 9);
    expect(late.lead_time_margin_s).toBeCloseTo(late.time_to_limit_s - 60, 9);
    expect(late.point_of_disconnect_m).toBe(16);
  });

  test.each([
    // x = -19 - 0.1t + 0.001t² first hits -20 at (0.1 - sqrt(0.006)) / 0.002 = 11.270167 s.
    ['crossing before reversal', { x0_m: -19, v0_mps: -0.1 }, 'v0_mps'],
    ['touch at reversal', { x0_m: -17.5, v0_mps: -0.1 }, 'v0_mps'],
    ['negative boundary', { x0_m: -20 }, 'x0_m'],
    ['negative overrun', { x0_m: -25 }, 'x0_m'],
    ['coasting to the negative boundary in 10 s', { ...BALANCE, x0_m: -19, v0_mps: -0.1 }, 'v0_mps'],
    ['negative boundary with balanced thrust', { ...BALANCE, x0_m: -20 }, 'x0_m'],
    ['negative speed with excess thrust', { ...BALANCE, thrust_efficiency_frac: 1, v0_mps: -1 }, 'v0_mps'],
  ])('refuses an unsupported trajectory by name: %s', (_, extra, field) => {
    const args = { ...SIGNED, ...extra };
    const reply = server().call(tool.name, args);
    expect(reply.isError).toBe(true);
    expect(reply.content[0].text).toContain(field);
    expect(() => tool.compute(args)).toThrow(field);
  });

  test('allows a reversal inside the circle and explains why the time need not be conservative', () => {
    // The minimum is -17 - 0.1² / (2 × 0.002) = -19.5 m, so the positive root governs.
    const env = tool.compute({ ...SIGNED, x0_m: -17, v0_mps: -0.1 });
    expect(env.result.time_to_limit_s).toBeCloseTo((0.1 + Math.sqrt(0.158)) / 0.002, 9);
    const fromRest = tool.compute({ ...SIGNED, x0_m: -15 });
    expect(fromRest.result.time_to_limit_s).toBeCloseTo(Math.sqrt(35000), 9);
    for (const lines of [fromRest.warnings, fromRest.validity_range, tool.evidence.known_limits]) {
      expect(lines.join(' ')).toMatch(/lower bound only if/i);
      expect(lines.join(' ')).toMatch(/restoring force can (assist|accelerate)/i);
    }
  });

  test.each([[30, '70 s remain'], [100, 'at the limit now'], [110, '10 s ago']])(
    'reports time from loss and time relative to now at %i s', (t_now_s, relative) => {
      const env = server().call(tool.name, { ...TIMED, t_now_s }).structuredContent;
      expect(answer(env)).toContain('100 s after loss of position');
      expect(answer(env)).toContain(relative);
      expect(labels.time_to_limit_s[0]).toMatch(/from loss/i);
    },
  );

  test.each([40, 50, 110])('keeps the EDS start offset at and after the deadline (%i s elapsed)', t_now_s => {
    const env = server().call(tool.name, { ...TIMED, t_now_s }).structuredContent;
    // The deadline is 100 - 60 = 40 s. x(40) = 0.002 × 40² = 3.2 m, even when x(50) = 5 m.
    expect(env.result).toMatchObject({ status: 'escalate', lead_time_margin_s: 40 - t_now_s, point_of_disconnect_m: 3.2 });
    expect(answer(env)).toContain('EDS start offset');
    expect(answer(env)).toContain('3.2 m');
  });

  test('the report distinguishes engine fallback offsets from an EDS start offset', () => {
    for (const extra of [{ ...BALANCE }, { x0_m: 20 }, { x0_m: 16, v0_mps: 0.1 }]) {
      const env = server().call(tool.name, { ...SIGNED, ...extra }).structuredContent;
      expect(answer(env)).toMatch(/EDS start offset is unavailable/);
      expect(env.warnings.join(' ')).toMatch(/EDS start offset is unavailable/);
    }
    expect(labels.point_of_disconnect_m[0]).not.toMatch(/must start/);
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

  test('the screen and saved reports reject invalid scalars by name in every field', () => {
    const env = server().call(tool.name, BASE).structuredContent;
    for (const value of [true, false, null, NaN, Infinity, '', '1+2j', '2026-12-31', '01:30', 'about 100',
      new Date(0), [1], { mask: true }, { real: 1, imag: 2 }]) {
      for (const field of Object.keys(tool.inputSchema.properties)) {
        const inputs = { ...BASE, [field]: value };
        expect(calculate({ name: tool.name, arguments: inputs }, {}).state).toBe('invalid_input');
        expect(tool.crossCheck(inputs)).toContain(field);
        expect(() => tool.compute(inputs)).toThrow(field);
        expect(() => answer({ ...env, inputs })).toThrow(field);
      }
      for (const field of Object.keys(env.result)) {
        expect(() => answer({ ...env, result: { ...env.result, [field]: value } })).toThrow(field);
      }
    }
    for (const field of tool.inputSchema.required) {
      const { [field]: omitted, ...inputs } = BASE;
      expect(() => tool.compute(inputs)).toThrow(field);
      expect(() => answer({ ...env, inputs })).toThrow(field);
    }
  });
});
