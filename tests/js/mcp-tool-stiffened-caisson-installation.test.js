/**
 * stiffened_caisson_installation: tests specific to this tool. Shared checks run in mcp-server.test.js.
 *
 * Comparators are DNV-RP-E303 (October 2005) Appendix A, Eq. (A-1) to (A-3), Sections A2.2 and A2.4
 * written by hand, as in tests/geotechnical/test_suction_caisson_stiffeners_7318.py of digitalmodel.
 * No expected value is read from the tool or the digitalmodel port.
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');

// D 5 m, t 0.025 m (Di 4.95 m), z 10 m; su_DSS = 5 + 1.5 z and su_av = 5 + 2 z kPa; ring 0.1 m wide, 0.02 m high.
const CASE = {
  diameter_m: 5, wall_thickness_m: 0.025, penetration_m: 10, su_dss_0_kpa: 5, su_dss_k_kpa_m: 1.5,
  su_av_0_kpa: 5, su_av_k_kpa_m: 2, alpha: 0.5, nc_tip: 7.5, nc_heave: 9, gamma_kn_m3: 6, weight_kn: 500,
  ring_heights_m: [3], ring_width_m: 0.1, ring_height_m: 0.02, nc_ring: 7.5,
  plug_stand_m: 2,
};
const PI = Math.PI;
const A_IN = 6.125625 * PI;
const A_TIP = 0.124375 * PI;
const A_RING = 0.485 * PI;
const OUTSIDE = 312.5 * PI;
const TIP = 247.5 * A_TIP;
const BELOW_7 = PI * 4.95 * 0.5 * 3 * 17.75;

describe('stiffened_caisson_installation', () => {
  const tool = TOOLS.find(t => t.name === 'stiffened_caisson_installation');
  const { call } = server();
  const ok = args => call('stiffened_caisson_installation', args).structuredContent;

  test('the tool is listed, ports the digitalmodel function and its example is the hand case', () => {
    expect(tool).toBeDefined();
    expect(tool.example).toEqual(CASE);
    expect(tool.portedFrom).toEqual(['digitalmodel.geotechnical.suction_caisson_installation.stiffened_caisson_installation']);
  });

  test('one stiffener: no inside shear from the mudline to the plug return depth (A2.2)', () => {
    const r = ok(CASE).result;
    const inside = PI * 4.95 * 0.5 * 8 * 14;
    const bearing = 7.5 * 19 * A_RING;
    expect(r.outside_shear_kn).toBeCloseTo(OUTSIDE, 9);
    expect(r.inside_shear_kn).toBeCloseTo(inside, 9);
    expect(r.stiffener_bearing_kn).toBeCloseTo(bearing, 9);
    expect(r.tip_resistance_kn).toBeCloseTo(TIP, 9);
    expect(r.penetration_resistance_kn).toBeCloseTo(689.5953125 * PI, 9);
    expect(r.required_underpressure_kpa).toBeCloseTo((689.5953125 * PI - 500) / A_IN, 9);
    expect(r.allowable_underpressure_kpa).toBeCloseTo(150 + 277.2 / 6.125625, 9);
    expect(r.plug_heave_m).toBeCloseTo((1.24375 + 0.0097) / 6.125625, 12);
    expect(r.inside_wall_condition).toBe('gap above first stiffener to plug return depth');
  });

  test('two stiffeners with clay trapped: remoulded strength above, only the first bears', () => {
    const r = ok({ ...CASE, ring_heights_m: [6, 3], su_r_kpa: 4 }).result;
    expect(r.inside_shear_kn).toBeCloseTo(PI * 4.95 * 7 * 4 + BELOW_7, 9);
    expect(r.stiffener_bearing_kn).toBeCloseTo(7.5 * 19 * A_RING, 9);
    expect(r.inside_wall_condition).toBe('clay trapped between stiffeners');
  });

  test('two stiffeners with water trapped: no shear above the first, both bear', () => {
    const r = ok({ ...CASE, ring_heights_m: [3, 6], plug_stand_m: 4 }).result;
    expect(r.inside_shear_kn).toBeCloseTo(BELOW_7, 9);
    expect(r.stiffener_bearing_kn).toBeCloseTo(7.5 * (19 + 13) * A_RING, 9);
    expect(r.inside_wall_condition).toBe('water trapped between stiffeners');
  });

  test('no stiffener reduces to the plain skirt with depth-average strengths', () => {
    const r = ok({ ...CASE, ring_heights_m: [] }).result;
    // Plain skirt with su_D 12.5 kPa over 0-10 m and su_tip 25 kPa: side 99.5 pi x 0.5 x 12.5.
    expect(r.outside_shear_kn + r.inside_shear_kn).toBeCloseTo(621.875 * PI, 9);
    expect(r.allowable_underpressure_kpa).toBeCloseTo(150 + 0.5 * 12.5 * 49.5 / 6.125625, 9);
    expect(r.inside_wall_condition).toBe('no stiffeners');
  });

  test('stiffeners closer than about 10 widths warn of interaction', () => {
    const out = ok({ ...CASE, ring_heights_m: [3, 3.5], plug_stand_m: 4 });
    expect(out.warnings.join(' ')).toMatch(/10 times the stiffener width/);
  });

  test('clay trapped without a remoulded strength and mixed compartments are refused', () => {
    const noSu = call('stiffened_caisson_installation', { ...CASE, ring_heights_m: [6, 3] });
    expect(noSu.isError).toBe(true);
    expect(JSON.stringify(noSu.content)).toMatch(/su_r_kpa/);
    const mixed = call('stiffened_caisson_installation', { ...CASE, ring_heights_m: [1, 4, 5], su_r_kpa: 4 });
    expect(mixed.isError).toBe(true);
    expect(JSON.stringify(mixed.content)).toMatch(/compartment/);
  });
});
