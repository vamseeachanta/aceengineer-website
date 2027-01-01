/**
 * wind_assist_thrust_and_heel: tests specific to this tool. Shared checks run in mcp-server.test.js.
 * Expected values are the closed forms of digitalmodel wind_propulsion.thrust_heel worked by hand, not the tool.
 */
const { server } = require('./mcp-tools/_helpers');

const ROTOR = {
  rig_type: 'rotor_sail', area_m2: 250, count: 2, heel_lever_m: 15,
  table: [
    { setting: 1, cl: 2, cd: 0.5 },
    { setting: 2, cl: 8, cd: 2 },
    { setting: 3, cl: 7, cd: 6 },
  ],
  table_source: 'hand-calculation test table', table_locator: 'this test file',
  ship_speed_mps: 0, wind_reference: 'apparent', wind_speed_mps: 10, wind_angle_deg: 90,
};
const call = args => server().call('wind_assist_thrust_and_heel', args);
const out = args => call(args).structuredContent;

describe('wind_assist_thrust_and_heel', () => {
  test('rotor in a beam apparent wind by hand: thrust = L, side force = D, q A = 30,625 N', () => {
    const qa = 0.5 * 1.225 * 10 ** 2 * 500;
    const r = out(ROTOR).result;
    expect(r.rows.map(x => x.thrust_n)).toEqual([2 * qa, 8 * qa, 7 * qa].map(v => expect.closeTo(v, 6)));
    expect(r.rows.map(x => x.side_force_n)).toEqual([0.5 * qa, 2 * qa, 6 * qa].map(v => expect.closeTo(v, 6)));
    expect(r.best_thrust.setting).toBe(2);
    expect(r.best_thrust.thrust_n).toBeCloseTo(245000, 6);
    expect(r.worst_heel.setting).toBe(3);
    expect(r.worst_heel.heel_moment_nm).toBeCloseTo(2756250, 6); // 183,750 N x 15 m
    expect(r.setting_name).toBe('spin_ratio');
    expect(r.same_setting).toBe(false);
    expect(r.total_area_m2).toBe(500);
  });

  test('wing at 60 deg by hand: X = L sin 60 - D cos 60, Y = L cos 60 + D sin 60', () => {
    const r = out({
      ...ROTOR, rig_type: 'wing_sail', area_m2: 100, count: 1, heel_lever_m: 10, wind_speed_mps: 20, wind_angle_deg: 60,
      table: [{ setting: 5, cl: 0.8, cd: 0.05 }, { setting: 10, cl: 1.2, cd: 0.1 }, { setting: 15, cl: 1.4, cd: 0.3 }],
    }).result;
    const last = r.rows[2]; // q A = 24,500 N: L = 34,300 N, D = 7,350 N
    expect(last.thrust_n).toBeCloseTo(26029.67, 2);
    expect(last.side_force_n).toBeCloseTo(23515.29, 2);
    expect(last.heel_moment_nm).toBeCloseTo(235152.9, 1);
    expect(r.same_setting).toBe(true);
    expect(r.setting_name).toBe('wing_angle_deg');
  });

  test('true wind at the rig forms the apparent wind: ship 5 m/s, wind 10 m/s abeam -> 11.180 m/s at 63.43 deg', () => {
    const r = out({ ...ROTOR, ship_speed_mps: 5, wind_reference: 'true_at_rig' }).result;
    expect(r.aws_mps).toBeCloseTo(Math.hypot(5, 10), 12);
    expect(r.awa_deg).toBeCloseTo(Math.atan2(10, 5) * 180 / Math.PI, 12);
  });

  test('true wind at 10 m is raised by the Circ.896 power law, and needs z_ref_m', () => {
    const r = out({ ...ROTOR, wind_reference: 'true_10m', z_ref_m: 40 }).result;
    expect(r.aws_mps).toBeCloseTo(10 * 4 ** (1 / 9), 12);
    expect(call({ ...ROTOR, wind_reference: 'true_10m' }).isError).toBe(true);
  });

  test('wind from port: negative side force, worst heel by magnitude', () => {
    const r = out({ ...ROTOR, wind_angle_deg: 270 }).result;
    expect(r.rows.every(x => x.side_force_n < 0)).toBe(true);
    expect(r.worst_heel.heel_moment_nm).toBeCloseTo(-2756250, 6);
    // A negative angle is from port as in the engine (Python modulo), not from starboard.
    expect(out({ ...ROTOR, wind_angle_deg: -90 }).result.worst_heel.heel_moment_nm).toBeCloseTo(-2756250, 6);
  });

  test('small-angle heel with displacement and GM: 2,756,250 / (10,000 t x 9.80665 x 1 m) -> 1.6106 deg', () => {
    const o = out({ ...ROTOR, displacement_t: 10000, gm_m: 1 });
    expect(o.result.worst_heel.heel_deg).toBeCloseTo(Math.asin(2756250 / (1e7 * 9.80665)) * 180 / Math.PI, 12);
    expect(o.warnings.join(' ')).toMatch(/stability booklet/);
    const beyond = out({ ...ROTOR, displacement_t: 100, gm_m: 0.1 });
    expect(beyond.result.worst_heel.heel_deg).toBeNull();
    expect(beyond.warnings.join(' ')).toMatch(/linear righting-moment range/);
  });

  test('rotor drive power from CP: 0.2 x 30,625 N x 10 m/s = 61,250 W at spin ratio 2', () => {
    const table = ROTOR.table.map((row, i) => ({ ...row, cp: [0.1, 0.2, 0.3][i] }));
    expect(out({ ...ROTOR, table }).result.rows[1].drive_power_w).toBeCloseTo(61250, 6);
  });

  test('no forward thrust in a head wind is stated', () => {
    const o = out({ ...ROTOR, wind_angle_deg: 0, table: [{ setting: 1, cl: 0, cd: 1 }, { setting: 2, cl: 0.1, cd: 1.2 }] });
    expect(o.result.best_thrust.thrust_n).toBeLessThanOrEqual(0);
    expect(o.warnings.join(' ')).toMatch(/No setting in the table gives forward thrust/);
  });

  test.each([
    ['settings not increasing', { table: [{ setting: 2, cl: 1, cd: 0.1 }, { setting: 1, cl: 1, cd: 0.1 }] }, /increasing/],
    ['a blank table source', { table_source: ' ' }, /table_source/],
    ['gm_m without displacement_t', { gm_m: 1 }, /displacement_t/],
    ['cp on a wing sail', { rig_type: 'wing_sail', table: [{ setting: 1, cl: 1, cd: 0.1, cp: 0.1 }, { setting: 2, cl: 1, cd: 0.1, cp: 0.1 }] }, /cp/],
    ['cp on some rows only', { table: [{ setting: 1, cl: 1, cd: 0.1, cp: 0.1 }, { setting: 2, cl: 1, cd: 0.1 }] }, /cp/],
  ])('refuses %s by name', (_, change, match) => {
    const res = call({ ...ROTOR, ...change });
    expect(res.isError).toBe(true);
    expect(res.content[0].text).toMatch(match);
  });
});
