/**
 * buried_pipe_cover_screen: tests specific to this tool. Shared checks run in mcp-server.test.js.
 * Comparators are closed forms worked by hand, as in digitalmodel tests/subsea/pipeline/test_cover_screen_7717.py:
 * - trapezoid trench area between heights a and b above the trench bottom, w (b - a) + s (b^2 - a^2);
 * - soil in the vertical block of pipe width D above the springline, gamma' H D + gamma' D^2 (1/2 - pi/8);
 * - specific gravity of saturated soil, (gamma' + rho_w g) / (rho_w g).
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');

const G = 9.80665;

describe('buried_pipe_cover_screen', () => {
  const tool = TOOLS.find(t => t.name === 'buried_pipe_cover_screen');
  const { call } = server();
  const run = args => call('buried_pipe_cover_screen', args);
  const ok = args => run(args).structuredContent;
  const volume = (r, item) => r.quantities_per_km.find(q => q.item === item).volume_per_km_m3;

  test('the example is the 0.5 m pipe under sand and rock of digitalmodel #7717', () => {
    expect(tool.example.pipe_outer_diameter_m).toBe(0.5);
    expect(tool.example.layers.map(l => l.material)).toEqual(['sand', 'rock']);
  });

  test('overburden of the vertical block and cover over the crown match the closed form', () => {
    const { result: r } = ok(tool.example);
    const expected = 9000 * 0.3 * 0.5 + 9000 * 0.25 * (0.5 - Math.PI / 8) + 11000 * 1.0 * 0.5;
    expect(Math.abs(expected - 7091.427)).toBeLessThan(1e-3);
    expect(r.cover_over_crown_m).toBeCloseTo(1.3, 12);
    expect(Math.abs(r.overburden_block_n_per_m / expected - 1)).toBeLessThan(1e-12);
  });

  test('quantities per km follow the trapezoid trench and add up to the trench', () => {
    const { result: r } = ok(tool.example);
    const pipe = Math.PI * 0.25 ** 2;
    expect(volume(r, 'trench')).toBeCloseTo(1000 * (2.0 + 1.5 * 4.0), 6);
    expect(volume(r, 'bedding')).toBeCloseTo(1000 * (0.2 + 1.5 * 0.04), 6);
    expect(volume(r, 'sand backfill')).toBeCloseTo(1000 * (0.8 + 1.5 * 0.96 - pipe), 6);
    expect(volume(r, 'rock cover')).toBeCloseTo(1000 * (1.0 + 1.5 * 3.0), 6);
    expect(volume(r, 'open trench')).toBeCloseTo(0, 9);
    const parts = ['pipe', 'bedding', 'sand backfill', 'rock cover'].reduce((s, k) => s + volume(r, k), 0);
    expect(parts).toBeCloseTo(volume(r, 'trench'), 6);
  });

  test('liquefied backfill: pipe specific gravity over that of the saturated layer at the springline', () => {
    const { result: r } = ok(tool.example);
    const sgSoil = (9000 + 1025 * G) / (1025 * G);
    expect(r.liquefied_backfill.layer).toBe('sand backfill');
    expect(r.liquefied_backfill.soil_specific_gravity).toBeCloseTo(sgSoil, 12);
    expect(r.liquefied_backfill.ratio).toBeCloseTo(2.2 / sgSoil, 12);
    expect(r.liquefied_backfill.status).toBe('pass');
    const { flotation_safety_factor: _sf, ...noFactor } = tool.example;
    const none = ok(noFactor).result.liquefied_backfill;
    expect(none.status).toBe('not established');
  });

  test('available download is the pipe weight plus the block overburden, against the demand given', () => {
    const { result: r } = ok(tool.example);
    expect(r.download.available_n_per_m).toBeCloseTo(1500 + r.overburden_block_n_per_m, 9);
    expect(r.download.required_n_per_m).toBe(6000);
    expect(r.download.margin_n_per_m).toBeCloseTo(r.download.available_n_per_m - 6000, 9);
    expect(r.download.status).toBe('pass');
    const fail = ok({ ...tool.example, required_download_n_per_m: 9000 }).result.download;
    expect(fail.status).toBe('fail');
  });

  test('the uplift shear term is not established; sinking of a pipe heavier than the springline layer is not established', () => {
    const { result: r } = ok(tool.example);
    expect(r.uplift_shear_resistance.status).toBe('not established');
    expect(r.sinking.status).toBe('not established');
    expect(r.sinking.basis).toBe('DNV-RP-F109 (October 2010) Sec. 3.3');
    expect(r.sinking.soil_specific_gravity).toBeCloseTo((9000 + 1025 * G) / (1025 * G), 12);
  });

  // digitalmodel #7785: DNV-RP-F109 (October 2010) Sec. 3.2, Eq. (3.1) with gamma_W = 1.1, and Sec. 3.3.
  test('flotation in water is gamma_W / s_g against 1.00 with gamma_W = 1.1 (F109 Sec. 3.2)', () => {
    const water = ok(tool.example).result.vertical_stability_in_water;
    expect(water.safety_factor).toBe(1.1);
    expect(water.utilisation).toBeCloseTo(1.1 / 2.2, 12);
    expect(water.status).toBe('pass');
    expect(water.basis).toBe('DNV-RP-F109 (October 2010) Sec. 3.2, Eq. (3.1)');
    expect(ok({ ...tool.example, pipe_specific_gravity: 1.05 }).result.vertical_stability_in_water.status).toBe('fail');
  });

  test('liquefied backfill: F109 Sec. 3.3 minimum ratio 1.00; a lighter pipe passes sinking and fails flotation', () => {
    const heavy = ok(tool.example).result.liquefied_backfill;
    expect(heavy.f109_minimum_ratio).toBe(1.0);
    expect(heavy.f109_status).toBe('pass');
    expect(heavy.basis).toBe('DNV-RP-F109 (October 2010) Sec. 3.3');
    const light = ok({ ...tool.example, pipe_specific_gravity: 1.5 }).result;
    expect(light.liquefied_backfill.f109_status).toBe('fail');
    expect(light.liquefied_backfill.status).toBe('fail');
    expect(light.sinking.status).toBe('pass');
    expect(light.sinking.reason).toMatch(/no further sinking analysis is required/);
  });

  test('cover thinner than D and clay backfill are warned; a berm is not offered', () => {
    expect(ok(tool.example).result.berm.status).toBe('none');
    expect(run({ ...tool.example, berm_crest_width_m: 1.0 }).isError).toBe(true);
    const thin = ok({
      ...tool.example,
      layers: [{ name: 'clay backfill', material: 'clay', thickness_m: 0.8, submerged_unit_weight_n_per_m3: 7000 }],
    });
    expect(thin.warnings.join(' ')).toMatch(/thinner than the pipe diameter/);
    expect(thin.warnings.join(' ')).toMatch(/clay/);
  });

  test('refuses an uncovered pipe, a stack above the seabed without a berm and a trench narrower than the pipe', () => {
    expect(run({ ...tool.example, layers: [{ ...tool.example.layers[0], thickness_m: 0.3 }] }).isError).toBe(true);
    expect(run({ ...tool.example, trench_depth_m: 1.5 }).isError).toBe(true);
    expect(run({ ...tool.example, trench_bottom_width_m: 0.4 }).isError).toBe(true);
  });
});
