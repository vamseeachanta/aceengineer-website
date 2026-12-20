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

  test('the result names no class rule and approves no design', () => {
    const envelope = call(tool.name, tool.example).structuredContent;
    expect(envelope.validity_range[0]).toMatch(/approves no design and applies or claims no class rule/);
  });
});
