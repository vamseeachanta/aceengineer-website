/**
 * blowdown_fire_screen: tests specific to this tool. Shared checks run in mcp-server.test.js.
 * Expected values are the closed forms of digitalmodel tests/technical_safety/test_blowdown_screen.py, not the tool.
 */
const { server } = require('./mcp-tools/_helpers');
const tool = require('../../mcp-server/tools/blowdown-fire-screen');

// rho c t = 7850 x 500 x 0.01 = 39,250 J/(m2 K); alpha q = 100,000 W/m2; adiabatic rate 2.5478 K/s.
const RHO_C_T = 7850 * 500 * 0.01;
const base = changes => ({ ...tool.example, ...changes });
const call = args => server().call('blowdown_fire_screen', args);

describe('blowdown_fire_screen', () => {
  test('manual start at 180 s: rupture at full pressure at 320 degC, 117.75 s', () => {
    const r = call(base({})).structuredContent.result;
    // Hoop stress 10 x (0.51 - 0.01) / 0.02 = 250 MPa; strength 400 (1 - (T - 20) / 800) = 250 at T = 320 degC.
    expect(r.status).toBe('rupture');
    expect(r.time_to_rupture_s).toBeCloseTo(300 * RHO_C_T / 1e5, 9);
    expect(r.at_stop.hoop_stress_mpa).toBeCloseTo(250, 9);
    expect(r.at_stop.wall_temperature_c).toBeCloseTo(320, 9);
    expect(r.biot_number).toBe(0);
    expect(r.lumped_model_valid).toBe(true);
  });

  test('blowdown from detection to 2 MPa in 60 s moves rupture to 720 degC, 274.75 s', () => {
    const r = call(base({ delay_s: 0 })).structuredContent.result;
    // 2 MPa gives 50 MPa hoop stress; strength 50 MPa at 720 degC; 700 K x 39,250 / 100,000 s.
    expect(r.status).toBe('rupture');
    expect(r.time_to_rupture_s).toBeCloseTo(700 * RHO_C_T / 1e5, 9);
    expect(r.at_stop.pressure_mpa).toBeCloseTo(2, 12);
  });

  test('a short fire gives no rupture, and a strength curve to 600 degC stops at the curve end', () => {
    const short = call(base({ delay_s: 0, fire_s: 200 })).structuredContent;
    expect(short.result.status).toBe('no_rupture');
    expect(short.result.time_to_rupture_s).toBeNull();
    expect(short.result.stop_time_s).toBe(200);
    const capped = call(base({ delay_s: 0, s_curve: [[20, 400], [600, 110]] })).structuredContent;
    expect(capped.result.status).toBe('strength_curve_exceeded');
    // 580 K at 2.5478 K/s = 227.6 s; the stop is the first 1 s step past it.
    expect(capped.result.stop_time_s).toBeCloseTo(228, 9);
    expect(capped.result.peak_wall_temperature_c).toBeLessThanOrEqual(600);
    expect(capped.warnings.join(' ')).toMatch(/not established/);
  });

  test('convection alone follows the exponential solution', () => {
    // T = Ts + (q / h)(1 - exp(-t / tau)), tau = rho c t / h; Bi = h t / k = 50 x 0.01 / 45.
    const h = 50;
    const r = call(base({
      h_w_m2_k: h, p_curve: [[0, 0.1]], p0_mpa: 0.1,
      s_curve: [[0, 400], [3000, 400]], delay_s: 0,
    })).structuredContent.result;
    expect(r.status).toBe('no_rupture');
    const expected = 20 + (1e5 / h) * (1 - Math.exp(-600 / (RHO_C_T / h)));
    expect(Math.abs(r.at_stop.wall_temperature_c - expected) / expected).toBeLessThan(1e-9);
    expect(r.biot_number).toBeCloseTo(h * 0.01 / 45, 15);
  });

  test('a depressuring curve that does not start at the initial pressure is refused by name', () => {
    const out = call(base({ p_curve: [[0, 9], [60, 2]] }));
    expect(out.isError).toBe(true);
    expect(out.content[0].text).toMatch(/p_curve must start at time 0/);
  });

  test('a flux whose absorbed value overflows is refused by name, not left to hang', () => {
    // 1e308 kW/m2 x 1000 is Infinity in binary64; the step-halving loop would never end (Codex review on #909).
    const out = call(base({ q_kw_m2: 1e308 }));
    expect(out.isError).toBe(true);
    expect(out.content[0].text).toMatch(/q_kw_m2/);
  });

  test('a run of about 180,000 samples returns its peak instead of a generic error', () => {
    // Codex review on #909: spreading the whole history into Math.max exceeded the argument limit.
    const out = call(base({
      h_w_m2_k: 1000, k_w_m_k: 200, p0_mpa: 0.1, p_curve: [[0, 0.1]], s_curve: [[0, 400], [3000, 400]],
      delay_s: 0, fire_s: 60000,
    }));
    expect(out.isError).toBe(false);
    const r = out.structuredContent.result;
    expect(r.status).toBe('no_rupture');
    // Steady state of alpha q = h (T - Ts): 20 + 100,000 / 1000 = 120 degC.
    expect(r.peak_wall_temperature_c).toBeCloseTo(120, 6);
  });
});
