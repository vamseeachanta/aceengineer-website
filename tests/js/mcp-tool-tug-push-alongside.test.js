/**
 * tug_push_alongside: tests specific to this tool. Shared checks run in mcp-server.test.js.
 * Comparators are worked by hand from the drag form F = 1/2 rho V^2 A C_y, M = 1/2 rho V^2 A L C_n and the
 * two-support statics F_fwd + F_aft = F, F_fwd x_fwd + F_aft x_aft = M, after tests/tug/test_push_alongside_7718.py
 * in digitalmodel. 1 tf = 9.80665 kN (exact).
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');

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
  const ok = args => run(args).structuredContent;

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

  test('tools/list keeps the entry under 1,850 characters and states the units', () => {
    const reply = server().post({ jsonrpc: '2.0', id: 1, method: 'tools/list' });
    const listed = reply.json.result.tools.find(t => t.name === 'tug_push_alongside');
    expect(JSON.stringify(listed).length + 1).toBeLessThan(1850);
    expect(listed.inputSchema.properties.bollard_tf.title).toContain('[tf]');
  });
});

// Follow-up to #575 (after-merge read). Hand values: qw = 0.5 x 1.222 x 3000 = 1833 N per (m/s)^2.
describe('tug_push_alongside after-merge read of #575', () => {
  const tool = TOOLS.find(t => t.name === 'tug_push_alongside');
  const { call } = server();
  const run = args => call('tug_push_alongside', args);
  const ok = args => run(args).structuredContent;
  const { answer } = require('../../scripts/mcp/report-answer');

  test('1. the limiting wind speed stops where the aft push reaches zero, not at the forward capacity', () => {
    // Tugs 15 m forward and 60 m aft, span 75 m. Aft wind share (1649.7 x 15 - 36660) / 75 = -158.86 N per
    // (m/s)^2, aft current share 153750 x 15 / 75 = 30750 N: zero push at V = sqrt(30750 / 158.86) = 13.912824 m/s.
    const fleet = { ...tool.example, wind_cn: 0.1, fwd_m: 15, wind_m_s: 10, n_fwd: 3, n_aft: 1 };
    const out = ok(fleet);
    expect(out.result.status_forward).toBe('pass');
    expect(out.result.status_aft).toBe('pass');
    expect(out.result.limiting_wind_speed_m_s).toBeCloseTo(Math.sqrt(30750 / 158.86), 9);
    expect(out.result.limiting_wind_speed_m_s).toBeCloseTo(13.912824, 6);
    expect(out.result.minimum_wind_speed_m_s).toBe(0);
    const atLimit = ok({ ...fleet, wind_m_s: out.result.limiting_wind_speed_m_s }).result;
    expect(Math.abs(atLimit.push_required_aft_tf)).toBeLessThan(1e-9);
    expect(ok({ ...fleet, wind_m_s: 14 }).result.status_aft).toBe('not established');
  });

  test('1. a current that needs a pull aft at low wind gives a minimum wind speed', () => {
    // 1 m/s current, Cn 0.5: fc = 615000 N, mc = 102.5e6 N m. Aft current share (615000 x 60 - 102.5e6) / 120
    // = -546666.67 N, wind share 1649.7 x 60 / 120 = 824.85 N per (m/s)^2, so V >= sqrt(546666.67 / 824.85)
    // = 25.744 m/s. Forward: (6 x 392266 - 1161666.67) / 824.85 = 1445.03, V <= 38.013 m/s.
    const fleet = { ...tool.example, wind_cn: 0, wind_m_s: 30, cur_m_s: 1, cur_cn: 0.5, n_fwd: 6, n_aft: 1 };
    const r = ok(fleet).result;
    const cap = 40 * TF_N;
    expect(r.minimum_wind_speed_m_s).toBeCloseTo(Math.sqrt((102.5e6 - 615000 * 60) / 120 / 824.85), 9);
    expect(r.minimum_wind_speed_m_s).toBeCloseTo(25.7441, 3);
    expect(r.limiting_wind_speed_m_s).toBeCloseTo(Math.sqrt((cap + (102.5e6 - 615000 * 60) / 120) / 824.85), 9);
    expect(r.limiting_wind_speed_m_s).toBeCloseTo(33.7389, 3);
    const none = ok({ ...fleet, n_fwd: 3 });
    expect(none.result.limiting_wind_speed_m_s).toBeNull();
    expect(none.result.minimum_wind_speed_m_s).toBeNull();
    expect(none.warnings.join(' ')).toMatch(/no feasible wind speed for push alone with this fleet/);
  });

  test('1. a current above the forward capacity leaves no feasible wind speed, not a limit of 0', () => {
    const out = ok({ ...tool.example, cur_m_s: 2, cur_cn: 0.05, n_fwd: 1, n_aft: 2 });
    expect(out.result.limiting_wind_speed_m_s).toBeNull();
    expect(out.warnings.join(' ')).toMatch(/no feasible wind speed/);
  });

  test('2. the loads are stated to act toward the tugs, and the tugs push against them', () => {
    const out = ok({ ...tool.example, wind_cn: 0, cur_m_s: 0, n_fwd: 1, n_aft: 1 });
    // 659.88 kN wind toward the tugs, no yaw: each position pushes 329.94 kN = 33.644517 tf away from the tugs.
    expect(out.result.push_required_forward_tf).toBeCloseTo(329940 / TF_N, 9);
    expect(out.result.push_required_aft_tf).toBeCloseTo(329940 / TF_N, 9);
    const text = [...out.assumptions, out.method.description].join(' ');
    expect(text).toMatch(/act toward the tugs/);
    expect(text).not.toMatch(/away from the pushing tugs/);
    expect(text).toMatch(/push acts away from the tugs/);
  });

  test('3. a resultant exactly at the forward tug gives zero aft push and a total of two tugs', () => {
    // 200 x 0.21 / 0.7 = 60 m, the forward tug position.
    const out = ok({ ...tool.example, wind_cy: 0.7, wind_cn: 0.21, cur_m_s: 0 });
    expect(out.result.push_required_aft_tf).toBe(0);
    expect(out.result.tugs_needed_aft).toBe(0);
    expect(out.result.tugs_needed_total).toBe(2);
    expect(out.warnings.join(' ')).not.toMatch(/pull/);
  });

  test('3. a genuine pull and a genuine push either side of that boundary keep their signs', () => {
    const above = ok({ ...tool.example, wind_cy: 0.7, wind_cn: 0.21 * (1 + 1e-9), cur_m_s: 0 }).result;
    const below = ok({ ...tool.example, wind_cy: 0.7, wind_cn: 0.21 * (1 - 1e-9), cur_m_s: 0 }).result;
    expect(above.push_required_aft_tf).toBeLessThan(0);
    expect(above.status_aft).toBe('not established');
    expect(below.push_required_aft_tf).toBeGreaterThan(0);
    expect(below.tugs_needed_aft).toBe(1);
  });

  test('4. the returned limiting wind speed passes with the fleet it was computed for', () => {
    const fleet = { ...tool.example, bollard_tf: 35, n_fwd: 1, n_aft: 1 };
    const v = ok(fleet).result.limiting_wind_speed_m_s;
    const r = ok({ ...fleet, wind_m_s: v }).result;
    expect(r.utilisation_forward).toBeCloseTo(1, 9);
    expect(r.status_forward).toBe('pass');
    expect(r.tugs_needed_forward).toBe(1);
  });

  test('4. utilisation within 1e-9 of 1 passes on one tug; 2e-9 beyond fails and needs two', () => {
    // Example forward push 467915 N = 47.714051 tf; bollard pull chosen so one tug's utilisation is 1 + d.
    const req = 467915 / TF_N;
    const at = d => ok({ ...tool.example, push_frac: 1, bollard_tf: req / (1 + d), n_fwd: 1, n_aft: 2 }).result;
    const sized = d => ok({ ...tool.example, push_frac: 1, bollard_tf: req / (1 + d) }).result;
    expect(at(5e-10).status_forward).toBe('pass');
    expect(at(5e-10).tugs_needed_forward).toBe(1);
    expect(sized(5e-10).tugs_needed_forward).toBe(1);
    expect(at(2e-9).status_forward).toBe('fail');
    expect(at(2e-9).tugs_needed_forward).toBe(2);
    expect(sized(2e-9).tugs_needed_forward).toBe(2);
  });

  test('4. a push fraction within 1e-9 of 1 counts as 1, as in the engine', () => {
    expect(ok({ ...tool.example, push_frac: 1 + 5e-10 }).result.push_capacity_per_tug_tf).toBe(50);
  });

  test('5. the report states a pull as a positive pull at the named position', () => {
    const args = { ...tool.example, wind_cn: 0.5, n_fwd: 3, n_aft: 1 };
    const r = ok(args).result;
    const text = answer({ tool: 'tug_push_alongside', inputs: args, result: r });
    expect(text).not.toMatch(/-\d/);
    expect(text).toMatch(/aft position needs a pull of 20\.82 tf/);
    expect(text).toMatch(/fleet size cannot be established/);
    expect(text).not.toMatch(/not established tugs/);
  });

  test('5. the report labels the aft distance apart from the signed x_aft of the equation', () => {
    const { labels } = require('../../scripts/mcp/report-tools/tug_push_alongside');
    expect(labels.aft_m[1]).not.toBe('x_aft');
    expect(ok(tool.example).method.description).toMatch(/x_aft = -aft_m/);
  });

  test('the domain: Cy below 0, a tug off the ship, booleans, null, NaN, text that is not a plain number and lists are refused', () => {
    const refused = [
      { wind_cy: -0.1 }, { cur_cy: -0.1 }, { fwd_m: 101 }, { aft_m: 101 }, { wind_cn: true }, { n_fwd: null },
      { wind_m_s: NaN }, { bollard_tf: 'about 50' }, { cur_cn: [0] }, { length_m: '2026-12-26' }, { n_aft: 0 },
      { fwd_m: -301 }, { aft_m: -301 }, { fwd_m: -1e6, aft_m: -1e6 }, { fwd_m: -150, aft_m: 160 }, { fwd_m: -Infinity },
    ];
    for (const change of refused) expect(run({ ...tool.example, ...change }).isError).toBe(true);
    expect(run({ ...tool.example, fwd_m: 100, aft_m: 100 }).isError).toBeFalsy();
  });

  test('round 2: the air-density source names the Python required_bollard_pull and marks the clause assumed', () => {
    const fs = require('fs');
    const path = require('path');
    const refs = ok(tool.example).method.references.join(' | ');
    expect(refs).toMatch(/digitalmodel required_bollard_pull/);
    expect(refs).toMatch(/B101 assumed, pending verification/);
    // The website bollard_pull_required uses 1.220 kg/m^3 (0.00122 t/m^3), so the page must not say it shares 1.222.
    const doc = fs.readFileSync(path.join(__dirname, '../../docs/mcp/tools/tug_push_alongside.md'), 'utf8');
    expect(doc).not.toMatch(/as in bollard_pull_required/);
    expect(doc).toMatch(/`bollard_pull_required` uses 1\.220 kg\/m\^3/);
    // Hand value at 20 m/s, 3000 m^2, coefficient 0.9: 0.5 x 1.222 x 400 x 2700 = 659 880 N (1.220 would give 658 800 N).
    expect(ok(tool.example).result.wind_force_kn).toBeCloseTo(659.88, 9);
  });

  test('round 3: a tug count above 1e6 or not finite is refused at once, not looped on', () => {
    // Each of these spun for ever before round 3 (ratio near or above 2^53, or infinite).
    const huge = [
      { bollard_tf: 1e-15 }, { bollard_tf: 1e-20 }, { push_frac: 1e-20 }, { wind_area_m2: 1e20 },
      { bollard_tf: 5e-324, push_frac: 0.5 }, { bollard_tf: 1e-15, n_fwd: 1, n_aft: 1 },
    ];
    for (const change of huge) {
      const start = Date.now();
      const out = run({ ...tool.example, ...change });
      expect(out.isError).toBe(true);
      expect(JSON.stringify(out.content)).toMatch(/more than 1,000,000 tugs/);
      expect(Date.now() - start).toBeLessThan(1000);
    }
    // A load beyond float64 is refused by name, not by the generic guard.
    const big = run({ ...tool.example, wind_area_m2: 1e308 });
    expect(big.isError).toBe(true);
    expect(big.content[0].text).toMatch(/numeric range of this screen/);
    // bollard_tf 1e-14: ratio 47.714051 / 0.8e-14 = 5.96e15 tugs, also above the bound.
    expect(run({ ...tool.example, bollard_tf: 1e-14 }).isError).toBe(true);
  });

  test('round 3: exactly 1e6 tugs at a position is valued; 2e-9 above it is refused', () => {
    const req = 467915 / TF_N; // forward push 47.714051 tf; aft 345715 N needs fewer tugs
    const at = d => run({ ...tool.example, push_frac: 1, bollard_tf: req / (1e6 * (1 + d)) });
    const r = at(0).structuredContent.result;
    expect(r.tugs_needed_forward).toBe(1e6);
    // Aft: 345715 / 467915 x 1e6 = 738,841.46 -> 738,842 tugs.
    expect(r.tugs_needed_aft).toBe(738842);
    expect(at(2e-9).isError).toBe(true);
  });
  test('round 4: a fleet whose utilisation passes within 1e-9 of 1 has the feasible wind range 0 to 0', () => {
    // Calm wind, push_frac 1, one tug each side: the forward current share b is 1 + d of one tug's capacity.
    // Status uses atMost(util, 1); before round 4 the range was strict, so 1 + 5e-10 gave pass / pass and no range.
    const calm = { ...tool.example, wind_m_s: 0, wind_cn: 0, push_frac: 1, n_fwd: 1, n_aft: 1 };
    const at = bollard => ok({ ...calm, bollard_tf: bollard }).result;
    const pass = at(7.839068383348288); // utilisation 1.0000000005
    expect(Math.abs(pass.utilisation_forward - 1 - 5e-10)).toBeLessThan(1e-12);
    expect([pass.status_forward, pass.status_aft]).toEqual(['pass', 'pass']);
    expect(pass.minimum_wind_speed_m_s).toBe(0);
    expect(pass.limiting_wind_speed_m_s).toBe(0);
    const exact = at(7.839068387267823); // utilisation 1
    expect([exact.minimum_wind_speed_m_s, exact.limiting_wind_speed_m_s]).toEqual([0, 0]);
    // 2e-9 above capacity fails, and no wind speed is feasible.
    const over = at(7.839068387267823 / (1 + 2e-9));
    expect(over.status_forward).toBe('fail');
    expect(over.minimum_wind_speed_m_s).toBeNull();
    expect(over.limiting_wind_speed_m_s).toBeNull();
  });
  test('round 4: bollard pull equal to the returned forward push gives a range wherever both positions pass', () => {
    const ship = {
      length_m: 223, wind_m_s: 0, wind_area_m2: 3000, wind_cy: 0.9, wind_cn: 0, cur_m_s: 1.3, cur_area_m2: 4955,
      cur_cy: 0.4, cur_cn: 0, fwd_m: 67, aft_m: 67, push_frac: 1, n_fwd: 1, n_aft: 1,
    };
    const r = ok({ ...ship, bollard_tf: 87.52528896208187 }).result;
    expect([r.status_forward, r.status_aft]).toEqual(['pass', 'pass']);
    expect([r.minimum_wind_speed_m_s, r.limiting_wind_speed_m_s]).toEqual([0, 0]);
    // Deterministic sweep of 4,000 ships (stations 0.15 to 0.44 L, on the hull); each uses its own returned forward
    // push as the bollard pull. compute is called directly: the server's per-client rate budget is far below 8,000.
    const compute = args => tool.compute(args).result;
    let bad = 0;
    let passed = 0;
    for (let i = 0; i < 4000; i += 1) {
      const length = 80 + (i * 37) % 400;
      const station = Math.round(length * (0.15 + ((i * 13) % 30) / 100));
      const args = {
        ...ship, length_m: length, fwd_m: station, aft_m: station, cur_m_s: 0.1 + ((i * 7) % 49) / 10,
        cur_area_m2: 100 + (i * 997) % 9900, cur_cy: 0.1 + ((i * 11) % 90) / 100,
      };
      expect(tool.crossCheck(args)).toBeNull();
      const need = compute({ ...args, bollard_tf: 50 }).push_required_forward_tf;
      const out = compute({ ...args, bollard_tf: need });
      if (out.status_forward !== 'pass' || out.status_aft !== 'pass') continue;
      passed += 1;
      if (out.limiting_wind_speed_m_s === null) bad += 1;
    }
    expect(passed).toBeGreaterThan(3000);
    expect(bad).toBe(0);
  });

  test('round 5: where the feasible range is one wind speed, crossed bounds still give that speed', () => {
    // The wind speed is the tool's own minimum for a large fleet and the bollard pull its own forward push there,
    // so the forward utilisation is 1. 25.743868 = sqrt((102.5e6 - 615000 x 60) / 120 / 824.85).
    const edge = {
      ...tool.example, wind_cn: 0, cur_m_s: 1, cur_cn: 0.5, push_frac: 1, n_fwd: 1, n_aft: 1,
      wind_m_s: 25.743868435756543, bollard_tf: 174.20151971706275,
    };
    const r = ok(edge).result;
    expect([r.status_forward, r.status_aft]).toEqual(['pass', 'pass']);
    expect(r.minimum_wind_speed_m_s).toBeCloseTo(25.743868435756543, 9);
    expect(r.limiting_wind_speed_m_s).toBe(r.minimum_wind_speed_m_s);
    // 2e-9 above capacity fails, and no wind speed is feasible.
    const over = ok({ ...edge, bollard_tf: edge.bollard_tf / (1 + 2e-9) }).result;
    expect(over.status_forward).toBe('fail');
    expect([over.minimum_wind_speed_m_s, over.limiting_wind_speed_m_s]).toEqual([null, null]);
    // Sweep of 3,000 fleets built the same way: every one that passes both positions has a range.
    const compute = args => tool.compute(args).result;
    let passed = 0;
    let bad = 0;
    for (let i = 0; i < 3000; i += 1) {
      const base = {
        ...edge, cur_m_s: 0.2 + ((i * 7) % 48) / 10, cur_cn: 0.05 + ((i * 11) % 90) / 100,
        cur_cy: 0.1 + ((i * 13) % 90) / 100, n_fwd: 1000, n_aft: 1000, bollard_tf: 50,
      };
      const v = compute(base).minimum_wind_speed_m_s;
      if (v === null || v === 0 || v > 80) continue;
      const need = compute({ ...base, wind_m_s: v }).push_required_forward_tf;
      const out = compute({ ...base, wind_m_s: v, n_fwd: 1, n_aft: 1, bollard_tf: need });
      if (out.status_forward !== 'pass' || out.status_aft !== 'pass') continue;
      passed += 1;
      if (out.minimum_wind_speed_m_s === null) bad += 1;
    }
    expect(passed).toBeGreaterThan(1000);
    expect(bad).toBe(0);
  });
  test('round 4: the page says digitalmodel refuses above the same 1,000,000-tug bound (#9024)', () => {
    const fs = require('fs');
    const path = require('path');
    const doc = fs.readFileSync(path.join(__dirname, '../../docs/mcp/tools/tug_push_alongside.md'), 'utf8');
    expect(doc).not.toMatch(/counts on above the bound/);
    expect(doc).toMatch(/digitalmodel refuses above the same bound of 1,000,000 tugs at one position \(digitalmodel #9024\)/);
  });
});
