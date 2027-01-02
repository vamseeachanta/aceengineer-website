/**
 * package_thermal_resistance_stack: tests specific to this tool. Shared checks run in mcp-server.test.js.
 *
 * Comparators are written by hand from R = t / (k A) (Fundamentals of Heat and Mass Transfer, 7th ed., ch. 3),
 * as in tests/thermal/test_package_thermal_8060.py of digitalmodel. No expected value is read from the tool.
 */
const { renderReport } = require('../../scripts/mcp-report');
const { server, TOOLS } = require('./mcp-tools/_helpers');

// 0.5 mm, k 100, 100 mm2: 0.0005 / (100 x 1e-4) = 0.05 K/W; 0.05 mm, k 5, 100 mm2: 0.00005 / (5 x 1e-4) = 0.1 K/W.
const TWO_LAYER = [
  { name: 'die', thickness_mm: 0.5, conductivity_w_mk: 100, area_mm2: 100 },
  { name: 'TIM', thickness_mm: 0.05, conductivity_w_mk: 5, area_mm2: 100 },
];
const CASE = { die_power_w: 100, layer_stack: TWO_LAYER, sink_rth_k_w: 0.5, ambient_temp_c: 25, tj_limit_c: 105 };
const ONE_LAYER = [{ thickness_mm: 0.05, conductivity_w_mk: 1, area_mm2: 100 }]; // 0.5 K/W

describe('package_thermal_resistance_stack', () => {
  const tool = TOOLS.find(t => t.name === 'package_thermal_resistance_stack');
  const { call } = server();
  const ok = args => call('package_thermal_resistance_stack', args).structuredContent;

  test('the tool is listed, ports the digitalmodel screen and its example is the two-layer stack', () => {
    expect(tool).toBeDefined();
    expect(tool.example).toEqual(CASE);
    expect(tool.portedFrom).toEqual(['digitalmodel.thermal.package_thermal.package_thermal_resistance_stack']);
  });

  test('the published thermal method makes no warpage claim', () => {
    expect(ok(CASE).method.description).not.toMatch(/warpage/i);
  });

  test.each(['ambient_temp_c', 'tj_limit_c'])('%s accepts absolute zero and refuses -320 degC', field => {
    const args = { ...CASE, die_power_w: 10, layer_stack: ONE_LAYER, tj_limit_c: -190 };
    expect(ok({ ...args, [field]: -273.15 }).result[field]).toBe(-273.15);
    const refused = call(tool.name, { ...args, [field]: -320 });
    expect(refused.isError).toBe(true);
    expect(refused.content[0].text).toContain(field);
  });

  test('25 + 100 x (0.5 + 0.2) = 95 degC is at the limit despite binary rounding', () => {
    const args = { ...CASE, layer_stack: ONE_LAYER, sink_rth_k_w: 0.2, tj_limit_c: 95 };
    const out = ok(args);
    expect(out.result.junction_temp_c).toBeCloseTo(95, 12);
    expect(out.result.status).toBe('within limit');
    expect(out.warnings.join(' ')).not.toMatch(/exceeds the limit/);
    const over = ok({ ...args, tj_limit_c: 94.999 });
    expect(over.result.status).toBe('exceeds limit');
    expect(over.warnings.join(' ')).toMatch(/exceeds the limit/);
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

  test('the printed results name this tool\'s quantities, not those of the pile or J-tube tools', () => {
    const html = renderReport(JSON.stringify(ok(CASE)));
    const results = html.slice(html.indexOf('<h2>Results</h2>'));
    const rows = [...results.matchAll(/<th scope="row">([^<]+)<\/th>/g)].map(m => m[1]);
    expect(html).not.toMatch(/Soil layers|Line section|Segment number|Plate thickness/);
    expect(rows).toEqual(expect.arrayContaining(
      ['Layers from the junction outward', 'Resistance element', 'Largest resistance element']));
  });

  test('spreading is reported as not established', () => {
    const out = ok(CASE);
    expect(out.result.not_established).toContain('spreading resistance');
    expect(out.warnings.join(' ')).toMatch(/spreading resistance is not established/);
  });
});
