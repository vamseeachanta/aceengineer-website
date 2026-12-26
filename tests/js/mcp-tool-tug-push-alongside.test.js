/**
 * tug_push_alongside: tests specific to this tool. Shared checks run in mcp-server.test.js.
 * Comparators are worked by hand from the drag form F = 1/2 rho V^2 A C_y, M = 1/2 rho V^2 A L C_n and the
 * two-support statics F_fwd + F_aft = F, F_fwd x_fwd + F_aft x_aft = M, after tests/tug/test_push_alongside_7718.py
 * in digitalmodel. 1 tf = 9.80665 kN (exact).
 */
const fs = require('fs');
const path = require('path');
const { server, TOOLS, ROOT } = require('./mcp-tools/_helpers');

const TF_N = 9806.65;
const WIND_F = 0.5 * 1.222 * 20 ** 2 * 3000 * 0.9; // 659 880 N
const WIND_M = 0.5 * 1.222 * 20 ** 2 * 3000 * 200 * 0.05; // 7 332 000 N m
const CURR_F = 0.5 * 1025 * 0.5 ** 2 * 2000 * 0.6; // 153 750 N
const F = WIND_F + CURR_F;
const F_FWD = (WIND_M - F * -60) / 120; // 467 915 N
const F_AFT = F - F_FWD;

