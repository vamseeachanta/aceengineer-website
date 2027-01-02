/**
 * slack_tank_free_surface: tests specific to this tool. Shared checks run in mcp-server.test.js.
 * Expected values are the hand checks of digitalmodel #9269 and hand arithmetic, not the tool.
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');

const TANK = { name: 'tank 1', length_m: 20, breadth_m: 16, liquid_density_t_m3: 0.85, fill_state: 'slack' };
const SHIP = { displaced_volume_m3: 20000, water_density_t_m3: 1.025, solid_gm_m: 1.0 };

describe('slack_tank_free_surface', () => {
  const tool = () => TOOLS.find(t => t.name === 'slack_tank_free_surface');

  test('returns the two hand checks of digitalmodel #9269', () => {
    const { call } = server();
    // I = 20 x 16^3 / 12 = 6,826.7 m4; loss = 0.85 x 6,826.7 / (20,000 x 1.025) = 0.283 m; GM 0.717 m.
    const { result: one, assumptions } = call('slack_tank_free_surface', { tanks: [TANK], ...SHIP }).structuredContent;
    expect(one.tanks[0].compartments).toBe(1);
    expect(assumptions.join(' ')).toMatch(/defaults to one compartment/i);
    expect(assumptions.join(' ')).not.toMatch(/nothing is defaulted/i);
    expect(one.total_gm_loss_m).toBeCloseTo(0.85 * 20 * 16 ** 3 / 12 / 20500, 9);
    expect(one.effective_gm_m).toBeCloseTo(0.717, 3);
    // Centreline bulkhead, both halves slack: 0.283 / 4 = 0.071 m; GM 0.929 m.
    const two = call('slack_tank_free_surface', { tanks: [{ ...TANK, compartments: 2 }], ...SHIP })
      .structuredContent.result;
    expect(two.total_gm_loss_m).toBeCloseTo(one.total_gm_loss_m / 4, 12);
    expect(two.effective_gm_m).toBeCloseTo(0.929, 3);
    // The bulkhead option of the undivided tank gives the same two halves.
    expect(one.tanks[0].options.one_more_lengthwise_bulkhead.gm_loss_m).toBeCloseTo(two.total_gm_loss_m, 12);
  });

  test('n compartments divide the loss by n squared; full and empty tanks lose nothing', () => {
    // DB 1: 1.025 x 15 x 18^3 / 12 / 9 / 15,000 = 0.05535 m; SL 4: 1.2 x 10 x 12^3 / 12 / 15,000 = 0.1152 m.
    const r = server().call('slack_tank_free_surface', {
      tanks: [
        { name: 'DB 1', length_m: 15, breadth_m: 18, liquid_density_t_m3: 1.025, fill_state: 'slack', compartments: 3 },
        { name: 'FO 2', length_m: 12, breadth_m: 10, liquid_density_t_m3: 0.95, fill_state: 'pressed_full' },
        { name: 'FW 3', length_m: 8, breadth_m: 6, liquid_density_t_m3: 1.0, fill_state: 'empty' },
        { name: 'SL 4', length_m: 10, breadth_m: 12, liquid_density_t_m3: 1.2, fill_state: 'slack' },
      ],
      displacement_t: 15000, km_m: 9.5, kg_m: 8.6,
    }).structuredContent.result;
    expect(r.tanks.map(t => t.gm_loss_m)).toEqual([
      expect.closeTo(0.05535, 12), 0, 0, expect.closeTo(0.1152, 12)]);
    expect(r.solid_gm_m).toBeCloseTo(0.9, 12);
    expect(r.effective_gm_m).toBeCloseTo(0.9 - 0.17055, 12);
    expect(r.ranking).toEqual(['SL 4', 'DB 1', 'FO 2', 'FW 3']);
  });

  test('emptying removes the correction at fixed loading, but actual GM can fall', () => {
    const env = server().call('slack_tank_free_surface', {
      tanks: [{ length_m: 12, breadth_m: 4, liquid_density_t_m3: 1, fill_state: 'slack' }],
      displacement_t: 4800, solid_gm_m: 1,
    }).structuredContent;
    expect(env.result.tanks[0].options.emptied.gm_regained_m).toBeCloseTo(64 / 4800, 12);
    // 80 x 15 m box in fresh water. Removing 48 t at KG 0.5 m reduces draft from 4 to 3.96 m.
    const km = 3.96 / 2 + 15 ** 2 / (12 * 3.96);
    const kg = (4800 * 5.6875 - 48 * 0.5) / (4800 - 48);
    expect(km - kg - env.result.effective_gm_m).toBeCloseTo(-0.011717, 6);
    expect(env.method.description).toMatch(/gm_regained_m.*correction.*solid GM and displacement fixed/);
    expect(env.method.description).toMatch(/recalculate.*loading/i);
  });

  test('zero effective GM prompts a stability check without predicting loll or capsize', () => {
    const env = server().call('slack_tank_free_surface', {
      tanks: [{ length_m: 12, breadth_m: 10, liquid_density_t_m3: 1, fill_state: 'slack' }],
      displacement_t: 4000, solid_gm_m: 0.25,
    }).structuredContent;
    expect(env.result).toMatchObject({ effective_gm_m: 0, gm_effective_positive: false });
    expect(env.warnings.join(' ')).toMatch(/Effective GM is zero or negative \(0\.000 m\)/);
    expect(env.warnings.join(' ')).not.toMatch(/loll|capsize|not stable upright/i);
  });

  test('says plainly when effective GM is zero or negative, and states its limits', () => {
    // 1.025 x 30 x 20^3 / 12 / 6,000 = 3.417 m lost against 0.5 m solid GM.
    const env = server().call('slack_tank_free_surface', {
      tanks: [{ length_m: 30, breadth_m: 20, liquid_density_t_m3: 1.025, fill_state: 'slack' }],
      displacement_t: 6000, solid_gm_m: 0.5,
    }).structuredContent;
    expect(env.result.gm_effective_positive).toBe(false);
    expect(env.result.ranking).toEqual(['tank 1']);
    expect(env.warnings.join(' ')).toMatch(/Effective GM is zero or negative \(-2\.917 m\)/);
    expect(env.validity_range.join(' ')).toMatch(/touches the tank top or uncovers the bottom/);
    // 2008 IS Code free-surface paragraph is Part B, 3.1 (opened in the IMO copy of MSC.267(85), annex p. 38);
    // Part B, 3.3 is the standard loading conditions, so the earlier locator was wrong.
    const limits = env.validity_range.join(' ');
    expect(limits).toMatch(/MSC\.267\(85\)\) Part B, 3\.1 /);
    expect(limits).toMatch(/3\.1\.2/);
    expect(limits).not.toMatch(/Part B, 3\.3|paragraph assumed/);
    expect(tool().evidence.known_limits.join(' ')).not.toMatch(/Part B, 3\.3|paragraph assumed/);
    expect(tool().portedFrom).toEqual(
      ['digitalmodel.naval_architecture.free_surface_screen.slack_tank_free_surface_screen']);
  });

  test('refuses a call that gives both or neither of the alternatives', () => {
    const { call } = server();
    const both = call('slack_tank_free_surface', { tanks: [TANK], ...SHIP, displacement_t: 20500 });
    expect(both.isError).toBe(true);
    const neither = call('slack_tank_free_surface', { tanks: [TANK], displacement_t: 20500, km_m: 9 });
    expect(neither.isError).toBe(true);
  });

  // Large-angle mode, ported from the engine's heel_deg (digitalmodel #9292, flags fixed in #9293).
  // A wall-sided box whose surface neither reaches the top nor uncovers the bottom shifts its liquid by
  // b^2 tan(phi) / (12 h) across and b^2 tan(phi)^2 / (24 h) up; on the heeled horizontal that is the heeling
  // moment rho l b^3 / 12 sin(phi) (1 + tan(phi)^2 / 2), derived by hand (digitalmodel test_free_surface_screen.py).
  const HEELED = { ...TANK, height_m: 10, fill_height_m: 5 };
  const HEEL_SHIP = { displacement_t: 20500, solid_gm_m: 1.0 };
  const wallSided = (deg, n = 1) => {
    const phi = deg * Math.PI / 180;
    return 0.85 * n * 20 * (16 / n) ** 3 / 12 * Math.sin(phi) * (1 + Math.tan(phi) ** 2 / 2);
  };

  test('heel_deg gives the wall-sided heeling moment by hand, split by compartments', () => {
    const { call } = server();
    const env = call('slack_tank_free_surface', { tanks: [HEELED], ...HEEL_SHIP, heel_deg: 10 }).structuredContent;
    const at = env.result.tanks[0].at_heel;
    expect(at.heeling_moment_t_m).toBeCloseTo(wallSided(10), 9);
    expect(at.gz_reduction_m).toBeCloseTo(wallSided(10) / 20500, 12);
    expect([at.touches_top, at.uncovers_bottom]).toEqual([false, false]);
    expect(env.result.heel_deg).toBe(10);
    expect(env.result.total_gz_reduction_m).toBeCloseTo(at.gz_reduction_m, 15);
    expect(env.warnings.some(w => /heel/.test(w))).toBe(false);
    const two = call('slack_tank_free_surface', {
      tanks: [{ ...HEELED, compartments: 2 }], ...HEEL_SHIP, heel_deg: 10,
    }).structuredContent.result.tanks[0].at_heel;
    expect(two.heeling_moment_t_m).toBeCloseTo(wallSided(10) / 4, 9);
  });

  test.each([
    // Filled to 1 m at 50 deg the liquid is a wedge of area 16 x 1 whose high side reaches
    // sqrt(2 x 16 x 1 x tan 50) = 6.175 m, below the 10 m roof; filled to 9 m the air wedge leaves the low side
    // at 10 - 6.175 = 3.825 m. At 80 deg a 5 m fill (80 m2) exceeds the 8.8 m2 corner triangle: both.
    [1, 50, false, true], [9, 50, true, false], [5, 80, true, true],
  ])('fill %d m at %d deg: top %s, bottom %s from the volume-conserving surface', (fill, heel, top, bottom) => {
    expect(Math.sqrt(2 * 16 * 1 * Math.tan(50 * Math.PI / 180))).toBeCloseTo(6.175, 3);
    const env = server().call('slack_tank_free_surface', {
      tanks: [{ ...HEELED, fill_height_m: fill }], ...HEEL_SHIP, heel_deg: heel,
    }).structuredContent;
    const at = env.result.tanks[0].at_heel;
    expect([at.touches_top, at.uncovers_bottom]).toEqual([top, bottom]);
    // A surface cut by the top or bottom is narrower than the full breadth: less moment than wall-sided.
    expect(at.heeling_moment_t_m).toBeLessThan(wallSided(heel));
    expect(env.warnings.some(w => /tank 1: at .* heel the liquid/.test(w))).toBe(true);
  });

  test.each([
    ['empty', {}, 5], ['empty', { heel_deg: 10 }, 5],
    ['pressed_full', {}, 5], ['pressed_full', { heel_deg: 10 }, 5],
    ['slack', {}, 10], ['slack', {}, 11],
  ])('rejects inconsistent %s filling with %j (depth %s)', (fill_state, mode, fill_height_m) => {
    const reply = server().call('slack_tank_free_surface', {
      ...HEEL_SHIP, solid_gm_m: 0.2, ...mode, tanks: [{ ...HEELED, fill_state, fill_height_m }],
    });
    expect(reply.isError).toBe(true);
    expect(reply.content[0].text).toMatch(/fill_height_m/);
  });

  test('distinguishes a half-full tank from a pressed-full tank at 10 degrees', () => {
    const { call } = server();
    const args = { ...HEEL_SHIP, solid_gm_m: 0.2, heel_deg: 10 };
    const slack = call('slack_tank_free_surface', { ...args, tanks: [HEELED] }).structuredContent.result;
    expect(slack.effective_gm_m).toBeCloseTo(-0.083057, 6);
    expect(slack.gm_effective_positive).toBe(false);
    expect(slack.total_gz_reduction_m).toBeCloseTo(0.049916, 6);
    const full = { ...HEELED, fill_state: 'pressed_full', fill_height_m: 10 };
    expect(call('slack_tank_free_surface', { ...args, tanks: [full] }).structuredContent.result.total_gm_loss_m).toBe(0);
  });

  test('heel_deg needs height and fill of each slack tank and skips tanks that are not slack', () => {
    const { call } = server();
    expect(call('slack_tank_free_surface', { tanks: [TANK], ...HEEL_SHIP, heel_deg: 10 }).isError).toBe(true);
    expect(call('slack_tank_free_surface', {
      tanks: [{ ...HEELED, fill_height_m: 10 }], ...HEEL_SHIP, heel_deg: 10 }).isError).toBe(true);
    expect(call('slack_tank_free_surface', { tanks: [HEELED], ...HEEL_SHIP, heel_deg: 90 }).isError).toBe(true);
    const empty = call('slack_tank_free_surface', {
      tanks: [{ ...TANK, fill_state: 'empty' }], ...HEEL_SHIP, heel_deg: 10 }).structuredContent.result;
    expect(empty.tanks[0].at_heel).toBeNull();
    const plain = call('slack_tank_free_surface', { tanks: [TANK], ...HEEL_SHIP }).structuredContent.result;
    expect('at_heel' in plain.tanks[0] || 'heel_deg' in plain).toBe(false);
  });

  test('agrees with the free-surface correction of semisub_stability for the same slack tanks', () => {
    // semisub_stability's example: eight 16 m x 11 m ballast tanks (sea water 1.025 t/m3), all slack.
    const { call } = server();
    const semiArgs = TOOLS.find(t => t.name === 'semisub_stability').example;
    const intact = call('semisub_stability', semiArgs).structuredContent.result.intact;
    const tanks = semiArgs.tanks.map(t => ({
      length_m: t.box_m[1] - t.box_m[0], breadth_m: t.box_m[3] - t.box_m[2],
      liquid_density_t_m3: 1.025, fill_state: 'slack',
    }));
    const r = call('slack_tank_free_surface', {
      tanks, displacement_t: intact.displacement_t, solid_gm_m: 1.0 }).structuredContent.result;
    // 8 x 1.025 x 16 x 11^3 / 12 / 30,700.8 = 0.474003 m.
    expect(r.total_gm_loss_m).toBeCloseTo(8 * 1.025 * 16 * 11 ** 3 / 12 / 30700.8, 9);
    expect(Math.abs(r.total_gm_loss_m - intact.free_surface_correction_m))
      .toBeLessThanOrEqual(1e-12 * intact.free_surface_correction_m);
  });
});
