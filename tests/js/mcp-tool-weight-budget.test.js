/**
 * weight_budget: tests specific to this tool. Shared checks run in mcp-server.test.js.
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');

describe('weight_budget', () => {
  const tool = TOOLS.find(t => t.name === 'weight_budget');
  const stability = TOOLS.find(t => t.name === 'semisub_stability');
  const { call } = server();
  const run = args => call(tool.name, args).structuredContent;
  // The hand-checked register of digitalmodel tests/naval_architecture/test_weight_control.py.
  const growth = {
    estimated: { weight_fraction: 0.1, vcg_allowance_m: 0.2 },
    calculated: { weight_fraction: 0.05, vcg_allowance_m: 0.1 },
    weighed: { weight_fraction: 0, vcg_allowance_m: 0 },
  };
  const register = {
    scheme: 'SWBS',
    items: [
      { id: 'shell plating', group: '164', status: 'calculated', item_mass_t: 400, vcg_m: 4, lcg_m: 50 },
      { id: 'main engine', group: '233', status: 'weighed', item_mass_t: 100, vcg_m: 2, lcg_m: 20 },
      { id: 'switchboard', group: '310', status: 'estimated', item_mass_t: 50, vcg_m: 6, lcg_m: 30, tcg_m: 1 },
      { id: 'joinery', group: '620', status: 'estimated', item_mass_t: 50, vcg_m: 10, lcg_m: 60, tcg_m: -1 },
    ],
    growth,
  };

  test('the digitalmodel hand-checked register: 630 t, VCG 2824 / 630 m, LCG 27950 / 630 m', () => {
    const r = run(register).result;
    expect(r.bare_weight_t).toBe(600);
    expect(r.growth_t).toBe(30);
    expect(r.margined_weight_t).toBe(630);
    expect(r.vcg_m).toBeCloseTo(2824 / 630, 12);
    expect(r.lcg_m).toBeCloseTo(27950 / 630, 12);
    expect(r.bare_vcg_m).toBeCloseTo(2600 / 600, 12);
    expect(r.tcg_m).toBeCloseTo(0, 12);
    expect(r.groups.map(g => g.group)).toEqual(['100', '200', '300', '600']);
    const hull = r.groups[0];
    expect([hull.group_name, hull.margined_t, hull.growth_t, hull.vcg_m]).toEqual(['Hull structure', 420, 20, 4.1]);
    expect(r.groups[2].vcg_m).toBeCloseTo(6.2, 12);
  });

  test('the group shares add up to one, and zero growth gives the bare register', () => {
    const r = run(register).result;
    expect(r.groups.reduce((s, g) => s + g.share_of_total, 0)).toBeCloseTo(1, 12);
    expect(r.groups[0].share_of_total).toBeCloseTo(420 / 630, 12);
    const zero = { weight_fraction: 0, vcg_allowance_m: 0 };
    const bare = run({ ...register, growth: { estimated: zero, calculated: zero, weighed: zero } }).result;
    expect([bare.margined_weight_t, bare.vcg_m, bare.lcg_m]).toEqual([bare.bare_weight_t, bare.bare_vcg_m, bare.bare_lcg_m]);
  });

  test('the margin to the displacement, and a warning when the weight is above it', () => {
    const r = run({ ...register, displacement_t: 700 }).result;
    expect(r.displacement_margin_t).toBe(70);
    expect(r.displacement_margin_fraction).toBeCloseTo(0.1, 12);
    const over = run({ ...register, displacement_t: 600 });
    expect(over.result.displacement_margin_t).toBe(-30);
    expect(over.warnings.join(' ')).toMatch(/margined weight is 30 t above the displacement of 600 t/);
    expect(run(register).result).not.toHaveProperty('displacement_margin_t');
  });

  test('the example passes to semisub_stability without retyping', () => {
    const r = run(tool.example).result;
    // Hand check: 8400 + 5250 + 3300 + 1650 + 1200 + 2200 = 22000 t;
    // VCG = (8400 x 12.1 + 5250 x 38.1 + 3300 x 44.3 + 1650 x 42.3 + 1200 x 5 + 2200 x 25.3) / 22000 = 579310 / 22000 m;
    // LCG = (3300 x 4 - 1650 x 4) / 22000 = 0.3 m.
    expect(r.semisub_stability_arguments).toEqual({ weight_t: 22000, kg_m: r.vcg_m, lcg_m: r.lcg_m });
    expect(r.vcg_m).toBeCloseTo(579310 / 22000, 12);
    expect(r.lcg_m).toBeCloseTo(0.3, 12);
    const reply = call(stability.name, { ...stability.example, ...r.semisub_stability_arguments });
    expect(reply.isError).toBe(false);
    expect(reply.structuredContent.result.intact.gm_trans_m).toBeGreaterThan(0);
  });

  test('an off-centre total is flagged, because semisub_stability reads no TCG', () => {
    const offset = { ...tool.example, items: tool.example.items.map(i => ({ ...i, tcg_m: 0.5 })) };
    expect(run(offset).warnings.join(' ')).toMatch(/total TCG is 0\.5 m\. semisub_stability reads no TCG/);
    expect(run(tool.example).warnings).toEqual([]);
  });

  test('SFI codes with and without a dot fall in the same group, and the item order does not change the totals', () => {
    const a = run({ ...register, scheme: 'SFI', items: register.items.map((i, k) => ({ ...i, group: ['2.11', '211', '2', '6'][k] })) }).result;
    expect(a.groups.map(g => [g.group, g.count])).toEqual([['2', 3], ['6', 1]]);
    const reversed = run({ ...register, items: [...register.items].reverse() }).result;
    expect(reversed.margined_weight_t).toBe(630);
    expect(reversed.vcg_m).toBeCloseTo(2824 / 630, 12);
  });

  test('no weight is estimated and no PASS is given: the result says it is a screening budget', () => {
    const reply = run(tool.example);
    expect(JSON.stringify(reply)).not.toMatch(/\bPASS\b/);
    expect(reply.validity_range[0]).toMatch(/approves no design. It does not estimate a weight from main dimensions/);
  });
});
