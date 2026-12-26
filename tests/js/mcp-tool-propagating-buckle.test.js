/**
 * propagating_buckle: tests specific to this tool. Shared checks run in mcp-server.test.js and mcp-limits.test.js.
 */
const { server, toolNamed } = require('./mcp-tools/_helpers');

const call = args => server().call('propagating_buckle', args);
const resultOf = args => call(args).structuredContent.result;

// Issue #515: API RP 1111 (2009) Eq. (18) reads p_o - p_i >= 0.80 p_p, equality included, and digitalmodel
// api_propagating_buckle_check gives arrestors_required True at utilisation 1. The flag must be true at the limit.
describe('propagating_buckle arrestor limit (issue #515)', () => {
  const PIPE = { outside_diameter_m: 0.3239, wall_thickness_m: 0.016195, smys_mpa: 450 };

  test('the issue case at exactly the arrestor limit flags arrestors', () => {
    const r = resultOf({ ...PIPE, water_depth_m: 648.1102352968627 });
    expect(r.external_to_arrestor_limit_ratio).toBeCloseTo(1, 12);
    expect(r.depth_exceeds_arrestor_limit).toBe(true);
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

  test('zero depth passes and a NaN depth in compute is refused', () => {
    expect(resultOf({ ...PIPE, water_depth_m: 0 }).depth_exceeds_arrestor_limit).toBe(false);
    const { compute } = toolNamed('propagating_buckle');
    expect(() => compute({ ...PIPE, water_depth_m: NaN })).toThrow(/numeric range/);
  });

  test.each([
    ['NaN', NaN], ['Infinity', Infinity], ['true', true], ['numeric string', '648'], ['null', null], ['negative', -1],
  ])('water_depth_m %s is refused', (_label, value) => {
    const reply = call({ ...PIPE, water_depth_m: value });
    expect(reply.isError).toBe(true);
  });
});