describe('tug_push_alongside', () => {
  const tool = TOOLS.find(t => t.name === 'tug_push_alongside');
  const { call } = server();
  const run = args => call('tug_push_alongside', args);
  const ok = (args, name = 'tug_push_alongside') => call(name, args).structuredContent;

  test('the tool is listed', () => {
    expect(tool).toBeDefined();
  });

  test('lateral force, yaw moment and the wind and current parts agree with the hand values', () => {
    const { result: r } = ok(tool.example);
    expect(r.lateral_force_kn).toBeCloseTo(F / 1000, 9);
    expect(r.yaw_moment_kn_m).toBeCloseTo(WIND_M / 1000, 9);
    expect(r.wind_force_kn).toBeCloseTo(659.88, 9);
    expect(r.current_force_kn).toBeCloseTo(153.75, 9);
  });

  test('the forward and aft push and the tugs needed: 467.915 kN forward needs 2 tugs of 40 tf push', () => {
    const { result: r } = ok(tool.example);
    expect(F_FWD).toBeCloseTo(467915, 6);
    expect(r.push_required_forward_tf).toBeCloseTo(F_FWD / TF_N, 9);
    expect(r.push_required_aft_tf).toBeCloseTo(F_AFT / TF_N, 9);
    expect(r.push_capacity_per_tug_tf).toBeCloseTo(40, 12);
    expect(r.tugs_needed_forward).toBe(2);
    expect(r.tugs_needed_aft).toBe(1);
    expect(r.tugs_needed_total).toBe(3);
    expect(r.status_forward).toBe('sized');
  });

  test('the limiting wind speed for one tug at each position uses exactly the forward capacity', () => {
    const fleet = { ...tool.example, n_fwd: 1, n_aft: 1 };
    const v = ok(fleet).result.limiting_wind_speed_m_s;
    const cap = 40 * TF_N;
    const expected = Math.sqrt((cap - CURR_F * 0.5) / (0.5 * 1.222 * 3000 * (54 + 10) / 120));
    expect(v).toBeCloseTo(expected, 9);
    const atLimit = ok({ ...fleet, wind_m_s: v }).result;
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
    expect(run({ ...tool.example, fwd_m: -60 }).isError).toBe(true);
    expect(run({ ...tool.example, push_frac: 1.5 }).isError).toBe(true);
  });

  test('the coefficient and push-fraction sources are named as not established', () => {
    const text = ok(tool.example).validity_range.join(' ');
    expect(text).toMatch(/coefficients .*not established/);
    expect(text).toMatch(/push fraction .*not established/);
  });

  // Review point 1 after #588: the page compared the air density with the website tool bollard_pull_required,
  // which still uses 0.00122 t/m^3 (1.220 kg/m^3). Same wind, 3000 m^2 and coefficient 0.9 at 20 m/s:
  // 0.5 x 1.220 x 400 x 2700 = 658 800 N there, 0.5 x 1.222 x 400 x 2700 = 659 880 N here.
  test('the density statement names the engine, not the website bollard_pull_required, while their forces differ', () => {
    const page = fs.readFileSync(path.join(ROOT, 'docs', 'mcp', 'tools', 'tug_push_alongside.md'), 'utf8');
    const refs = tool.compute(tool.example).references.join(' ');
    const bollard = ok({
      wind_parts: [{ area_m2: 3000, shape_coefficient: 0.9, height_coefficient: 1 }], wind_speed_m_s: 20,
      current_speed_m_s: 0, bow_area_m2: 0, drag_coefficient: 0, beam_m: 10, hs_m: 0, reflection_coefficient: 0,
      tug_efficiency: 1,
    }, 'bollard_pull_required');
    const bollardKn = bollard.result.wind_force_tf * 9.80665;
    expect(bollardKn).toBeCloseTo(658.8, 9);
    expect(ok(tool.example).result.wind_force_kn).toBeCloseTo(659.88, 9);
    for (const text of [page, refs]) {
      expect(text).not.toMatch(/as in bollard_pull_required/);
      expect(text).toMatch(/digitalmodel required_bollard_pull/);
    }
    // The page states the website tool's value, so it must stay what that tool computes.
    expect(page).toMatch(/bollard_pull_required uses 1\.220 kg\/m\^3/);
    expect(bollardKn / (0.5 * 20 ** 2 * 3000 * 0.9) * 1000).toBeCloseTo(1.22, 12);
  });

  // Review point 2 after #588: the density is checked against IMO A.649(16) 3.2.3; the DNV clause is not.
  test('the DNV-OS-C301 B101 attribution is marked assumed and the checked IMO source is cited', () => {
    const page = fs.readFileSync(path.join(ROOT, 'docs', 'mcp', 'tools', 'tug_push_alongside.md'), 'utf8');
    const refs = tool.compute(tool.example).references.join(' ');
    for (const text of [page, refs]) {
      expect(text).toMatch(/IMO Resolution A\.649\(16\)[^.]*3\.2\.3/);
      expect(text).toMatch(/DNV-OS-C301 \(April 2011\) Ch\. 2 Sec\. 1 B101[^.]*assumed, not verified/);
    }
  });

  // Accepted domain: every field a finite JSON number within its schema range (n_fwd, n_aft whole numbers 1 or
  // more), fwd_m + aft_m above 0. The server's schema validator (mcp-server/validate.js) refuses everything else
  // before compute: booleans, null (JSON's form of NaN and of a masked or missing entry), Infinity, text (numbers
  // as text, dates, times, durations, complex numbers, malformed text), objects (complex as real/imag) and lists.
  const BAD = [true, false, null, NaN, Infinity, -Infinity, '20', '2026-12-26', '12:00:00', 'P1D', '1+2j', '1e3x', '',
    { real: 1, imag: 2 }, {}, [], [1]];
  test.each(Object.keys(tool.inputSchema.properties))('%s refuses booleans, null, NaN, text, objects and lists', field => {
    for (const bad of BAD) {
      const reply = run({ ...tool.example, n_fwd: 2, n_aft: 2, [field]: bad });
      expect([field, bad, reply.isError]).toEqual([field, bad, true]);
    }
  });

  test('a fully missing required field is refused, and the fleet counts must be whole numbers', () => {
    for (const field of tool.inputSchema.required) {
      const { [field]: _gone, ...rest } = tool.example;
      expect([field, run(rest).isError]).toEqual([field, true]);
    }
    expect(run({ ...tool.example, n_fwd: 1.5, n_aft: 1 }).isError).toBe(true);
    expect(run({ ...tool.example, n_fwd: 2, n_aft: 1 }).isError).toBeFalsy();
  });

  test('tools/list keeps the entry under 1,850 characters and states the units', () => {
    const reply = server().post({ jsonrpc: '2.0', id: 1, method: 'tools/list' });
    const listed = reply.json.result.tools.find(t => t.name === 'tug_push_alongside');
    expect(JSON.stringify(listed).length + 1).toBeLessThan(1850);
    expect(listed.inputSchema.properties.bollard_tf.title).toContain('[tf]');
  });
});
