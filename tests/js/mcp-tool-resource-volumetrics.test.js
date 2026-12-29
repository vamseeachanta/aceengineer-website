/**
 * resource_volumetrics: tests specific to this tool. Shared checks run in mcp-server.test.js.
 * Expected values are hand arithmetic, CPython 3.12 random.Random output and the worldenergydata engine on
 * main (worldenergydata.reservoir.resource_estimation.run_resource_estimation), never the tool.
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');

const CONSTANT = {
  area_acres: [1000],
  net_pay_ft: [50],
  porosity: [0.2],
  water_saturation: [0.3],
  oil_fvf_rb_per_stb: [1.2],
  recovery_factor: [0.3],
};

describe('resource_volumetrics', () => {
  const tool = () => TOOLS.find(t => t.name === 'resource_volumetrics');

  test('single values give the closed form at every percentile', () => {
    // OOIP = 7758 x 1000 x 50 x 0.2 x (1 - 0.3) / 1.2 = 45,255,000 STB; EUR = 0.3 x OOIP = 13,576,500 STB.
    const r = server().call('resource_volumetrics', CONSTANT).structuredContent.result;
    for (const key of ['p90', 'p50', 'p10', 'mean']) {
      expect(r.oil_in_place_stb[`${key}_stb`]).toBeCloseTo(45255000, 6);
      expect(r.recoverable_stb[`${key}_stb`]).toBeCloseTo(13576500, 6);
    }
    expect(r.draws).toBe(10000);
    expect(r.seed).toBe(42);
  });

  test('draws the same numbers as CPython random.Random', () => {
    const { pythonRandom } = require('../../mcp-server/tools/resource-volumetrics');
    // CPython 3.12: random.Random(42).random() x 3.
    const r42 = pythonRandom(42);
    expect([r42.random(), r42.random(), r42.random()])
      .toEqual([0.6394267984578837, 0.025010755222666936, 0.27502931836911926]);
    // random.Random(7): triangular(1, 3, 2), then uniform(2, 5).
    const r7 = pythonRandom(7);
    expect(r7.triangular(1, 3, 2)).toBe(1.8047766955288433);
    r7.random(); // gauss in CPython draws two values; here it stands for them in the stream
    r7.random();
    expect(r7.uniform(2, 5)).toBe(2.2173088600026283);
    expect(pythonRandom(4294967295).random()).toBe(0.6353574441341173);
  });

  test('ranges match the worldenergydata engine and P90 is the low value', () => {
    // run_resource_estimation(triangular area, thickness and porosity, Sw 0.3, Bo 1.2, uniform RF 0.2 to 0.4),
    // 10,000 iterations, seed 42, on worldenergydata main 942a0d7.
    const r = server().call('resource_volumetrics', {
      area_acres: [800, 1000, 1500],
      net_pay_ft: [30, 50, 70],
      porosity: [0.15, 0.2, 0.25],
      water_saturation: [0.3],
      oil_fvf_rb_per_stb: [1.2],
      recovery_factor: [0.2, 0.4],
    }).structuredContent.result;
    expect(r.recoverable_stb.p90_stb).toBeCloseTo(9497728.342367869, 4);
    expect(r.recoverable_stb.p50_stb).toBeCloseTo(14376298.251544494, 4);
    expect(r.recoverable_stb.p10_stb).toBeCloseTo(21278921.360220514, 4);
    expect(r.recoverable_stb.mean_stb).toBeCloseTo(14970810.884206159, 4);
    expect(r.recoverable_stb.p90_stb).toBeLessThan(r.recoverable_stb.p10_stb);
  });

  test('refuses a range out of order by name, and states the convention', () => {
    const { call } = server();
    const bad = call('resource_volumetrics', { ...CONSTANT, porosity: [0.25, 0.2, 0.3] });
    expect(bad.isError).toBe(true);
    expect(bad.content[0].text).toMatch(/porosity: low, most likely and high must be in order/);
    const env = call('resource_volumetrics', CONSTANT).structuredContent;
    expect(env.assumptions.join(' ')).toMatch(/P90 is the volume exceeded with 90 % probability/);
    expect(env.validity_range.join(' ')).toMatch(/not a reserves or resources classification/i);
    expect(tool().portedPackage).toBe('worldenergydata');
  });
});
