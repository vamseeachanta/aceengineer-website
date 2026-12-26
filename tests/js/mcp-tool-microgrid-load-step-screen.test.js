/**
 * microgrid_load_step_screen: tests specific to this tool. Shared checks run in mcp-server.test.js.
 *
 * Comparators are written by hand from the swing equation and a one-time-constant droop governor
 * (Kundur, Power System Stability and Control, 1994, sections 3.9 and 11.1), as in
 * tests/power/test_generation_screens_8065.py of digitalmodel, or come from a fourth-order Runge-Kutta
 * integration of the same two equations written here. No expected value is read from the tool.
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');

// Synthetic island: H 5 s on 100 MVA, 5 % droop, 10 MW step, 20 MW spinning reserve, Tg 0.5 s, 60 Hz.
const CASE = {
  inertia_constant_h_s: 5, droop_pct: 5, system_mva: 100, step_load_mw: 10, spinning_reserve_mw: 20,
  governor_time_constant_s: 0.5,
};

// RK4 of 2H dx/dt = dPm - p - D x and Tg dPm/dt = -dPm - x / R; returns the lowest x and its time.
function integrate({ h, r, d, tg, p, tEnd = 40, dt = 1e-4 }) {
  const f = (x, m) => [(m - p - d * x) / (2 * h), (-m - x / r) / tg];
  let x = 0; let m = 0; let low = 0; let tLow = 0;
  for (let i = 1; i * dt <= tEnd; i += 1) {
    const k1 = f(x, m);
    const k2 = f(x + dt / 2 * k1[0], m + dt / 2 * k1[1]);
    const k3 = f(x + dt / 2 * k2[0], m + dt / 2 * k2[1]);
    const k4 = f(x + dt * k3[0], m + dt * k3[1]);
    x += dt / 6 * (k1[0] + 2 * k2[0] + 2 * k3[0] + k4[0]);
    m += dt / 6 * (k1[1] + 2 * k2[1] + 2 * k3[1] + k4[1]);
    if (x < low) { low = x; tLow = i * dt; }
  }
  return { low, tLow };
}

describe('microgrid_load_step_screen', () => {
  const tool = TOOLS.find(t => t.name === 'microgrid_load_step_screen');
  const { call } = server();
  const out = args => call('microgrid_load_step_screen', args).structuredContent;
  const ok = args => out(args).result;

  test('the tool is listed, ports the digitalmodel screen and its example is the 100 MVA island', () => {
    expect(tool).toBeDefined();
    expect(tool.example).toEqual(CASE);
    expect(tool.portedFrom).toEqual(['digitalmodel.power.generation_screens.microgrid_load_step_screen']);
  });

  test('initial RoCoF -p / (2H) f0 = -0.6 Hz/s and steady state -p / (D + 1/R) f0 = -0.3 Hz', () => {
    const r = ok(CASE);
    expect(r.per_unit_step).toBeCloseTo(0.1, 15);
    expect(r.rocof_hz_per_s).toBeCloseTo(-0.6, 12);
    expect(r.steady_state_deviation_hz).toBeCloseTo(-0.3, 12);
    expect(r.steady_state_frequency_hz).toBeCloseTo(59.7, 12);
    expect(r.nominal_frequency_hz).toBe(60);
  });

  test('damping ratio and natural frequency of 2H Tg s^2 + (2H + D Tg) s + (D + 1/R) by hand', () => {
    const r = ok(CASE);
    // a2 = 5, a1 = 10, a0 = 20: wn = 2 rad/s, zeta = 10 / (2 sqrt(100)) = 0.5.
    expect(r.natural_frequency_rad_s).toBeCloseTo(2, 12);
    expect(r.damping_ratio).toBeCloseTo(0.5, 12);
  });

  test.each([
    [5, 5, 0, 0.5],
    [3, 4, 1, 2],
    [6, 5, 2, 0.2],
    [5, 5, 0, 0.05],
  ])('nadir matches an RK4 integration of the swing equation (H %d s, droop %d %%, D %d, Tg %d s)', (h, droop, d, tg) => {
    const r = ok({ ...CASE, inertia_constant_h_s: h, droop_pct: droop, load_damping_pu: d, governor_time_constant_s: tg,
      nominal_frequency_hz: 50 });
    const { low, tLow } = integrate({ h, r: droop / 100, d, tg, p: 0.1 });
    expect(r.frequency_nadir_deviation_hz).toBeCloseTo(low * 50, 6);
    expect(r.frequency_nadir_hz).toBeCloseTo(50 + low * 50, 6);
    if (r.time_to_nadir_s !== null) expect(r.time_to_nadir_s).toBeCloseTo(tLow, 3);
  });

  test('without a governor time constant the nadir and settling time are not established', () => {
    const { governor_time_constant_s, ...args } = CASE;
    const o = out(args);
    expect(o.result.frequency_nadir_deviation_hz).toBeNull();
    expect(o.result.frequency_nadir_hz).toBeNull();
    expect(o.result.settling_time_s).toBeNull();
    expect(o.result.damping_ratio).toBeNull();
    expect(o.warnings.join(' ')).toMatch(/nadir and settling time not established/);
  });

  test('a 30 MW step against 20 MW of reserve needs 10 MW of load shed and leaves the nadir limit unresolved', () => {
    const o = out({ ...CASE, step_load_mw: 30, nadir_limit_hz: 59.5 });
    expect(o.result.load_shed_required_mw).toBeCloseTo(10, 12);
    expect(o.result.nadir_within_limit).toBeNull();
    expect(o.warnings.join(' ')).toMatch(/exceeds spinning reserve 20\.000 MW: shed at least 10\.000 MW/);
    expect(o.warnings.join(' ')).toMatch(/nadir limit not resolved/);
  });

  test('a nadir limit at half the linear nadir deviation sheds half the step (deviation linear in the step)', () => {
    const base = ok(CASE);
    const limit = 60 + base.frequency_nadir_deviation_hz / 2;
    const r = ok({ ...CASE, nadir_limit_hz: limit });
    expect(r.nadir_within_limit).toBe(false);
    expect(r.load_shed_required_mw).toBeCloseTo(5, 9);
  });

  test('a RoCoF limit of 0.1 Hz/s sheds 10 (1 - 0.1 / 0.6) MW, even when the reserve also falls short', () => {
    const r = ok({ ...CASE, step_load_mw: 10, spinning_reserve_mw: 5, rocof_limit_hz_per_s: 0.1 });
    expect(r.rocof_within_limit).toBe(false);
    expect(r.load_shed_required_mw).toBeCloseTo(10 * (1 - 0.1 / 0.6), 12);
  });

  test('settling time: the response stays inside the 2 % band after it (RK4 check)', () => {
    const r = ok(CASE);
    expect(r.settling_band_pct).toBe(2);
    const p = 0.1; const h = 5; const rr = 0.05; const tg = 0.5;
    const f = (x, m) => [(m - p) / (2 * h), (-m - x / rr) / tg];
    let x = 0; let m = 0; const dt = 1e-4; let lastOut = 0;
    const xss = -p * rr;
    for (let i = 1; i * dt <= 3 * r.settling_time_s; i += 1) {
      const k1 = f(x, m); const k2 = f(x + dt / 2 * k1[0], m + dt / 2 * k1[1]);
      const k3 = f(x + dt / 2 * k2[0], m + dt / 2 * k2[1]); const k4 = f(x + dt * k3[0], m + dt * k3[1]);
      x += dt / 6 * (k1[0] + 2 * k2[0] + 2 * k3[0] + k4[0]);
      m += dt / 6 * (k1[1] + 2 * k2[1] + 2 * k3[1] + k4[1]);
      if (Math.abs(x - xss) > 0.02 * Math.abs(xss)) lastOut = i * dt;
    }
    expect(lastOut).toBeLessThanOrEqual(r.settling_time_s + 1e-3);
    expect(lastOut).toBeGreaterThan(0.5 * r.settling_time_s);
  });

  test('no limit given: the caller is told limits are not held here', () => {
    expect(out(CASE).warnings.join(' ')).toMatch(/no frequency or RoCoF limit given/);
  });
});

// Follow-up to #643 (after-merge read). Report: an unresolved nadir verdict is never drawn as a ratio, and beyond the
// spinning reserve the nadir is an estimate and the shed a minimum. Warning: the reserve shortfall stays readable.
describe('microgrid_load_step_screen after the #643 read', () => {
  const { createHandler } = require('../../mcp-server/server');
  const { renderReport } = require('../../scripts/mcp-report');
  const { validate } = require('../../mcp-server/validate');
  const tool = TOOLS.find(t => t.name === 'microgrid_load_step_screen');
  const COMMIT = '0123456789abcdef0123456789abcdef01234567';
  const handle = createHandler({ env: { VERCEL_GIT_COMMIT_SHA: COMMIT } });
  const reply = args => JSON.parse(handle({ method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: tool.name, arguments: args } }) }).body).result;
  const report = args => renderReport(JSON.stringify(reply(args).structuredContent), { local: { commit: COMMIT, sourceDigest: null } });
  const lead = html => html.match(/<span class="lead">(.+?)<\/span>/)[1];
  const reserveWarning = args => reply(args).structuredContent.warnings.find(w => w.startsWith('step '));

  // Reviewer case: 10 MW step, 5 MW reserve, nadir limit 59 Hz, RoCoF limit 0.1 Hz/s. The linear nadir deviation is
  // 0.3895 Hz against 60 - 59 = 1 Hz allowed (ratio 0.3895), but the verdict is null because the reserve falls short.
  const SHORT = { ...CASE, spinning_reserve_mw: 5, nadir_limit_hz: 59, rocof_limit_hz_per_s: 0.1 };

  test('an unresolved nadir verdict draws no nadir ratio and no "within limit" in the report', () => {
    expect(reply(SHORT).structuredContent.result.nadir_within_limit).toBeNull();
    const html = report(SHORT);
    expect(html).not.toMatch(/Ratio 0\.3895/);
    // |RoCoF| 0.6 Hz/s against 0.1 Hz/s: ratio 6, still drawn.
    expect(html).toMatch(/Ratio 6, exceeds limit/);
    expect(lead(html)).not.toMatch(/nadir deviation to the allowed/);
  });

  test('beyond the reserve the nadir is a linear estimate and the shed a minimum, not the requirement', () => {
    const text = lead(report(SHORT));
    expect(text).toMatch(/linear model is not valid and its nadir estimate is 59\.61 Hz at 1\.209 s/);
    // RoCoF shed 10 (1 - 0.1 / 0.6) = 8.333 MW governs over the 5 MW reserve shortfall; both are minima here.
    expect(text).toMatch(/load shed of at least 8\.333 MW; the shed needed to meet the nadir limit is not resolved/);
    expect(text).not.toMatch(/load shed required/);
    // 30 MW step, 20 MW reserve, 59.5 Hz: 10 MW is the reserve minimum; the linear model would need 17.16 MW.
    const big = lead(report({ ...CASE, step_load_mw: 30, nadir_limit_hz: 59.5 }));
    expect(big).toMatch(/nadir estimate is 58\.83 Hz/);
    expect(big).toMatch(/load shed of at least 10 MW; the shed needed to meet the nadir limit is not resolved/);
  });

  test('within the reserve a resolved nadir limit is still drawn and stated', () => {
    // Example nadir deviation 0.38953 Hz (59.610469 Hz) against 1 Hz: ratio 0.3895; |RoCoF| 0.6 against 1 Hz/s: 0.6.
    const html = report({ ...CASE, nadir_limit_hz: 59, rocof_limit_hz_per_s: 1 });
    expect(html).toMatch(/Ratio 0\.3895, within limit/);
    expect(html).toMatch(/Ratio 0\.6, within limit/);
    expect(lead(html)).toMatch(/the nadir is 59\.61 Hz at 1\.209 s; .*the nadir deviation to the allowed 1 Hz is ratio 0\.3895 \(inside the limit\); load shed required 0 MW\./);
  });

  test.each([
    // step, reserve, expected text (step - reserve by hand)
    [1.0004, 1, 'step 1.000400 MW exceeds spinning reserve 1.000000 MW: shed at least 0.000400 MW'],
    [1.0005, 1, 'step 1.000500 MW exceeds spinning reserve 1.000000 MW: shed at least 0.000500 MW'],
    [1.0014, 1, 'step 1.00140 MW exceeds spinning reserve 1.00000 MW: shed at least 0.00140 MW'],
    [1.09, 1, 'step 1.0900 MW exceeds spinning reserve 1.0000 MW: shed at least 0.0900 MW'],
    [1.1, 1, 'step 1.100 MW exceeds spinning reserve 1.000 MW: shed at least 0.100 MW'],
    [30, 20, 'step 30.000 MW exceeds spinning reserve 20.000 MW: shed at least 10.000 MW'],
    [1e-200, 0, 'step 1e-200 MW exceeds spinning reserve 0 MW: shed at least 1e-200 MW'],
  ])('reserve warning for step %p MW and reserve %p MW shows a positive shortfall', (step, reserve, text) => {
    expect(reserveWarning({ ...CASE, step_load_mw: step, spinning_reserve_mw: reserve })).toBe(
      `${text}; the linear nadir is not valid beyond the reserve`);
  });

  test('a step equal to the reserve gives no reserve warning and no shed', () => {
    expect(reserveWarning({ ...CASE, step_load_mw: 1, spinning_reserve_mw: 1 })).toBeUndefined();
    expect(reply({ ...CASE, step_load_mw: 1, spinning_reserve_mw: 1 }).structuredContent.result.load_shed_required_mw).toBe(0);
  });

  // Accepted domain: a JSON object with the five required finite numbers inside the schema bounds, optional finite
  // numbers likewise, nominal frequency 50 or 60. JSON has no NumPy, timedelta, datetime or complex values; their
  // usual JSON forms (text, objects, arrays) and booleans, null and malformed text are refused by validate().
  const fields = Object.keys(tool.inputSchema.properties);
  const BAD = [true, false, null, '', '1.0004', '1,0004', '2026-12-26', '00:00:01', '1+2j', 'NaN', {}, [], [1],
    { $date: 0 }, NaN, Infinity, -Infinity];
  test.each(fields)('%s refuses booleans, null, text, objects, arrays and non-finite numbers', field => {
    for (const bad of BAD) {
      expect(validate(tool.inputSchema, { ...SHORT, governor_time_constant_s: 0.5, load_damping_pu: 0,
        nominal_frequency_hz: 60, [field]: bad })).toMatch(/^Input refused/);
    }
    if (tool.inputSchema.required.includes(field)) {
      const { [field]: _, ...rest } = SHORT;
      expect(reply(rest).isError).toBe(true);
    }
  });
});
