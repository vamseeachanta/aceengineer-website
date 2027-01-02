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

  test('the method and tool page cite the AAPG section without an unverified revision year', () => {
    const source = 'AAPG Wiki, Reserves estimation, Volumetric estimation';
    const { method } = server().call('resource_volumetrics', CONSTANT).structuredContent;
    expect(method.description).toContain(`(${source})`);
    expect(tool().catalog.page.basis).toBe(`${source}, as implemented by worldenergydata`);
  });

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
    // The CPython reference called random.gauss(0, 1) here, which takes two random() values (its Box-Muller step).
    // The tool never calls gauss; two random() calls advance the stream the same way before uniform.
    r7.random();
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
    expect(env.assumptions.join(' ')).toMatch(/P90 is the volume equalled or exceeded with 90 % probability/);
    expect(env.result.percentile_convention).toBe('equalled or exceeded: P90 <= P50 <= P10');
    expect(env.validity_range.join(' ')).toMatch(/not a reserves or resources classification/i);
    expect(tool().portedPackage).toBe('worldenergydata');
  });

  test('refuses every seed outside 0 to 2^32 - 1 exactly, and other non-integers', () => {
    // validate.js treats a value within 1e-9 relative of a limit as at the limit; 1e-9 x 4294967295 = 4.29, so
    // 4294967296 to 4294967299 passed the schema, and seed >>> 0 wrapped 4294967296 to seed 0 (#849 round 2).
    const { call } = server();
    // A plain-number text is read as that number by coerce.js for every tool, so '4294967296' is the same refusal.
    const refused = [4294967296, 4294967299, 4294967300, 2 ** 53, -1, 1.5, true, null, NaN, Infinity, [42], {},
      '4294967296', 'NaN', '0x10', '42 seeds', '', '1,000'];
    for (const seed of refused) {
      const r = call('resource_volumetrics', { ...CONSTANT, seed });
      expect([String(seed), r.isError]).toEqual([String(seed), true]);
    }
    expect(call('resource_volumetrics', { ...CONSTANT, seed: 4294967296 }).content[0].text)
      .toMatch(/seed: must be at most 4294967295/);
    for (const draws of [20001, 20000.5, 99, 99.99999999, true, null, '20001', '1e4 draws']) {
      expect([String(draws), call('resource_volumetrics', { ...CONSTANT, draws }).isError]).toEqual([String(draws), true]);
    }
    const top = call('resource_volumetrics', { ...CONSTANT, seed: 4294967295, draws: 20000 });
    expect(top.isError).toBeFalsy();
    expect(top.structuredContent.result.seed).toBe(4294967295);
    expect(call('resource_volumetrics', { ...CONSTANT, seed: 0, draws: 100 }).isError).toBeFalsy();
    expect(call('resource_volumetrics', { ...CONSTANT, seed: '42' }).structuredContent.result.seed).toBe(42);
    expect(() => require('../../mcp-server/tools/resource-volumetrics').pythonRandom(4294967296)).toThrow(RangeError);
  });

  test('holds every range value to its schema limits exactly: no negative volume just past a limit', () => {
    // validate.js counts a value within 1e-9 relative of a limit as at the limit. A water saturation of
    // 1.0000000000000002 or 1.0000000005 then passed, and 1 - Sw < 0 gave a negative oil volume (#849 round 3).
    // The engine refuses it: compute_ooip raises ValueError('water_saturation must be a fraction in [0, 1]').
    const { call } = server();
    const past = {
      area_acres: [10000000.005, -1e-300], net_pay_ft: [10000.000005, -1e-300], porosity: [1.0000000000000002, -1e-300],
      water_saturation: [1.0000000000000002, 1.0000000005, -1e-300], oil_fvf_rb_per_stb: [10.000000005, 0],
      recovery_factor: [1.0000000000000002, 1.0000000005, -1e-300],
    };
    for (const [name, values] of Object.entries(past)) {
      for (const v of values) {
        for (const arg of [[v], [v, v], [v, v, v]]) {
          const r = call('resource_volumetrics', { ...CONSTANT, [name]: arg });
          expect([name, arg, r.isError]).toEqual([name, arg, true]);
        }
      }
    }
    expect(call('resource_volumetrics', { ...CONSTANT, water_saturation: [1.0000000000000002] }).content[0].text)
      .toMatch(/water_saturation: each value must be from 0 to 1, received 1\.0000000000000002/);
    expect(call('resource_volumetrics', { ...CONSTANT, oil_fvf_rb_per_stb: [1, 10.000000005] }).content[0].text)
      .toMatch(/oil_fvf_rb_per_stb: each value must be greater than 0 and at most 10, received 10\.000000005/);
    // The limits themselves stay accepted. Sw = 1 gives zero; 7758 x 1000 x 50 x 0.2 x 0.7 / 10 = 5,430,600 STB.
    const full = call('resource_volumetrics', { ...CONSTANT, water_saturation: [1] }).structuredContent.result;
    expect(full.oil_in_place_stb.p50_stb).toBe(0);
    const bo = call('resource_volumetrics', { ...CONSTANT, oil_fvf_rb_per_stb: [10] }).structuredContent.result;
    expect(bo.oil_in_place_stb.p50_stb).toBeCloseTo(5430600, 6);
    for (const [name, v] of [['area_acres', 1e7], ['net_pay_ft', 1e4], ['porosity', 1], ['recovery_factor', 1],
      ['area_acres', 0], ['net_pay_ft', 0], ['porosity', 0], ['water_saturation', 0], ['recovery_factor', 0]]) {
      expect([name, v, call('resource_volumetrics', { ...CONSTANT, [name]: [v] }).isError === true]).toEqual([name, v, false]);
    }
  });

  test('warns when a volume is the same in every draw: equalled with probability 1, exceeded with 0', () => {
    // Only the recovery factor varies: every oil in place draw is 7758 x 1000 x 50 x 0.2 x 0.7 / 1.2 = 45,255,000 STB.
    const { call } = server();
    const env = call('resource_volumetrics', { ...CONSTANT, recovery_factor: [0.2, 0.4] }).structuredContent;
    for (const key of ['p90', 'p50', 'p10']) expect(env.result.oil_in_place_stb[`${key}_stb`]).toBeCloseTo(45255000, 6);
    const text = env.warnings.join(' ');
    expect(text).toMatch(/Oil in place is 45255000 STB in every draw/);
    expect(text).toMatch(/equalled with probability 1/);
    expect(text).not.toMatch(/Recoverable oil is .* in every draw/);
    expect(env.result.recoverable_stb.p90_stb).toBeLessThan(env.result.recoverable_stb.p10_stb);
    // Every input fixed: both volumes are deterministic.
    const fixed = call('resource_volumetrics', CONSTANT).structuredContent.warnings.join(' ');
    expect(fixed).toMatch(/Oil in place is 45255000 STB in every draw/);
    expect(fixed).toMatch(/Recoverable oil is 13576500 STB in every draw/);
    // Ranges on area too: no deterministic warning.
    const ranged = call('resource_volumetrics', { ...CONSTANT, area_acres: [800, 1000, 1500] }).structuredContent;
    expect(ranged.warnings.join(' ')).not.toMatch(/in every draw/);
  });
});
