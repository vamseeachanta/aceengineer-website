/**
 * mudmat_bearing_capacity: tests specific to this tool. Shared checks run in mcp-server.test.js.
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');

describe('mudmat_bearing_capacity', () => {
  test('mudmat_bearing_capacity agrees with hand calculations and the limits of sliding', () => {
    const { example } = TOOLS.find(t => t.name === 'mudmat_bearing_capacity');
    const at = args => server().call('mudmat_bearing_capacity', args).structuredContent;
    const { moment_knm: _moment, horizontal_load_kn: _horizontal, ...centred } = example;
    // Surface mat: (2 + pi) x 10 kPa x (1 + 0.2 x 4 / 8) x 32 m2.
    const surface = { ...centred, embedment_depth_m: 0 };
    expect(at(surface).result.vertical_capacity_kn).toBeCloseTo((2 + Math.PI) * 10 * 1.1 * 32, 9);
    // At H = su A' the inclination factor is 0.5. Any larger load slides.
    const limit = at({ ...surface, horizontal_load_kn: 320 });
    expect(limit.result.vertical_capacity_kn).toBeCloseTo((2 + Math.PI) * 10 * 1.1 * 16, 9);
    expect(limit.result.sliding_utilisation).toBe(1);
    expect(limit.warnings).toEqual([]);
    const sliding = at({ ...surface, horizontal_load_kn: 320.1 });
    expect(sliding.result).toMatchObject({ vertical_capacity_kn: 0, bearing_utilisation: null, governing_check: 'sliding' });
    expect(sliding.warnings.join(' ')).toMatch(/base slides/);
  });

  test('mudmat_bearing_capacity states that it applies no safety factor and warns outside the depth range', () => {
    const tool = TOOLS.find(t => t.name === 'mudmat_bearing_capacity');
    const envelope = server().call(tool.name, tool.example).structuredContent;
    expect(envelope.method.citations[0]).toMatchObject({ code_id: 'dnv-rp-c212', revision: null });
    // #555 after-merge read, CHANGES 2: the factor forms are digitalmodel's, not checked against the 1970 paper.
    expect(envelope.method.citations[0].note).not.toMatch(/factors are the Brinch Hansen \(1970\) forms/);
    expect(envelope.method.citations[0].note).toMatch(/attributed there to Brinch Hansen \(1970\); not checked against the bulletin/);
    expect(envelope.validity_range.join(' ')).toMatch(/unfactored.*not an acceptance/);
    const deep = server().call(tool.name, { ...tool.example, embedment_depth_m: 4 }).structuredContent;
    expect(deep.warnings.join(' ')).toMatch(/embedment exceeds/);
    expect(() => tool.compute({ ...tool.example, vertical_load_kn: NaN })).toThrow(/numeric range|eccentricity/);
  });
});
