/**
 * propagating_buckle: tests specific to this tool. Shared checks run in mcp-server.test.js and mcp-limits.test.js.
 */
const { server, toolNamed } = require('./mcp-tools/_helpers');

const call = args => server().call('propagating_buckle', args);
const resultOf = args => call(args).structuredContent.result;

// Issue #515: equality in API RP 1111 (2009) Eq. (18) is assumed. At utilisation 1,
// digitalmodel d39e97ad api_propagating_buckle_check gives arrestors_required True.
describe('propagating_buckle arrestor limit (issue #515)', () => {
  const PIPE = { outside_diameter_m: 0.3239, wall_thickness_m: 0.016195, smys_mpa: 450 };

  test('the issue case at exactly the arrestor limit flags arrestors', () => {
    const { result: r, assumptions } = call({ ...PIPE, water_depth_m: 648.1102352968627 }).structuredContent;
    expect(r.external_to_arrestor_limit_ratio).toBeCloseTo(1, 12);
    expect(r.depth_exceeds_arrestor_limit).toBe(true);
    expect(assumptions).toContainEqual(expect.stringMatching(/equality in Equation \(18\) is assumed/i));
  });

  test.each([
    [1 - 1e-6, false], [1 - 1e-10, true], [1, true], [1 + 1e-10, true], [1 + 1e-6, true],
  ])('depth = %d x the arrestor depth limit gives %s', (s, flagged) => {
    const limit = resultOf(PIPE).arrestor_water_depth_limit_m;
    expect(resultOf({ ...PIPE, water_depth_m: s * limit }).depth_exceeds_arrestor_limit).toBe(flagged);
  });

  test('the transition flag still passes at exactly the transition depth', () => {
    const transition = resultOf(PIPE).transition_water_depth_m;
    const r = resultOf({ ...PIPE, water_depth_m: transition });
    expect([r.depth_exceeds_arrestor_limit, r.depth_exceeds_transition]).toEqual([true, false]);
  });

  test('zero depth passes and the server reads plain numeric text as a number', () => {
    expect(resultOf({ ...PIPE, water_depth_m: 0 }).depth_exceeds_arrestor_limit).toBe(false);
    expect(resultOf({ ...PIPE, water_depth_m: '648' })).toEqual(resultOf({ ...PIPE, water_depth_m: 648 }));
  });

  test.each(['outside_diameter_m', 'wall_thickness_m', 'smys_mpa', 'water_depth_m', 'seawater_density_kg_m3'])(
    'compute refuses invalid values for %s before arithmetic', field => {
      const { compute } = toolNamed('propagating_buckle');
      for (const value of [true, false, null, NaN, Infinity, '648', '648 m', new Date(0), 'P1D', { re: 1, im: 2 }, [null]]) {
        expect(() => compute({ ...PIPE, [field]: value })).toThrow(field);
      }
    });

  test.each([
    ['NaN', NaN], ['Infinity', Infinity], ['true', true], ['malformed text', '648 m'], ['null', null], ['negative', -1],
  ])('water_depth_m %s is refused', (_label, value) => {
    const reply = call({ ...PIPE, water_depth_m: value });
    expect(reply.isError).toBe(true);
  });
});
