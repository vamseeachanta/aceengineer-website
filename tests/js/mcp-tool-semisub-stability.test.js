/**
 * semisub_stability: tests specific to this tool. Shared checks run in mcp-server.test.js.
 * The numbers are hand values from digitalmodel tests/naval_architecture/test_semisub_stability.py.
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');

const RHO = 1.025;

describe('semisub_stability', () => {
  const tool = TOOLS.find(t => t.name === 'semisub_stability');
  const { call } = server();

  test('the invented ring example agrees with the hand calculation', () => {
    const { result } = call(tool.name, tool.example).structuredContent;
    const vPontoon = 2 * 72 * 12 * 8 + 2 * 12 * 48 * 8;
    const vColumns = 4 * 12 * 12 * 12;
    const v = vPontoon + vColumns;
    const i = 4 * (12 * 12 ** 3 / 12 + 144 * 30 ** 2);
    const kb = (vPontoon * 4 + vColumns * 14) / v;
    expect(result.intact.volume_m3).toBeCloseTo(29952, 6);
    expect(result.intact.kb_m).toBeCloseTo(kb, 9);
    expect(result.intact.bm_trans_m).toBeCloseTo(i / v, 9);
    const tankT = 16 * 11 * 7 * 0.98 * RHO;
    expect(result.ballast.required_t).toBeCloseTo(RHO * v - 23000, 6);
    expect(result.ballast.usable_with_one_unavailable_t).toBeCloseTo(7 * tankT, 6);
    expect(result.ballast.sufficient_with_one_unavailable).toBe(true);
    const fsc = 8 * RHO * 16 * 11 ** 3 / 12 / (RHO * v);
    const fscLong = 8 * RHO * 11 * 16 ** 3 / 12 / (RHO * v);
    expect(result.intact.free_surface_correction_m).toBeCloseTo(fsc, 9);
    expect(result.intact.gm_long_m).toBeCloseTo(kb + i / v - result.intact.kg_m - fscLong, 9);
    // The void lies wholly below the waterline: parallel sinkage 0.95 x 192 / 576 m.
    const [f] = result.flooded;
    expect(f.draft_m).toBeCloseTo(20 + 0.95 * 192 / 576, 6);
    expect(f.equilibrium_heel_deg).toBeCloseTo(-2.2217, 4);
    expect(f.small_angle_differs_more_than_5pct).toBe(false);
  });

  test('a flooded column with a negative damaged GM is reported, not solved', () => {
    const args = JSON.parse(JSON.stringify(tool.example));
    args.compartments = [{ box_m: [24, 36, 24, 36, 8, 24] }];
    const [f] = call(tool.name, args).structuredContent.result.flooded;
    expect(f.equilibrium_heel_deg).toBeNull();
    expect(f.note).toMatch(/^not solved/);
    expect(f.gm_damaged_m).toBeLessThan(0);
  });

  test('a hull heavier than its displacement at the draft has the deficit as its margin (#513)', () => {
    // Twin pontoons 2 x 60 x 10 x 6 m and four 10 x 10 m columns from 6 m to the 15 m draft:
    // 7200 + 3600 = 10800 m3, 11070 t, so 12000 t is 930 t too heavy to float there.
    const args = {
      pontoon: 'twin', columns_m: [10, 10, 50, 40, 30], pontoon_m: [10, 6], draft_m: 15, weight_t: 12000, kg_m: 12,
    };
    const { result } = call(tool.name, args).structuredContent;
    expect(result.intact.displacement_t).toBeCloseTo(RHO * 10800, 9);
    expect(result.ballast.required_t).toBeCloseTo(-930, 9);
    expect(result.ballast.margin_with_one_unavailable_t).toBeCloseTo(-930, 9);
    expect(result.ballast.sufficient_with_one_unavailable).toBe(false);
    expect(result.notes.join(' ')).toMatch(/exceeds the displacement at the draft by 930\.0 t/);
    // With tanks the deficit is still the margin: no tank can take water off.
    args.tanks = [{ box_m: [-30, -20, -25, -15, 0, 6] }, { box_m: [20, 30, 15, 25, 0, 6] }];
    const withTanks = call(tool.name, args).structuredContent.result.ballast;
    expect(withTanks.usable_with_one_unavailable_t).toBeCloseTo(RHO * 600, 9);
    expect(withTanks.margin_with_one_unavailable_t).toBeCloseTo(-930, 9);
    expect(withTanks.sufficient_with_one_unavailable).toBe(false);
  });

  test('a weight equal to the displacement up to rounding needs no ballast and has zero margin', () => {
    // 29952 m3 x 1.025 = 30700.8 t; the subtraction leaves -3.6e-12 t, one ulp of the displacement.
    const args = {
      pontoon: 'ring', columns_m: [12, 12, 60, 60, 36], pontoon_m: [12, 8], draft_m: 20, weight_t: 30700.8, kg_m: 18,
    };
    const { ballast } = call(tool.name, args).structuredContent.result;
    expect(ballast.required_t).toBe(0);
    expect(ballast.margin_with_one_unavailable_t).toBe(0);
    expect(ballast.sufficient_with_one_unavailable).toBe(true);
  });

  test('the result names no class rule and approves no design', () => {
    const envelope = call(tool.name, tool.example).structuredContent;
    expect(envelope.validity_range[0]).toMatch(/approves no design and applies or claims no class rule/);
  });
  // Issue #512: the module snaps the needed ballast onto 0, the reserve or the tank total when it lies
  // within 4 ulps of the displacement. Expected values from
  // digitalmodel.naval_architecture.semisub_stability (independent marine check, cases
  // tanks_pressed_full and twin_weight_equals_displacement).
  test('ballast that exactly fills the tanks reads as full, with no free-surface correction', () => {
    const args = JSON.parse(JSON.stringify(tool.example));
    args.weight_t = 20598.399999999998;
    args.tanks.forEach(t => { t.usable_fraction = 1; });
    delete args.compartments;
    const { intact, ballast } = call(tool.name, args).structuredContent.result;
    expect(ballast.required_t).toBe(ballast.usable_t);
    expect(ballast.fill_fraction).toBe(1);
    expect(intact.free_surface_correction_m).toBe(0);
    expect(intact.free_surface_correction_long_m).toBe(0);
    expect(intact.gm_trans_m).toBeCloseTo(6.4274, 4);
    expect(intact.gm_long_m).toBeCloseTo(6.4274, 4);
  });

  test('a weight equal to the displacement needs no ballast and gives no overweight note', () => {
    const args = { pontoon: 'twin', columns_m: [10, 10, 50, 40, 30], pontoon_m: [10, 6], draft_m: 15,
      weight_t: 11070, kg_m: 12, lcg_m: 0, tanks: [] };
    const { result } = call(tool.name, args).structuredContent;
    expect(result.ballast.required_t).toBe(0);
    expect(result.notes.join(' ')).not.toMatch(/exceeds the displacement/);
  });
});
