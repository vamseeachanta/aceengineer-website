/**
 * package_thermal_resistance_stack: tests specific to this tool. Shared checks run in mcp-server.test.js.
 *
 * Comparators are written by hand from R = t / (k A) (Fundamentals of Heat and Mass Transfer, 7th ed., ch. 3),
 * as in tests/thermal/test_package_thermal_8060.py of digitalmodel. No expected value is read from the tool.
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');

// 0.5 mm, k 100, 100 mm2: 0.0005 / (100 x 1e-4) = 0.05 K/W; 0.05 mm, k 5, 100 mm2: 0.00005 / (5 x 1e-4) = 0.1 K/W.
const TWO_LAYER = [
  { name: 'die', thickness_mm: 0.5, conductivity_w_mk: 100, area_mm2: 100 },
  { name: 'TIM', thickness_mm: 0.05, conductivity_w_mk: 5, area_mm2: 100 },
];
const CASE = { die_power_w: 100, layer_stack: TWO_LAYER, sink_rth_k_w: 0.5, ambient_temp_c: 25, tj_limit_c: 105 };

describe('package_thermal_resistance_stack', () => {
  const tool = TOOLS.find(t => t.name === 'package_thermal_resistance_stack');
  const { call } = server();
  const ok = args => call('package_thermal_resistance_stack', args).structuredContent;

  test('the tool is listed, ports the digitalmodel screen and its example is the two-layer stack', () => {
    expect(tool).toBeDefined();
    expect(tool.example).toEqual(CASE);
    expect(tool.portedFrom).toEqual(['digitalmodel.thermal.package_thermal.package_thermal_resistance_stack']);
  });

  test('two layers and a 0.5 K/W sink: theta-JC 0.15, theta-JA 0.65 K/W, Tj = 25 + 100 x 0.65 = 90 degC', () => {
    const r = ok(CASE).result;
    expect(r.layers[0].resistance_k_w).toBeCloseTo(0.05, 14);
    expect(r.layers[1].resistance_k_w).toBeCloseTo(0.1, 14);
    expect(r.theta_jc_k_w).toBeCloseTo(0.15, 14);
    expect(r.theta_ca_k_w).toBeCloseTo(0.5, 14);
    expect(r.theta_ja_k_w).toBeCloseTo(0.65, 14);
    expect(r.junction_temp_c).toBeCloseTo(90, 12);
    expect(r.margin_k).toBeCloseTo(15, 12);
    expect(r.status).toBe('within limit');
    expect(r.dominant.name).toBe('sink to ambient');
    expect(r.layers[1].temperature_rise_k).toBeCloseTo(10, 12);
    const shares = r.layers.reduce((s, x) => s + x.fraction_of_theta_ja, 0) + r.sink.fraction_of_theta_ja;
    expect(shares).toBeCloseTo(1, 14);
  });

  test('a case-side layer and a convection sink: 0.0625 + 1 / (500 x 0.01) = 0.2625 K/W, Tj 117.5 degC', () => {
    const stack = [...TWO_LAYER, { name: 'TIM2', thickness_mm: 0.1, conductivity_w_mk: 4, area_mm2: 400, segment: 'case_to_sink' }];
    const out = ok({ die_power_w: 200, layer_stack: stack, sink_h_w_m2k: 500, sink_area_mm2: 10000,
      ambient_temp_c: 35, tj_limit_c: 100 });
    const r = out.result;
    expect(r.theta_jc_k_w).toBeCloseTo(0.15, 14);
    expect(r.theta_ca_k_w).toBeCloseTo(0.2625, 14);
    expect(r.sink.resistance_k_w).toBeCloseTo(0.2, 14);
    expect(r.junction_temp_c).toBeCloseTo(35 + 200 * 0.4125, 11);
    expect(r.margin_k).toBeCloseTo(100 - 117.5, 11);
    expect(r.status).toBe('exceeds limit');
    expect(out.warnings.join(' ')).toMatch(/junction temperature 117\.500 degC exceeds the limit 100\.000 degC/);
  });

  test('spreading is reported as not established when include_spreading is off (the default)', () => {
    const out = ok(CASE);
    expect(out.result.not_established).toContain('spreading resistance');
    expect(out.warnings.join(' ')).toMatch(/spreading resistance is not established/);
    expect(out.result.layers[1]).not.toHaveProperty('spreading_resistance_k_w');
    expect(ok({ ...CASE, include_spreading: false }).result).toEqual(out.result);
  });

  // Lee, Song, Au and Moran (1995) average spreading resistance, worked by hand in digitalmodel
  // tests/thermal/test_package_spreading_8060.py: die 100 mm2 into a 400 mm2 lid (1 mm, k 400) on a 0.5 K/W sink.
  // eps = 0.5, tau = 0.088623, h = 1 / (0.5 x 4e-4) = 5000 W/(m2 K), Bi = 0.141047, lam = 4.269972,
  // Phi = 2.565995, R_sp = 0.5 x 0.5^1.5 x 2.565995 / (400 x 0.01) = 0.113402 K/W.
  const DIE = { name: 'die', thickness_mm: 0.5, conductivity_w_mk: 100, area_mm2: 100 };
  const LID = { name: 'lid', thickness_mm: 1, conductivity_w_mk: 400, area_mm2: 400 };
  const SPREAD = { die_power_w: 100, layer_stack: [DIE, LID], sink_rth_k_w: 0.5, ambient_temp_c: 25,
    tj_limit_c: 105, include_spreading: true };

  test('include_spreading: a 100 mm2 die into a 400 mm2 lid adds 0.113402 K/W (Lee et al. 1995 by hand)', () => {
    const out = ok(SPREAD);
    const r = out.result;
    expect(r.layers[0].spreading_resistance_k_w).toBe(0);
    expect(r.layers[1].spreading_resistance_k_w).toBeCloseTo(0.113402, 6);
    expect(r.layers[1].conduction_resistance_k_w).toBeCloseTo(0.00625, 14);
    expect(r.layers[1].resistance_k_w).toBeCloseTo(0.00625 + r.layers[1].spreading_resistance_k_w, 14);
    expect(r.theta_jc_k_w).toBeCloseTo(0.05 + 0.00625 + 0.113402, 6);
    expect(r.junction_temp_c).toBeCloseTo(25 + 100 * r.theta_ja_k_w, 11);
    expect(r.not_established).not.toContain('spreading resistance');
    expect(r.not_established).toContain('spreading from an off-centre source');
    expect(out.warnings.join(' ')).not.toMatch(/spreading resistance is not established/);
    expect(JSON.stringify(out)).toMatch(/S\. Lee, S\. Song, V\. Au, K\. P\. Moran/);
  });

  test('include_spreading: the far-face film uses the later layers plus the sink (0.0625 + 0.5 K/W)', () => {
    const tim2 = { name: 'TIM2', thickness_mm: 0.1, conductivity_w_mk: 4, area_mm2: 400, segment: 'case_to_sink' };
    const r = ok({ ...SPREAD, layer_stack: [DIE, LID, tim2] }).result;
    // Same Lee et al. steps with R_down = 0.5625 K/W: h = 1 / (0.5625 x 4e-4) = 4444.444 W/(m2 K).
    const a = Math.sqrt(100e-6 / Math.PI);
    const b = Math.sqrt(400e-6 / Math.PI);
    const eps = a / b;
    const bi = (1 / (0.5625 * 400e-6)) * b / 400;
    const lam = Math.PI + 1 / (Math.sqrt(Math.PI) * eps);
    const th = Math.tanh(lam * (1e-3 / b));
    const phi = (th + lam / bi) / (1 + (lam / bi) * th);
    const hand = (0.5 * (1 - eps) ** 1.5 * phi) / (Math.sqrt(Math.PI) * 400 * a);
    expect(r.layers[1].spreading_resistance_k_w).toBeCloseTo(hand, 12);
    expect(r.layers[2].spreading_resistance_k_w).toBe(0);
  });

  test('include_spreading: equal areas to rel 1e-9 add nothing; a narrower layer is refused', () => {
    const r = ok({ ...SPREAD, layer_stack: [{ ...DIE, area_mm2: 0.1 * 3 }, { ...LID, area_mm2: 0.3 }] }).result;
    expect(r.layers[1].spreading_resistance_k_w).toBe(0);
    const refused = call('package_thermal_resistance_stack', { ...SPREAD, layer_stack: [DIE, { ...LID, area_mm2: 50 }] });
    expect(refused.isError).toBe(true);
    expect(JSON.stringify(refused.content)).toMatch(/narrower than the layer below it/);
  });

  test('include_spreading must be a boolean', () => {
    for (const flag of [1, 'yes', null]) {
      const out = call('package_thermal_resistance_stack', { ...SPREAD, include_spreading: flag });
      expect(out.isError).toBe(true);
    }
  });
});
