/**
 * suction_caisson_installation: tests specific to this tool. Shared checks run in mcp-server.test.js.
 *
 * Comparators are DNV-RP-E303 (October 2005) Appendix A Eq. (A-1) to (A-3) and Section A2.4 written by hand,
 * as in tests/geotechnical/test_suction_caisson_installation_7318.py of digitalmodel, and Section A2.2 inside stiffeners
 * written by hand, as in tests/geotechnical/test_suction_caisson_stiffeners_7318.py of digitalmodel.
 * No expected value is read from the tool or the digitalmodel port.
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');

const CASE = {
  diameter_m: 5, wall_thickness_m: 0.025, penetration_m: 10, su_dss_avg_kpa: 20, su_tip_avg_kpa: 30, alpha: 0.5,
  nc_tip: 7.5, nc_heave: 9, gamma_kn_m3: 6, weight_kn: 500,
};
const PI = Math.PI;
// Stiffened hand case of digitalmodel #8264: su_DSS = 5 + 1.5 z kPa, su_av = 5 + 2 z kPa, ring 0.1 m wide and 0.02 m
// high, Nc 7.5 at the ring, plug standing 2 m. Di = 4.95 m, ring inner diameter 4.75 m.
const { su_dss_avg_kpa: _d, su_tip_avg_kpa: _t, ...PLAIN_REST } = CASE;
const STIFFENED = {
  ...PLAIN_REST,
  stiffeners: {
    heights_m: [3], width_m: 0.1, height_m: 0.02, nc_stiffener: 7.5, plug_stand_depth_m: 2,
    su_dss_mudline_kpa: 5, su_dss_gradient_kpa_m: 1.5, su_av_mudline_kpa: 5, su_av_gradient_kpa_m: 2,
  },
};
const A_IN = 6.125625 * PI;
const A_TIP = 0.124375 * PI;
const A_RING = 0.485 * PI; // pi/4 (4.95^2 - 4.75^2)
const stiff = changes => ({ ...STIFFENED, stiffeners: { ...STIFFENED.stiffeners, ...changes } });

describe('suction_caisson_installation', () => {
  const tool = TOOLS.find(t => t.name === 'suction_caisson_installation');
  const { call } = server();
  const ok = args => call('suction_caisson_installation', args).structuredContent;

  test('the tool is listed, ports the digitalmodel function and its example is the hand case', () => {
    expect(tool).toBeDefined();
    expect(tool.example).toEqual(CASE);
    expect(tool.portedFrom).toEqual([
      'digitalmodel.geotechnical.suction_caisson_installation.suction_caisson_installation',
      'digitalmodel.geotechnical.suction_caisson_installation.stiffened_caisson_installation',
    ]);
  });

  test('Eq. (A-1) to (A-3) and A2.4 by hand for D 5 m, t 0.025 m, z 10 m', () => {
    const r = ok(CASE).result;
    // A_wall = pi (5 + 4.95) 10; side = 99.5 pi x 0.5 x 20 = 995 pi.
    expect(r.side_shear_kn).toBeCloseTo(995 * PI, 9);
    // A_tip = pi/4 (25 - 24.5025) = 0.124375 pi; tip = 285 x A_tip.
    expect(r.tip_resistance_kn).toBeCloseTo(285 * 0.124375 * PI, 9);
    expect(r.penetration_resistance_kn).toBeCloseTo(1030.446875 * PI, 9);
    // A_in = 6.125625 pi.
    expect(r.required_underpressure_kpa).toBeCloseTo((1030.446875 * PI - 500) / (6.125625 * PI), 9);
    expect(r.allowable_underpressure_kpa).toBeCloseTo(25820 / 99, 9);
    expect(r.within_allowable).toBe(true);
    expect(r.plug_heave_m).toBeCloseTo(1.24375 / 6.125625, 12);
  });

  test('self-weight penetration over the full depth halves the heave', () => {
    const half = ok({ ...CASE, self_weight_depth_m: 10 }).result.plug_heave_m;
    expect(half).toBeCloseTo(0.5 * 1.24375 / 6.125625, 12);
  });

  test('strong wall clay over a weak tip exceeds the allowable underpressure and warns', () => {
    const out = ok({ ...CASE, su_dss_avg_kpa: 60, su_tip_avg_kpa: 5, nc_heave: 6.2, weight_kn: 0 });
    expect(out.result.within_allowable).toBe(false);
    expect(out.warnings.join(' ')).toMatch(/exceeds the allowable underpressure/);
  });

  test('one inside stiffener 3 m above the tip: A2.2 gap to the plug stand depth, ring bearing, A2.4 heave', () => {
    const out = ok(STIFFENED);
    const r = out.result;
    // Outside: pi 5 x 0.5 x 10 x su_DSS(5 m) 12.5 = 312.5 pi. Inside: zero over 0-2 m, 0.5 su_DSS over 2-10 m (mean 14 kPa).
    expect(r.outside_shear_kn).toBeCloseTo(312.5 * PI, 9);
    expect(r.inside_shear_kn).toBeCloseTo(277.2 * PI, 9);
    // Ring at 7 m depth: Nc 7.5 x su_av 19 kPa x ring area.
    expect(r.stiffener_bearing_kn).toBeCloseTo(7.5 * 19 * A_RING, 9);
    // Tip: (7.5 x su_av 25 + 6 x 10) A_tip.
    expect(r.tip_resistance_kn).toBeCloseTo(247.5 * A_TIP, 9);
    expect(r.penetration_resistance_kn).toBeCloseTo(689.5953125 * PI, 9);
    expect(r.required_underpressure_kpa).toBeCloseTo((689.5953125 * PI - 500) / A_IN, 9);
    // (A-3): 9 (2/3) 25 + 277.2 pi / A_in.
    expect(r.allowable_underpressure_kpa).toBeCloseTo(150 + 277.2 / 6.125625, 9);
    expect(r.plug_heave_m).toBeCloseTo((1.24375 + 0.0097) / 6.125625, 12);
    expect(r.inside_wall_condition).toBe('gap above first stiffener to plug return depth');
    expect(r.within_allowable).toBe(true);
    expect(r.not_established.join(' ')).toMatch(/plug stand depth/);
  });

  test('two stiffeners: clay trapped uses the remoulded strength and only the first ring bears', () => {
    const r = ok(stiff({ heights_m: [6, 3], su_remoulded_upper_kpa: 4 })).result;
    const above = PI * 4.95 * 7 * 4;
    const below = PI * 4.95 * 0.5 * 3 * 17.75;
    expect(r.inside_shear_kn).toBeCloseTo(above + below, 9);
    expect(r.stiffener_bearing_kn).toBeCloseTo(7.5 * 19 * A_RING, 9);
    expect(r.inside_wall_condition).toBe('clay trapped between stiffeners');
  });

  test('two stiffeners: water trapped gives zero shear above the first and both rings bear', () => {
    const r = ok(stiff({ heights_m: [3, 6], plug_stand_depth_m: 4 })).result;
    expect(r.inside_shear_kn).toBeCloseTo(PI * 4.95 * 0.5 * 3 * 17.75, 9);
    expect(r.stiffener_bearing_kn).toBeCloseTo(7.5 * (19 + 13) * A_RING, 9);
    expect(r.inside_wall_condition).toBe('water trapped between stiffeners');
  });

  test('stiffeners closer than 10 widths warn of interaction', () => {
    const out = ok(stiff({ heights_m: [3, 3.5], plug_stand_depth_m: 4 }));
    expect(out.warnings.join(' ')).toMatch(/10 times the stiffener width/);
  });

  test('refuses a stiffened call that mixes in the plain averages, a missing strength, and unmodelled cases', () => {
    const refused = (args, pattern) => {
      const reply = call('suction_caisson_installation', args);
      expect(reply.isError).toBe(true);
      expect(reply.content.map(c => c.text).join(' ')).toMatch(pattern);
    };
    refused({ ...STIFFENED, su_dss_avg_kpa: 20 }, /not both/);
    refused(PLAIN_REST, /su_dss_avg_kpa and su_tip_avg_kpa, or stiffeners/);
    refused(stiff({ heights_m: [6, 3] }), /su_remoulded_upper_kpa is needed/);
    refused(stiff({ heights_m: [1, 4, 5], su_remoulded_upper_kpa: 4 }), /compartment/);
    refused(stiff({ heights_m: [3, 3] }), /must not repeat a height/);
    refused({ ...stiff({ width_m: 0.5 }), diameter_m: 1, wall_thickness_m: 0.01 }, /less than half the inside diameter/);
  });
});
