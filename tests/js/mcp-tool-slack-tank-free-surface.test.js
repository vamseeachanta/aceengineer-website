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
    const one = call('slack_tank_free_surface', { tanks: [TANK], ...SHIP }).structuredContent.result;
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
    expect(env.validity_range.join(' ')).toMatch(/paragraph assumed, not opened or checked/);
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
});
