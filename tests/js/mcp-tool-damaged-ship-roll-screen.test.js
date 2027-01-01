/**
 * damaged_ship_roll_screen: tests specific to this tool. Shared checks run in mcp-server.test.js.
 * Expected values are the closed-form resonance of digitalmodel tests/naval_architecture/test_damaged_ship_roll.py
 * (wave moment of JMSE 14 (2026) 1829 eq. 19 with unit effective slope), worked by hand below, not values from the tool. The GM-only rules are
 * those of the repaired engine (digitalmodel #9504): the roll over restoring 0.9 to 1.1 x GM, the energy bound
 * pi / sqrt(2) x M / (we B) on the roll span, and the harmonic allowance.
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');
const { answer } = require('../../scripts/mcp/report-answer');

const G = 9.81;
const C = 1e6 * G; // 1000 t x g x GM 1 m [N m/rad]
const OMEGA = Math.sqrt(G / 5);
const PERIOD = 2 * Math.PI / OMEGA;
const DEG = 180 / Math.PI;
// Water 9 (2017) 646 eq. 1: k = 1, tanh(h) = 4/5, so the sloshing frequency is 2 omega.
// EN400 pp. 4-29 to 4-30: mu rho L B^3 / 12 = 0.8 x 1000 x (1500 / pi^3) x pi^3 / 12 = 100,000 kg m.
const WATER = {
  length_m: 1500 / Math.PI ** 3, breadth_m: Math.PI, depth_m: Math.atanh(0.8),
  permeability: 0.8, density_kg_m3: 1000, slosh_damping_ratio: 0.25,
};
const CASE = {
  displacement_t: 1000, damping_ratio: 0.08 / Math.sqrt(0.98), effective_radius_m: Math.sqrt(4.9),
  wave_height_m: 0.1, wave_period_s: PERIOD, heading_deg: 90, speed_m_s: 0, floodwater: WATER,
  damaged_gm_m: 1, linear_limit_deg: 10,
};

// Harmonic share of the repaired engine with static = mass = 0.98 and drag = 0.2 (normalised by C), summed here.
function share() {
  let total = 0;
  for (let n = 2; n < 400; n += 1) total += 1 / ((0.98 - 0.98 * n * n) ** 2 + (0.2 * n) ** 2);
  const tail = Math.min(1 / (0.04 * 399), 1 / (3 * (0.98 - 0.98 / 160000) ** 2 * 399 ** 3));
  return 0.1 * Math.sqrt(1 / 0.98 ** 2 + 2 * (total + tail));
}

describe('damaged_ship_roll_screen', () => {
  const tool = () => TOOLS.find(t => t.name === 'damaged_ship_roll_screen');

  test('returns the closed-form resonance band and harmonic allowance by hand', () => {
    // H = 1 / (0.75 + 0.25 i) = 1.2 - 0.4 i. Z / C = 1 - 0.98 - 0.02 + i (0.16 + 0.04) = 0.2 i; M / C = 0.01,
    // so the linear roll is 0.01 / 0.2 = 0.05 rad. Restoring c = 1 is inside the 0.9-1.1 band, so the band
    // maximum is also 0.05 rad; at c = 0.9 or 1.1, |Z / C| = sqrt(0.1^2 + 0.2^2), so the minimum is 0.01 / sqrt(0.05).
    const env = server().call('damaged_ship_roll_screen', CASE).structuredContent;
    const r = env.result;
    expect(r.linear_valid).toBe(true);
    expect(r.linear_amplitude_deg).toBeCloseTo(0.05 * DEG, 9);
    expect(r.linear_band_deg[1]).toBeCloseTo(0.05 * DEG, 9);
    expect(r.linear_band_deg[0]).toBeCloseTo(0.01 / Math.sqrt(0.05) * DEG, 9);
    expect(r.harmonic_factor).toBeCloseTo(1 / (1 - share()), 12);
    expect(r.roll_amplitude_deg).toBeCloseTo(0.05 * DEG / (1 - share()), 9);
    expect(r.natural_period_s).toBeCloseTo(PERIOD * Math.sqrt(0.98), 9);
    expect(r.sloshing_period_s).toBeCloseTo(PERIOD / 2, 9);
    expect(r.wave_moment_nm / C).toBeCloseTo(0.01, 12);
    expect(r.floodwater_moment_nm / C).toBeCloseTo(0.05 * Math.hypot(0.02, 0.04), 12);
    expect(r.wave_share).toBeCloseTo(1 / (1 + Math.sqrt(0.05)), 9);
    expect(r.range_end_deg).toBeNull();
    expect(env.warnings.join(' ')).toMatch(/Range of stability not established/);
    expect(tool().portedFrom).toEqual(['digitalmodel.naval_architecture.damaged_ship_roll.damaged_ship_roll']);
  });

  test('refuses near resonance when the energy bound on the roll span reaches the linear limit', () => {
    // At resonance the span bound is pi / sqrt(2) x 0.05 rad = 6.364 deg, above a 5 deg linear limit,
    // although the linear roll is only 2.865 deg (the false linear pass of digitalmodel #9478, repaired in #9504).
    const r = server().call('damaged_ship_roll_screen', { ...CASE, linear_limit_deg: 5 });
    expect(r.isError).toBe(true);
    expect(r.content[0].text).toMatch(/near resonance: the energy bound 6\.364 deg on the roll span reaches linear_limit_deg 5\.000 deg/);
  });

  test('a limit angle gives the margin; head seas give no wave moment', () => {
    const { call } = server();
    const r = call('damaged_ship_roll_screen', { ...CASE, limit_angle_deg: 10 }).structuredContent.result;
    expect(r.range_end_deg).toBe(10);
    expect(r.margin_deg).toBeCloseTo(10 - 0.05 * DEG / (1 - share()), 9);
    const head = call('damaged_ship_roll_screen', { ...CASE, heading_deg: 180 }).structuredContent.result;
    expect(head.wave_moment_nm).toBe(0);
    expect(head.roll_amplitude_deg).toBe(0);
    expect(head.harmonic_factor).toBe(1);
    expect(head.wave_share).toBeNull();
  });

  test('refuses a band roll beyond the verified linear limit, since this tool takes no GZ curve', () => {
    const r = server().call('damaged_ship_roll_screen', { ...CASE, linear_limit_deg: 2 });
    expect(r.isError).toBe(true);
    expect(r.content[0].text).toMatch(/linear roll over restoring 0\.9 to 1\.1 x GM reaches 2\.865 deg/);
  });

  test('DTMB 5415 damaged model runs without a GZ table: period 8.880 % above Begovic et al. Table 3', () => {
    // digitalmodel test_damaged_dtmb_5415_period_discrepancy passes gz_curve=None. By hand:
    // Tn = 2 pi x 0.136 / sqrt(9.81 x 0.0272478527) = 0.854513 / 0.517012 = 1.652792 s; 1.652792 / 1.518 = 1.088796.
    const reply = server().call('damaged_ship_roll_screen', {
      displacement_t: 0.083, damping_ratio: 0.05, effective_radius_m: 0.136,
      wave_height_m: 0, wave_period_s: 2, heading_deg: 90, speed_m_s: 0, damaged_gm_m: 0.0272478527,
      linear_limit_deg: 1,
      floodwater: { length_m: 0.478, breadth_m: 0.382, depth_m: 0.145, permeability: 1, density_kg_m3: 1000,
        slosh_damping_ratio: 0.1 },
    });
    expect(reply.isError).toBeFalsy();
    const r = reply.structuredContent.result;
    expect(r.natural_period_s).toBeCloseTo(1.652791732, 8);
    expect(100 * (r.natural_period_s / 1.518 - 1)).toBeCloseTo(8.87956, 4);
    expect(r.floodwater_share).toBeNull();
    const comparator = tool().evidence.checked_against.comparator;
    expect(comparator).not.toMatch(/needs the GZ table/);
    expect(comparator).toMatch(/1\.652792 s against the measured 1\.518 s, 8\.880 %/);
  });

  test('the report states the bound as a bound and prints no share when both moments are zero', () => {
    const { call } = server();
    const example = call('damaged_ship_roll_screen', tool().example).structuredContent;
    const text = answer(example);
    // Example: bound 0.952649 x 1.260437 = 1.200755 deg; linear roll 0.791164 deg; share 0.8716 %.
    expect(text).toMatch(/roll amplitude bound is 1\.201 deg/);
    expect(text).toMatch(/calculated linear roll 0\.7912 deg/);
    expect(text).toMatch(/0\.8716 % of the roll moment/);
    const head = call('damaged_ship_roll_screen', { ...CASE, heading_deg: 180 }).structuredContent;
    expect(head.result.floodwater_share).toBeNull();
    expect(answer(head)).not.toMatch(/%/);
    expect(answer(head)).toMatch(/no floodwater share is stated/);
    // The limit chart plots roll_amplitude_deg, the bound, so each row must name it as a bound.
    const plot = require('../../scripts/mcp/report-tools/damaged_ship_roll_screen.js').plot({ q: () => '' });
    expect(plot.limit.rows.map(row => row.name)).toEqual(['Roll amplitude bound', 'Roll amplitude bound']);
  });

  test('cites JMSE 1829 eq. 19 for the wave moment only and states its assumptions', () => {
    // JMSE eqs. 9-10 as printed omit the square on the real impedance term: at Z/C = 0.1 + 0.2 i they give
    // 0.1 + 0.2^2 = 0.14 where the modulus squared is 0.1^2 + 0.2^2 = 0.05. So the response is not cited to them.
    const example = server().call('damaged_ship_roll_screen', tool().example).structuredContent;
    const entry = require('../../mcp-server/catalogue.json').tools.find(t => t.name === 'damaged_ship_roll_screen');
    const cited = [...example.method.references, example.method.description, ...entry.method_references].join(' | ');
    expect(cited).not.toMatch(/eqs?\.\s*8|eqs?\.\s*9|eqs?\.\s*10|8-10|8–10/);
    expect(cited).toMatch(/1829, eq\. 19/);
    const assumed = example.assumptions.join(' ');
    expect(assumed).toMatch(/effective wave slope r .*taken as 1 \(assumed/i);
    expect(assumed).toMatch(/sin\(heading\) \(assumed\)/);
  });
  test('the page states the free-surface mass moment apart from the floodwater torque', () => {
    // Barge: rho l b^3 / 12 = 1025 x 20 x 1000 / 12 = 1,708,333.33 kg m (a mass moment, not N m). The torque is
    // mu g x that x |H - 1| x Theta = 0.95 x 9.81 x 1,708,333.33 x 0.11842330 x 0.01380842 = 26,034.33 N m.
    const page = require('fs').readFileSync(require('path').join(__dirname, '../../docs/mcp/tools/damaged_ship_roll_screen.md'), 'utf8');
    expect(page).not.toMatch(/floodwater moment is rho l b\^3 \/ 12/);
    expect(page).toMatch(/mass moment is rho l b\^3 \/ 12, in kg m/);
    expect(page).toMatch(/\|mu g \(rho l b\^3 \/ 12\) \(H - 1\) Theta\|, in N m, with Theta in radians/);
    const r = server().call('damaged_ship_roll_screen', tool().example).structuredContent.result;
    const mass = 1025 * 20 * 10 ** 3 / 12;
    expect(mass).toBeCloseTo(1708333.33, 2);
    expect(r.floodwater_moment_nm).toBeCloseTo(0.95 * G * mass * 0.1184232968 * (r.linear_amplitude_deg / DEG), 0);
    expect(r.floodwater_moment_nm).toBeCloseTo(26034.33, 1);
  });
});
