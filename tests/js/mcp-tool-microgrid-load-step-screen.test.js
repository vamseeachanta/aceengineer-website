/**
 * microgrid_load_step_screen: tests specific to this tool. Shared checks run in mcp-server.test.js.
 *
 * Comparators are written by hand from the swing equation and a one-time-constant droop governor
 * (Kundur, Power System Stability and Control, 1994, sections 3.9 and 11.1), as in
 * tests/power/test_generation_screens_8065.py of digitalmodel, or come from a fourth-order Runge-Kutta
 * integration of the same two equations written here. No expected value is read from the tool.
 */
const { answer } = require('../../scripts/mcp/report-tools/microgrid_load_step_screen');
const { renderReport } = require('../../scripts/mcp-report');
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

  const invalidNumbers = [true, false, null, NaN, Infinity, '', '12 MW', 'bad', new Date(0), '2026-01-01', '12:30', 'P1D',
    { real: 1, imag: 2 }, { value: 1, mask: true }, [null, null]];

  test('direct calls and the server refuse invalid values in every required and optional input', () => {
    for (const field of Object.keys(tool.inputSchema.properties)) {
      for (const value of invalidNumbers) {
        const args = { ...CASE, [field]: value };
        expect(call(tool.name, args).isError).toBe(true);
        expect(() => tool.compute(args)).toThrow(field);
      }
    }
    for (const field of tool.inputSchema.required) {
      const { [field]: omitted, ...missing } = CASE;
      expect(() => tool.compute(missing)).toThrow(field);
    }
  });

  test('the report refuses invalid saved inputs and corrupt numeric results', () => {
    const r = ok(CASE);
    for (const value of invalidNumbers) {
      for (const field of Object.keys(tool.inputSchema.properties)) {
        expect(() => answer({ ...CASE, [field]: value }, r, String)).toThrow(field);
      }
      for (const [field, measurement] of Object.entries(r)) {
        if (typeof measurement !== 'number') continue;
        if (value === null && ['time_to_nadir_s', 'settling_time_s'].includes(field)) continue;
        expect(() => answer(CASE, { ...r, [field]: value }, String)).toThrow(field);
      }
    }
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

  test('the post-shed step must satisfy both reserve and nadir', () => {
    const args = { ...CASE, inertia_constant_h_s: 4, governor_time_constant_s: 0.1,
      step_load_mw: 12, spinning_reserve_mw: 10, nadir_limit_hz: 59.8 };
    const r = ok(args);
    // Critical damping, no overshoot. The allowed step is 100 * 0.2 / (60 * 0.05) MW.
    expect(r.load_shed_required_mw).toBeCloseTo(12 - 20 / 3, 10);
    expect(r.nadir_within_limit).toBeNull();
    const remaining = args.step_load_mw - r.load_shed_required_mw;
    expect(ok({ ...args, step_load_mw: remaining }).nadir_within_limit).toBe(true);
    expect(ok({ ...args, step_load_mw: remaining + 0.001 }).nadir_within_limit).toBe(false);
  });

  test('an underdamped step beyond reserve is scaled to the transient nadir', () => {
    const args = { ...CASE, step_load_mw: 30, nadir_limit_hz: 59.5 };
    const o = out(args);
    const { low } = integrate({ h: 5, r: 0.05, d: 0, tg: 0.5, p: 0.3, tEnd: 5 });
    expect(o.result.load_shed_required_mw).toBeCloseTo(30 * (1 - 0.5 / (-60 * low)), 6);
    expect(o.result.nadir_within_limit).toBeNull();
    expect(o.warnings.join(' ')).toMatch(/nadir limit not resolved/);
    expect(renderReport(JSON.stringify(o))).toContain('load shed required 17.16 MW');
    const remaining = ok({ ...args, step_load_mw: 20 });
    expect(remaining.frequency_nadir_hz).toBeCloseTo(59.220938, 6);
    expect(10 + remaining.load_shed_required_mw).toBeCloseTo(17.164045, 6);
  });

  test('without Tg a nadir limit leaves even a RoCoF-based shed as a lower bound', () => {
    const { governor_time_constant_s, ...base } = CASE;
    const inputs = { ...base, nadir_limit_hz: 59.5, rocof_limit_hz_per_s: 0.1 };
    const reply = out(inputs);
    const { result } = reply;
    expect(result.load_shed_required_mw).toBeNull();
    expect(result.load_shed_lower_bound_mw).toBeCloseTo(10 * (1 - 0.1 / 0.6), 12);
    expect(renderReport(JSON.stringify(reply))).toContain('The lower bound on load shed is 8.333 MW. The total is not established');
  });

  test('the warning preserves a 400 W spinning reserve shortfall', () => {
    const o = out({ ...CASE, system_mva: 0.1, step_load_mw: 0.0104, spinning_reserve_mw: 0.010 });
    expect(o.result.load_shed_required_mw).toBeCloseTo(0.0004, 12);
    expect(o.warnings.join(' ')).toMatch(/step 0\.0104 MW exceeds spinning reserve 0\.01 MW.*shed at least 0\.0004 MW/);
  });

  test('the reserve warning preserves a 400 W shortfall after load relief without a nadir limit', () => {
    const o = out({ ...CASE, system_mva: 0.1, step_load_mw: 0.011, spinning_reserve_mw: 0.01,
      governor_time_constant_s: 0.05, load_damping_pu: 1.2 });
    // Retain 0.01 * (1 + 1.2 * 0.05) = 0.0106 MW of the 0.011 MW step.
    expect(o.result.load_shed_required_mw).toBeCloseTo(0.0004, 12);
    expect(o.warnings.join(' ')).toContain('shed at least 0.0004 MW');
  });

  test('without Tg the steady frequency gives only a lower bound on shedding', () => {
    const { governor_time_constant_s, ...base } = CASE;
    const o = out({ ...base, inertia_constant_h_s: 4, step_load_mw: 12,
      spinning_reserve_mw: 15, nadir_limit_hz: 59.8 });
    expect(o.result.steady_state_frequency_hz).toBeCloseTo(59.64, 10);
    expect(o.result.load_shed_required_mw).toBeNull();
    expect(o.result.load_shed_lower_bound_mw).toBeCloseTo(12 - 20 / 3, 10);
    expect(o.result.nadir_within_limit).toBeNull();
    expect(o.warnings.join(' ')).toMatch(/lower bound.*governor_time_constant_s/);
    expect(renderReport(JSON.stringify(o))).toContain('The lower bound on load shed is 5.333 MW. The total is not established');
  });

  test('load relief keeps monotonic governor demand at or below 10 MW', () => {
    const o = out({ ...CASE, step_load_mw: 11, spinning_reserve_mw: 10.5, governor_time_constant_s: 0.05,
      load_damping_pu: 2, nadir_limit_hz: 59.65, rocof_limit_hz_per_s: 1 });
    expect(o.result.load_shed_required_mw).toBe(0);
    expect(o.result.frequency_nadir_hz).toBeCloseTo(59.7, 10);
    expect(o.result.rocof_hz_per_s).toBeCloseTo(-0.66, 10);
    expect(o.result.nadir_within_limit).toBe(true);
    expect(o.warnings.join(' ')).not.toMatch(/exceeds spinning reserve/);
    expect(renderReport(JSON.stringify(o))).toContain('the lowest frequency is the steady state 59.7 Hz');
  });

  test('governor overshoot can exceed reserve even when the gross step fits', () => {
    // zeta = 0.5 gives a fractional overshoot of exp(-pi / sqrt(3)).
    const args = { ...CASE, spinning_reserve_mw: 11, nadir_limit_hz: 59 };
    const o = out(args);
    const r = o.result;
    expect(renderReport(JSON.stringify(o))).toContain('the linear nadir is invalid above the reserve');
    expect(r.nadir_within_limit).toBeNull();
    expect(r.load_shed_required_mw).toBeCloseTo(10 - 11 / (1 + Math.exp(-Math.PI / Math.sqrt(3))), 10);
    expect(ok({ ...args, step_load_mw: 10 - r.load_shed_required_mw }).nadir_within_limit).toBe(true);
  });

  test.each([0.5, 0.99])('the report accepts passes withheld by the server at %s%% droop', droop_pct => {
    const reply = out({ ...CASE, droop_pct, nadir_limit_hz: 59, rocof_limit_hz_per_s: 1 });
    expect(reply.result).toMatchObject({ rocof_within_limit: null, nadir_within_limit: null });
    expect(answer(reply.inputs, reply.result, String)).not.toContain('inside the limit');
    expect(renderReport(JSON.stringify(reply))).toContain('Verdict withheld');
  });

  test('the report refuses to restore passes withheld for suspect droop units', () => {
    const { inputs, result } = out({ ...CASE, droop_pct: 0.5, nadir_limit_hz: 59, rocof_limit_hz_per_s: 1 });
    const restored = { ...result, rocof_within_limit: true, nadir_within_limit: true };
    expect(() => answer(inputs, restored, String)).toThrow(/recalculate/i);
  });

  test('the report keeps a failed RoCoF check when only the nadir pass is withheld', () => {
    const { inputs, result } = out({ ...CASE, droop_pct: 0.5, nadir_limit_hz: 59, rocof_limit_hz_per_s: 0.5 });
    expect(result).toMatchObject({ rocof_within_limit: false, nadir_within_limit: null });
    expect(answer(inputs, result, String)).toContain('beyond the limit');
  });

  test('without Tg the report distinguishes an explicit null from a missing field', () => {
    const { governor_time_constant_s, ...inputs } = CASE;
    const result = ok(inputs);
    for (const field of Object.keys(result)) {
      const { [field]: omitted, ...missing } = result;
      expect(() => answer(inputs, missing, String)).toThrow(field);
    }
  });

  test('the report rejects an extra measurement absent from the server result', () => {
    expect(() => answer(CASE, { ...ok(CASE), extra_mw: NaN }, String)).toThrow('extra_mw');
  });

  // Unmodified tools/call reply from 5ca5c28d. The old screen checked the
  // 10 MW step against 11 MW of reserve, missing the governor's first peak.
  const saved = require('./fixtures/microgrid-load-step-saved-before-739.json');

  test('the saved nadir pass and zero shed require recalculation before reporting', () => {
    expect(() => answer(saved.inputs, saved.result, String)).toThrow(/recalculate/i);
    const fresh = out(saved.inputs);
    expect(fresh.result.nadir_within_limit).toBeNull();
    expect(renderReport(JSON.stringify(fresh))).toContain('load shed required 0.542 MW');
  });

  test('the complete report refuses the obsolete reply even with a valid digest', () => {
    expect(() => renderReport(JSON.stringify(saved))).toThrow(/recalculate/i);
  });

  test('withholding the verdict alone cannot make an insufficient saved shed safe', () => {
    // Retaining 9.5 MW demands 9.5 * (1 + exp(-pi / sqrt(3))) > 11 MW.
    const partial = { ...saved.result, nadir_within_limit: null, load_shed_required_mw: 0.5 };
    expect(() => answer(saved.inputs, partial, String)).toThrow(/recalculate/i);
  });

  test('a saved nadir verdict remains invalid even when shedding covers the peak', () => {
    const partial = { ...saved.result, load_shed_required_mw: 1 };
    expect(() => answer(saved.inputs, partial, String)).toThrow(/recalculate/i);
  });

  // Unmodified result of the screen before #730 (5eabad77^). Load relief keeps
  // governor demand within reserve, but the saved 0.5 MW shed ignores the nadir.
  const BEFORE_730 = {
    inputs: {
      inertia_constant_h_s: 5, droop_pct: 5, system_mva: 100, step_load_mw: 11, spinning_reserve_mw: 10.5,
      governor_time_constant_s: 0.05, load_damping_pu: 2, nadir_limit_hz: 59.8,
    },
    result: {
      per_unit_step: 0.11, nominal_frequency_hz: 60, rocof_hz_per_s: -0.6599999999999999, rocof_within_limit: null,
      steady_state_deviation_hz: -0.3, steady_state_frequency_hz: 59.7, frequency_nadir_deviation_hz: -0.3,
      frequency_nadir_hz: 59.7, time_to_nadir_s: null, damping_ratio: 1.5226322901177063,
      natural_frequency_rad_s: 6.6332495807108, settling_time_s: 1.5825875412677224, settling_band_pct: 2,
      nadir_within_limit: null, load_shed_required_mw: 0.5,
    },
  };

  test('a saved shed that leaves frequency below the nadir limit is refused', () => {
    const { inputs, result } = BEFORE_730;
    expect(() => answer(inputs, result, String)).toThrow(/load_shed_required_mw.*recalculate/i);
    // Shedding 0.5 MW leaves 10.5 MW: 60 - 0.105 / 22 * 60 = 59.713636 Hz, below 59.8 Hz.
    expect(ok({ ...inputs, step_load_mw: 10.5 }).steady_state_frequency_hz).toBeCloseTo(59.713636, 6);
    // Permissible step 100 x 0.2 x (2 + 1 / 0.05) / 60 = 7.333333 MW, so shed 11 / 3 MW.
    const fresh = out(inputs);
    expect(fresh.result.load_shed_required_mw).toBeCloseTo(11 - 22 / 3, 9);
    expect(fresh.result.nadir_within_limit).toBe(false);
    expect(renderReport(JSON.stringify(fresh))).toContain('load shed required 3.667 MW');
  });

  test('the fresh reply is accepted and a stale verdict or measurement is refused', () => {
    const { result } = out(BEFORE_730.inputs);
    expect(() => answer(BEFORE_730.inputs, result, String)).not.toThrow();
    expect(() => answer(BEFORE_730.inputs, { ...result, nadir_within_limit: null }, String))
      .toThrow(/nadir_within_limit.*recalculate/i);
    expect(() => answer(BEFORE_730.inputs, { ...result, frequency_nadir_hz: 59.8 }, String))
      .toThrow(/frequency_nadir_hz.*recalculate/i);
    // Over-shedding is not the screen's answer either; the report repeats only the screen.
    expect(() => answer(BEFORE_730.inputs, { ...result, load_shed_required_mw: 4 }, String))
      .toThrow(/load_shed_required_mw.*recalculate/i);
    for (const value of [NaN, null, true, '3.666666666666562', Infinity]) {
      expect(() => answer(BEFORE_730.inputs, { ...result, load_shed_required_mw: value }, String))
        .toThrow(/load_shed_(required|lower_bound)_mw/);
    }
    const { load_shed_required_mw: _, ...missing } = result;
    expect(() => answer(BEFORE_730.inputs, missing, String)).toThrow(/load_shed_required_mw/);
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
