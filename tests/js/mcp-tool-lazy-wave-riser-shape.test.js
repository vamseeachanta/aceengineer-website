/**
 * lazy_wave_riser_shape: tests specific to this tool. Shared checks run in mcp-server.test.js.
 * Expected values are closed forms written here, not the tool: each segment uses
 * S = sqrt(d (d + 2a)) and X = a ln((S + sqrt(S^2 + a^2)) / a), where the engine uses
 * tan and asinh at the hang-off and acosh then sinh elsewhere.
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');

// Made-up riser: 10 deg from vertical at hang-off, 1,500 m to the seabed, sag bend 300 m and
// hog bend 500 m above the seabed, bare 1,000 N/m, net uplift 500 N/m over the buoyed length.
const ARGS = {
  hangoff_angle_deg: 10,
  hangoff_to_seabed_m: 1500,
  sag_bend_above_seabed_m: 300,
  hog_bend_above_seabed_m: 500,
  bare_weight_n_m: 1000,
  buoyed_net_uplift_n_m: 500,
};

function byHand({ hangoff_angle_deg: q, hangoff_to_seabed_m: depth, sag_bend_above_seabed_m: sag,
  hog_bend_above_seabed_m: hog, bare_weight_n_m: w, buoyed_net_uplift_n_m: b }) {
  const phi = (90 - q) * Math.PI / 180;
  const d1 = depth - sag;
  const a = d1 * Math.cos(phi) / (1 - Math.cos(phi));
  const ab = a * w / b;
  const seg = (d, r) => {
    const s = Math.sqrt(d * (d + 2 * r));
    return { s, x: r * Math.log((s + Math.sqrt(s * s + r * r)) / r), d };
  };
  const segs = [seg(d1, a), seg((hog - sag) * b / (b + w), a), seg((hog - sag) * w / (b + w), ab),
    seg(hog * w / (b + w), ab), seg(hog * b / (b + w), a)];
  return { a, ab, segs, h: w * a, v: w * segs[0].s, t: w * (a + d1) };
}

describe('lazy_wave_riser_shape', () => {
  const tool = () => TOOLS.find(t => t.name === 'lazy_wave_riser_shape');

  test('matches the closed-form catenary segments, forces and water-depth closure', () => {
    const r = server().call('lazy_wave_riser_shape', ARGS).structuredContent.result;
    const h = byHand(ARGS);
    // a = 1,200 cos 80 / (1 - cos 80) = 252.166 m; hog bend radius a w / |wb| = 504.332 m.
    expect(h.a).toBeCloseTo(252.166, 3);
    expect(r.sag_bend_radius_m).toBeCloseTo(h.a, 9);
    expect(r.hog_bend_radius_m).toBeCloseTo(h.ab, 9);
    const names = ['hangoff_to_sag_bend', 'sag_bend_to_buoyancy_start', 'buoyancy_start_to_hog_bend',
      'hog_bend_to_buoyancy_end', 'buoyancy_end_to_touchdown'];
    names.forEach((name, i) => {
      expect(r.segments[i].segment).toBe(name);
      expect(r.segments[i].arc_length_m).toBeCloseTo(h.segs[i].s, 8);
      expect(r.segments[i].horizontal_distance_m).toBeCloseTo(h.segs[i].x, 8);
      expect(r.segments[i].vertical_distance_m).toBeCloseTo(h.segs[i].d, 9);
    });
    const total = h.segs.reduce((sum, s) => sum + s.s, 0);
    expect(r.total_arc_length_m).toBeCloseTo(total, 8);
    expect(r.buoyed_length_m).toBeCloseTo(h.segs[2].s + h.segs[3].s, 8);
    // H = w a; Fv = w S1; T = w (a + d1) = 1,000 x (252.166 + 1,200) = 1,452,166 N.
    expect(r.horizontal_force_n).toBeCloseTo(h.h, 6);
    expect(r.vertical_force_n).toBeCloseTo(h.v, 5);
    expect(r.top_tension_n).toBeCloseTo(h.t, 5);
    expect(r.top_tension_n).toBeCloseTo(1452165.975, 2);
    expect(Math.abs(r.vertical_closure_error_m)).toBeLessThan(1e-9);
  });

  test('names its engine and states the static, no-seabed-contact limits', () => {
    const env = server().call('lazy_wave_riser_shape', tool().example).structuredContent;
    expect(tool().portedFrom).toEqual(['digitalmodel.marine_ops.marine_analysis.catenary.lazy_wave.LazyWaveSolver.solve']);
    expect(env.warnings.join(' ')).toMatch(/static/);
    expect(env.validity_range.join(' ')).toMatch(/touchdown/);
  });

  test('refuses a buoyed section with no net uplift, a hog bend below the sag bend and a sag bend above the hang-off', () => {
    const { call } = server();
    const heavy = call('lazy_wave_riser_shape', { ...ARGS, buoyed_net_uplift_n_m: 0 });
    expect(heavy.isError).toBe(true);
    expect(JSON.stringify(heavy.content)).toMatch(/buoyed_net_uplift_n_m/);
    const low = call('lazy_wave_riser_shape', { ...ARGS, hog_bend_above_seabed_m: 250 });
    expect(low.isError).toBe(true);
    expect(JSON.stringify(low.content)).toMatch(/hog_bend_above_seabed_m/);
    const high = call('lazy_wave_riser_shape', { ...ARGS, sag_bend_above_seabed_m: 1600, hog_bend_above_seabed_m: 1700 });
    expect(high.isError).toBe(true);
    expect(JSON.stringify(high.content)).toMatch(/hangoff_to_seabed_m/);
  });
});
