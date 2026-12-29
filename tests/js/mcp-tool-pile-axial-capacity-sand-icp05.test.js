/**
 * pile_axial_capacity_sand_icp05: tests specific to this tool. Shared checks run in mcp-server.test.js.
 *
 * Comparators are ICP-05 as restated in Gandina (2018), TU Delft MSc thesis, Table 2.1 (shaft, p. 13) and
 * Table 2.2 (base, p. 15), written out here by hand: the shaft is integrated with Simpson's rule on 20 000
 * intervals, the base is qc,avg times the Table 2.2 ratio. No expected value is read from the tool or from
 * digitalmodel geotechnical.pile_axial_icp05.
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');

const grid = (step, bottom) => Array.from({ length: Math.round(bottom / step) + 1 }, (_, i) => (i * step * 1000) / 1000);
const uniform = (qc = 10000, step = 0.5, bottom = 21.5) => {
  const depth = grid(step, bottom);
  return { depth_m: depth, qc_kpa: depth.map(() => qc), sigma_v_kpa: depth.map(z => 10 * z) };
};
const PILE = { outer_diameter_m: 1, inner_diameter_m: 0, penetration_m: 20, delta_f_deg: 29 };
const LOG_D = Math.log10(1 / 0.036);

// Table 2.1 by hand: tau_f = a (0.029 b qc (s'v/100)^0.13 max(h/R*, 8)^-0.38 + 4 G0 dy / D) tan delta_f,
// G0 = 185 qc qc1N^-0.7, qc1N = (qc/100) / (s'v/100)^0.5, dy = 0.02 mm; uniform qc and s'v = 10 z.
function handShaft(qc, D, Di, L, deltaDeg, a = 1, b = 1) {
  const rStar = Math.sqrt((D / 2) ** 2 - (Di / 2) ** 2);
  const tau = z => {
    const sv = 10 * z;
    if (sv === 0) return 0;
    const qc1n = (qc / 100) / Math.sqrt(sv / 100);
    const g0 = 185 * qc * qc1n ** -0.7;
    const rc = 0.029 * b * qc * (sv / 100) ** 0.13 * Math.max((L - z) / rStar, 8) ** -0.38;
    return a * (rc + (4 * g0 * 0.02e-3) / D) * Math.tan((deltaDeg * Math.PI) / 180);
  };
  const n = 20000;
  const h = L / n;
  let s = tau(0) + tau(L);
  for (let i = 1; i < n; i += 1) s += (i % 2 ? 4 : 2) * tau(i * h);
  return Math.PI * D * (s * h) / 3;
}

describe('pile_axial_capacity_sand_icp05', () => {
  const tool = TOOLS.find(t => t.name === 'pile_axial_capacity_sand_icp05');
  const { call } = server();
  const out = args => call('pile_axial_capacity_sand_icp05', args);
  const ok = args => out(args).structuredContent;

  test('the tool is listed and ports the digitalmodel function', () => {
    expect(tool).toBeDefined();
    expect(tool.portedFrom).toEqual(['digitalmodel.geotechnical.pile_axial_icp05.icp05_axial_capacity']);
  });

  test('closed-ended 1 m pile in uniform sand: base 0.3 qc pi D^2 / 4 (1 - 0.5 log(D/D_CPT) = 0.278 < 0.3), shaft by hand', () => {
    expect(1 - 0.5 * LOG_D).toBeCloseTo(0.278, 3);
    const r = ok({ ...uniform(), ...PILE }).result;
    expect(r.base_kn).toBeCloseTo((0.3 * 10000 * Math.PI) / 4, 9);
    expect(r.qc_avg_kpa).toBeCloseTo(10000, 9);
    expect(r.plugged).toBeNull();
    expect(r.equivalent_radius_m).toBeCloseTo(0.5, 12);
    expect(Math.abs(r.shaft_kn / handShaft(10000, 1, 0, 20, 29) - 1)).toBeLessThan(1e-4);
    expect(r.total_kn).toBeCloseTo(r.shaft_kn + r.base_kn, 9);
  });

  test('open-ended Di 0.95 m, Dr 0.5: unplugged (Di >= 2.0 (Dr - 0.3) = 0.4), base = Ar qc, Ar = 1 - 0.95^2', () => {
    const r = ok({ ...uniform(), ...PILE, inner_diameter_m: 0.95, relative_density: 0.5 }).result;
    expect(r.plugged).toBe(false);
    expect(r.base_kn).toBeCloseTo(((1 - 0.95 ** 2) * 10000 * Math.PI) / 4, 9);
    expect(r.equivalent_radius_m).toBeCloseTo(Math.sqrt(0.25 - 0.475 ** 2), 12);
    expect(Math.abs(r.shaft_kn / handShaft(10000, 1, 0.95, 20, 29) - 1)).toBeLessThan(1e-4);
  });

  test('open-ended Di 0.3 m, Dr 0.8, qc 20 MPa: plugged (0.3 < 1.0 and 0.3 < 0.083 x 200 x 0.036 = 0.598), base max(0.5 - 0.25 log, 0.15, Ar) = Ar = 0.91', () => {
    const r = ok({ ...uniform(20000), ...PILE, inner_diameter_m: 0.3, relative_density: 0.8 }).result;
    expect(r.plugged).toBe(true);
    expect(0.5 - 0.25 * LOG_D).toBeLessThan(0.15);
    expect(r.base_kn).toBeCloseTo((0.91 * 20000 * Math.PI) / 4, 8);
  });

  test.each([
    ['density', uniform(20000, 21, 21), 0.53, 0.50, 20, 0.55, 2810.85],
    ['mean CPT resistance', uniform(25000, 0.1, 13.2), 0.80, 0.747, 12, 0.80, 4817.69],
  ])('equality at the %s limit leaves only the annular base', (_, profile, d, inner, length, dr, total) => {
    const pile = { ...profile, ...PILE, outer_diameter_m: d, penetration_m: length, relative_density: dr };
    const at = diameter => ok({ ...pile, inner_diameter_m: diameter }).result;
    const r = at(inner);
    expect(r.plugged).toBe(false);
    expect(r.base_kn).toBeCloseTo(profile.qc_kpa[0] * Math.PI * (d ** 2 - inner ** 2) / 4, 8);
    expect(r.total_kn).toBeCloseTo(total, 2);
    expect(at(inner - 1e-10).plugged).toBe(true);
    expect(at(inner + 1e-10).plugged).toBe(false);
  });

  test('the listed and assumed angle is the constant-volume pile-sand angle and excludes peak friction', () => {
    const list = server().post({ jsonrpc: '2.0', id: 1, method: 'tools/list' }).json.result.tools;
    const angle = list.find(t => t.name === tool.name).inputSchema.properties.delta_f_deg;
    const reply = ok({ ...uniform(10000, 22, 22), ...PILE });
    for (const text of [angle.title, reply.assumptions.join(' ')]) {
      expect(text).toMatch(/constant-volume pile-sand interface.*exclude peak/i);
    }
    expect(reply.result.total_kn).toBeCloseTo(5959.04, 2);
  });

  test('tension, open-ended: a = 0.9, b = 0.8, no base', () => {
    const t = ok({ ...uniform(), ...PILE, inner_diameter_m: 0.95, relative_density: 0.5, load_direction: 'tension' });
    expect(t.result.base_kn).toBe(0);
    expect(Math.abs(t.result.shaft_kn / handShaft(10000, 1, 0.95, 20, 29, 0.9, 0.8) - 1)).toBeLessThan(1e-4);
    expect(t.warnings.join(' ')).toMatch(/no base resistance/);
  });

  test('an open-ended pile without relative_density is refused', () => {
    const res = out({ ...uniform(), ...PILE, inner_diameter_m: 0.95 });
    expect(res.isError).toBe(true);
    expect(res.content[0].text).toMatch(/relative_density is required/);
  });

  test('a CPT that stops above L + 1.5 D is refused', () => {
    const res = out({ ...uniform(10000, 0.5, 21), ...PILE });
    expect(res.isError).toBe(true);
    expect(res.content[0].text).toMatch(/CPT ends at 21 m, above L \+ 1.5 D = 21.5 m/);
  });
});
