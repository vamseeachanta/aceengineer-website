/**
 * pile_axial_capacity_sand_cpt: tests specific to this tool. Shared checks run in mcp-server.test.js.
 *
 * Comparators are Lehane et al. (2020) Tables 4 and 5 written by hand, as in
 * tests/geotechnical/test_pile_axial_cpt_7316.py of digitalmodel:
 * closed-ended pile in uniform sand, shaft = pi D tan 29 [qc/44 (D + D((L/D)^0.6 - 1)/0.6)
 * + 0.1 qc^0.67 10^0.33 (dCPT/D) L^1.33/1.33], base = (0.12 + 0.38) qc pi D^2 / 4.
 * No expected value is read from the tool or the digitalmodel port.
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');

const grid = (step, bottom) => Array.from({ length: Math.round(bottom / step) + 1 }, (_, i) => (i * step * 1000) / 1000);
const uniform = (step, bottom = 21.5) => {
  const depth = grid(step, bottom);
  return { depth_m: depth, qc_kpa: depth.map(() => 10000), sigma_v_kpa: depth.map(z => 10 * z) };
};
const PILE = { outer_diameter_m: 1, inner_diameter_m: 0, penetration_m: 20 };
const TAN29 = Math.tan((29 * Math.PI) / 180);

describe('pile_axial_capacity_sand_cpt', () => {
  const tool = TOOLS.find(t => t.name === 'pile_axial_capacity_sand_cpt');
  const { call } = server();
  const out = args => call('pile_axial_capacity_sand_cpt', args);
  const ok = args => out(args).structuredContent;

  test('the tool is listed and ports the digitalmodel function', () => {
    expect(tool).toBeDefined();
    expect(tool.portedFrom).toEqual(['digitalmodel.geotechnical.pile_axial_cpt.unified_axial_capacity']);
  });

  test('closed-ended pile in uniform sand: shaft matches the closed-form integral, base (0.12 + 0.38) qc pi D^2 / 4', () => {
    const r = ok({ ...uniform(0.1), ...PILE }).result;
    const closed = Math.PI * TAN29 * ((10000 / 44) * (1 + (20 ** 0.6 - 1) / 0.6)
      + (0.1 * 10000 ** 0.67 * 10 ** 0.33 * 0.0357 * 20 ** 1.33) / 1.33);
    expect(closed).toBeCloseTo(3973.54, 2);
    expect(Math.abs(r.shaft_kn / closed - 1)).toBeLessThan(1e-4);
    expect(r.base_kn).toBeCloseTo((0.5 * 10000 * Math.PI) / 4, 9);
    expect(r.qp_kpa).toBeCloseTo(10000, 9);
    expect([r.plug_length_ratio, r.effective_area_ratio]).toEqual([0, 1]);
  });

  // Closed-form integrals above. For qc = 500 z, integrate z times the
  // friction taper either side of L - D, and the dilation term linear in z.
  test.each([
    ['two points', uniform(21.5), PILE, 3973.54234, 7900.53316],
    ['two points in tension', uniform(21.5), { ...PILE, load_direction: 'tension' }, 2980.15676, 2980.15676],
    ['six points', uniform(3, 15), { ...PILE, outer_diameter_m: 0.4, penetration_m: 12 }, 900.36119, 1528.67972],
    ['rising qc', { ...uniform(5, 25), qc_kpa: grid(5, 25).map(z => 500 * z) }, PILE, 2397.27730, 6324.26812],
  ])('sparse CPT with %s matches the shaft and total integrals', (_, profile, pile, shaft, total) => {
    const r = ok({ ...profile, ...pile }).result;
    expect(r.shaft_kn).toBeCloseTo(shaft, 2);
    expect(r.total_kn).toBeCloseTo(total, 2);
  });

  test('compression requires the full base window, including the boundary at the mudline', () => {
    const shallow = { ...uniform(1, 5), qc_kpa: grid(1, 5).map(z => 2000 * z),
      ...PILE, outer_diameter_m: 2, penetration_m: 2 };
    const res = out(shallow);
    expect(res.isError).toBe(true);
    expect(res.content[0].text).toMatch(/penetration_m.*1\.5 D/);
    expect(ok({ ...shallow, outer_diameter_m: 0.4, penetration_m: 0.6 }).result.qp_kpa).toBeCloseTo(1200, 9);

    const t = ok({ ...shallow, load_direction: 'tension' });
    expect(t.result.qp_kpa).toBe(5000);
    expect(t.result.base_kn).toBe(0);
    expect(t.result.total_kn).toBe(t.result.shaft_kn);
    expect(t.warnings.join(' ')).toMatch(/qp.*partial.*mudline.*Do not use it for base resistance/);
  });

  test('tension: no base and ft/fc = 0.75 on the shaft', () => {
    const c = ok({ ...uniform(0.5), ...PILE }).result;
    const t = ok({ ...uniform(0.5), ...PILE, load_direction: 'tension' });
    expect(t.result.base_kn).toBe(0);
    expect(t.result.shaft_kn / c.shaft_kn).toBeCloseTo(0.75, 12);
    expect(t.warnings.join(' ')).toMatch(/no base resistance/);
  });

  test('open-ended 1 m pile, Di 0.95 m: PLR = tanh(0.3 (0.95/0.0357)^0.5) = 0.913383, Are = 0.175672', () => {
    const r = ok({ ...uniform(0.5), ...PILE, inner_diameter_m: 0.95 }).result;
    expect(r.plug_length_ratio).toBeCloseTo(0.913383, 6);
    expect(r.effective_area_ratio).toBeCloseTo(0.175672, 5);
  });

  test('qp is the mean qc within 1.5 D of the tip: qc = 1000 + 500 z gives qc at the tip, 11 000 kPa', () => {
    const depth = Array.from({ length: 43 }, (_, i) => (i * 7) / 10);
    const r = ok({ depth_m: depth, qc_kpa: depth.map(z => 1000 + 500 * z), sigma_v_kpa: depth.map(z => 10 * z),
      ...PILE, inner_diameter_m: 0.95 }).result;
    expect(r.qp_kpa).toBeCloseTo(11000, 8);
  });

  test('a CPT that stops above L + 1.5 D is refused', () => {
    const res = out({ ...uniform(0.5, 21), ...PILE });
    expect(res.isError).toBe(true);
    expect(res.content[0].text).toMatch(/CPT ends at 21 m, above L \+ 1.5 D = 21.5 m/);
  });
});
