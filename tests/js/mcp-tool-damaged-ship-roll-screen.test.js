/**
 * damaged_ship_roll_screen: tests specific to this tool. Shared checks run in mcp-server.test.js.
 * Expected values are the closed-form resonance of digitalmodel tests/naval_architecture/test_damaged_ship_roll.py
 * (JMSE 14 (2026) 1829 eqs. 8-10 and 19), worked by hand below, not values from the tool.
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');

const G = 9.81;
const C = 1e6 * G; // 1000 t x g x GM 1 m [N m/rad]
const OMEGA = Math.sqrt(G / 5);
const PERIOD = 2 * Math.PI / OMEGA;
// Water 9 (2017) 646 eq. 1: k = 1, tanh(h) = 4/5, so the sloshing frequency is 2 omega.
// EN400 pp. 4-29 to 4-30: mu rho L B^3 / 12 = 0.8 x 1000 x (1500 / pi^3) x pi^3 / 12 = 100,000 kg m.
const WATER = {
  length_m: 1500 / Math.PI ** 3, breadth_m: Math.PI, depth_m: Math.atanh(0.8),
  permeability: 0.8, density_kg_m3: 1000, slosh_damping_ratio: 0.25,
};
const CASE = {
  displacement_t: 1000, damping_ratio: 0.08 / Math.sqrt(0.98), effective_radius_m: Math.sqrt(4.9),
  wave_height_m: 0.1, wave_period_s: PERIOD, heading_deg: 90, speed_m_s: 0, floodwater: WATER,
  damaged_gm_m: 1, linear_limit_deg: 5,
};

describe('damaged_ship_roll_screen', () => {
  const tool = () => TOOLS.find(t => t.name === 'damaged_ship_roll_screen');

  test('returns the closed-form resonance by hand', () => {
    // H = 1 / (0.75 + 0.25 i) = 1.2 - 0.4 i. Z / C = 1 - 0.98 - 0.02 + i (0.16 + 0.04) = 0.2 i; M / C = 0.01,
    // so the roll amplitude is 0.01 / 0.2 = 0.05 rad.
    const env = server().call('damaged_ship_roll_screen', CASE).structuredContent;
    const r = env.result;
    expect(r.linear_valid).toBe(true);
    expect(r.roll_amplitude_deg).toBeCloseTo(0.05 * 180 / Math.PI, 9);
    expect(r.natural_period_s).toBeCloseTo(PERIOD * Math.sqrt(0.98), 9);
    expect(r.sloshing_period_s).toBeCloseTo(PERIOD / 2, 9);
    expect(r.wave_moment_nm / C).toBeCloseTo(0.01, 12);
    expect(r.floodwater_moment_nm / C).toBeCloseTo(0.05 * Math.hypot(0.02, 0.04), 12);
    expect(r.wave_share).toBeCloseTo(1 / (1 + Math.sqrt(0.05)), 9);
    expect(r.range_end_deg).toBeNull();
    expect(env.warnings.join(' ')).toMatch(/Range of stability not established/);
    expect(tool().portedFrom).toEqual(['digitalmodel.naval_architecture.damaged_ship_roll.damaged_ship_roll']);
  });

  test('a limit angle gives the margin; head seas give no wave moment', () => {
    const { call } = server();
    const r = call('damaged_ship_roll_screen', { ...CASE, limit_angle_deg: 10 }).structuredContent.result;
    expect(r.range_end_deg).toBe(10);
    expect(r.margin_deg).toBeCloseTo(10 - 0.05 * 180 / Math.PI, 9);
    const head = call('damaged_ship_roll_screen', { ...CASE, heading_deg: 180 }).structuredContent.result;
    expect(head.wave_moment_nm).toBe(0);
    expect(head.roll_amplitude_deg).toBe(0);
    expect(head.wave_share).toBeNull();
  });

  test('refuses a roll beyond the verified linear limit, since this tool takes no GZ curve', () => {
    const r = server().call('damaged_ship_roll_screen', { ...CASE, linear_limit_deg: 2 });
    expect(r.isError).toBe(true);
    expect(r.content[0].text).toMatch(/linear_limit_deg exceeded/);
  });
});
