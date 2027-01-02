/**
 * blowdown_fire_screen: tests specific to this tool. Shared checks run in mcp-server.test.js.
 * Expected values are the closed forms of digitalmodel tests/technical_safety/test_blowdown_screen.py, not the tool.
 */
const { server } = require('./mcp-tools/_helpers');
const { validate } = require('../../mcp-server/validate');
const tool = require('../../mcp-server/tools/blowdown-fire-screen');
const { renderReport } = require('../../scripts/mcp-report');

// rho c t = 7850 x 500 x 0.01 = 39,250 J/(m2 K); alpha q = 100,000 W/m2; adiabatic rate 2.5478 K/s.
const RHO_C_T = 7850 * 500 * 0.01;
const base = changes => ({ ...tool.example, ...changes });
const call = args => server().call('blowdown_fire_screen', args);

describe('blowdown_fire_screen', () => {
  test('the input comparison preserves the time-pressure and temperature-strength pairs', () => {
    const { assumptions } = call(tool.example).structuredContent;
    expect(assumptions[0]).toContain('p_curve read as (0 s, 10 MPa), (60 s, 2 MPa)');
    expect(assumptions[0]).toContain('s_curve read as (20 degC, 400 MPa), (820 degC, 0 MPa)');
  });

  test('long curves compare the ranges of the two columns separately', () => {
    const { assumptions } = call(base({
      p_curve: [[0, 10], [15, 8], [30, 6], [45, 4], [60, 2]],
    })).structuredContent;
    expect(assumptions[0]).toContain('p_curve read as 0 to 60 s (5 values) and 2 to 10 MPa (5 values)');
  });

  test.each([
    ['p_curve', 's'],
    ['s_curve', 'degC'],
  ])('%s corrections name the unit of each missing or malformed cell', (field, xUnit) => {
    const [first, [x]] = tool.example[field];
    const out = call(base({ [field]: [first, [null, null]] }));
    expect(out.isError).toBe(true);
    expect(out.content[0].text).toContain(`${field}.1.0: must not be null. Give a number in ${xUnit},`);
    expect(out.content[0].text).toContain(`${field}.1.1: must not be null. Give a number in MPa,`);
    for (const bad of [false, '2 MPa', '2026-01-01', '1+2i']) {
      const error = call(base({ [field]: [first, [x, bad]] }));
      expect(error.isError).toBe(true);
      expect(error.content[0].text).toContain('Enter a number in MPa.');
    }
  });

  test.each(['p_curve', 's_curve'])('%s asks for MPa when the entire second column is absent', field => {
    const out = call(base({ [field]: tool.example[field].map(([x]) => [x]) }));
    expect(out.isError).toBe(true);
    for (const i of [0, 1]) expect(out.content[0].text).toContain(`${field}.${i}.1: field required, not given. Add it as a number in MPa.`);
  });

  // Direct validation keeps NaN and sparse cells intact. JSON would turn both into null.
  test.each(['p_curve', 's_curve'])('%s names non-finite and sparse cells before calculation', field => {
    const [first, [x]] = tool.example[field];
    for (const bad of [NaN, Infinity, -Infinity]) {
      const message = validate(tool.inputSchema, base({ [field]: [first, [x, bad]] }));
      expect(message).toContain(`${field}.1.1: must be a finite number in MPa`);
    }
    const sparse = new Array(2);
    sparse[0] = x;
    expect(validate(tool.inputSchema, base({ [field]: [first, sparse] }))).toContain(`${field}.1.1: field required`);
  });

  test('write_report labels both columns in the input table and the comparison', () => {
    const step = call(tool.example).structuredContent;
    const { result, assumptions } = server().call('write_report', { results: [step] }).structuredContent;
    expect(result.html).toContain('<td>p_curve</td><td>[[0,10],[60,2]]</td><td>s, MPa</td>');
    expect(result.html).toContain('<td>s_curve</td><td>[[20,400],[820,0]]</td><td>degC, MPa</td>');
    expect(result.markdown).toContain('| p_curve | [[0,10],[60,2]] | s, MPa |');
    expect(result.markdown).toContain('| s_curve | [[20,400],[820,0]] | degC, MPa |');
    expect(assumptions[0]).toContain('results.inputs.p_curve read as (0 s, 10 MPa), (60 s, 2 MPa)');
    expect(assumptions[0]).toContain('results.inputs.s_curve read as (20 degC, 400 MPa), (820 degC, 0 MPa)');
  });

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
    // The stop is the instant the wall reaches 600 degC: 580 K x 39,250 / 100,000 = 227.65 s.
    expect(capped.result.stop_time_s).toBeCloseTo(580 * RHO_C_T / 1e5, 9);
    expect(capped.result.at_stop.wall_temperature_c).toBeCloseTo(600, 9);
    expect(capped.result.peak_wall_temperature_c).toBeLessThanOrEqual(600);
    expect(capped.warnings.join(' ')).toMatch(/not established/);
  });

  test('leaving the strength curve reports the boundary instant and the state there (second reader, round 2)', () => {
    // rho c t = 7850 x 500 x 0.0012 = 4710 J/(m2 K); 350 kW/m2 reaches 500 degC after 480 x 4710 / 350,000 s.
    const r = call(base({
      q_kw_m2: 350, wt_m: 0.0012, od_m: 0.0612, delay_s: 0,
      p_curve: [[0, 10], [10, 2]], s_curve: [[20, 400], [500, 160]],
    })).structuredContent.result;
    const tStop = 480 * 4710 / 350000; // 6.459429 s
    expect(r.status).toBe('strength_curve_exceeded');
    expect(r.stop_time_s).toBeCloseTo(tStop, 9);
    // Pressure 10 - 8 x tStop / 10 = 4.832457 MPa; hoop stress p x 0.06 / 0.0024.
    expect(r.at_stop.pressure_mpa).toBeCloseTo(10 - 0.8 * tStop, 9);
    expect(r.at_stop.hoop_stress_mpa).toBeCloseTo((10 - 0.8 * tStop) * 25, 9);
    expect(r.at_stop.wall_temperature_c).toBeCloseTo(500, 9);
  });

  test('a wall thicker than a twentieth of the outside diameter is refused (second reader, round 2)', () => {
    // od 0.06 m, wt 0.015 m: Lame bore stress 60 x (30^2 + 15^2) / (30^2 - 15^2) = 100 MPa, thin wall 90 MPa.
    const thick = call(base({
      od_m: 0.06, wt_m: 0.015, p0_mpa: 60, p_curve: [[0, 60], [60, 2]], delay_s: 600, fire_s: 360,
    }));
    expect(thick.isError).toBe(true);
    expect(thick.content[0].text).toMatch(/od_m \/ wt_m must be at least 20/);
    // The limit itself is accepted: od / wt = 0.2 / 0.01 = 20; just below it is refused.
    expect(call(base({ od_m: 0.2 })).isError).toBe(false);
    expect(call(base({ od_m: 0.1999 })).isError).toBe(true);
    // Round 4: 0.102 / 0.0051 is 20 exactly, but 20 x 0.0051 = 0.10200000000000001 in binary.
    expect(call(base({ od_m: 0.102, wt_m: 0.0051 })).isError).toBe(false);
    // Every od = 20 t for t from 0.5 to 50 mm in 0.1 mm steps is accepted (70 of 496 were refused).
    for (let tenths = 5; tenths <= 500; tenths += 1) {
      const wt = tenths / 10000;
      expect(call(base({ wt_m: wt, od_m: Number((20 * wt).toPrecision(12)) })).isError).toBe(false);
    }
  });

  test('a Biot number of exactly 0.1 is not a valid lumped model (second reader, round 4)', () => {
    // 100 x 0.043 / 43 = 0.1 and 450 x 0.009 / 40.5 = 0.1; both round to 0.09999999999999999.
    for (const changes of [
      { h_w_m2_k: 100, wt_m: 0.043, k_w_m_k: 43, od_m: 1 },
      { h_w_m2_k: 450, wt_m: 0.009, k_w_m_k: 40.5 },
    ]) {
      const r = call(base(changes)).structuredContent.result;
      expect(r.biot_number).toBeCloseTo(0.1, 12);
      expect(r.lumped_model_valid).toBe(false);
    }
    // Just below 0.1 by more than rounding is still valid: 99.99 x 0.043 / 43 = 0.09999.
    expect(call(base({ h_w_m2_k: 99.99, wt_m: 0.043, k_w_m_k: 43, od_m: 1 })).structuredContent.result.lumped_model_valid).toBe(true);
  });

  test.each([
    ['rupture', {}, false, 'the hoop stress reaches the strength after 117.75 s'],
    ['strength_curve_exceeded', { s_curve: [[25, 400], [820, 0]] }, false, 'unresolved: the wall temperature left the strength curve'],
    ['strength_curve_exceeded', { delay_s: 0, s_curve: [[20, 400], [300, 300]] }, false, 'unresolved'],
    ['no_rupture', { fire_s: 60 }, true, 'no rupture within 60 s'],
  ])('write_report states the outcome %s in the answer (second reader, round 4)', (status, changes, passed, reason) => {
    const step = call(base(changes)).structuredContent;
    expect(step.result.status).toBe(status);
    const { markdown } = server().call('write_report', { results: [step] }).structuredContent.result;
    const answer = markdown.slice(markdown.indexOf('## Answer'), markdown.indexOf('## Inputs'));
    expect(answer).toContain(`Step 1 (blowdown_fire_screen): status = ${status}`);
    expect(answer).toContain(reason);
    expect(answer.includes('Overall: at least one check failed or remains unresolved.')).toBe(!passed);
  });

  test('the draft report rounds the wall thickness and keeps the curve units in capitals (second reader, round 4)', () => {
    const html = renderReport(JSON.stringify(call(base({ wt_m: 0.0093 })).structuredContent));
    expect(html).toContain('Heat-up and rupture of a 9.3 mm wall in a 100 kW/m² fire');
    const exceeded = renderReport(JSON.stringify(call(base({ s_curve: [[25, 400], [820, 0]] })).structuredContent));
    expect(exceeded).toContain('strength against temperature (°C, MPa)');
    expect(exceeded).not.toContain('(°c, mpa)');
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
