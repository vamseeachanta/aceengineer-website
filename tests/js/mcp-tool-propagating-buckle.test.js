/**
 * propagating_buckle: tests specific to this tool. Shared checks run in mcp-server.test.js.
 */
const { server } = require('./mcp-tools/_helpers');

// X65, 12.75 in OD, 0.5 in wall: p_p = 24 x 448.16 x (0.0127 / 0.32385)^2.4 = 4.5284 MPa, transition depth
// 4.5284e6 / (1025 x 9.81) = 450.36 m, arrestor limit 0.80 p_p at 360.28 m (hand check of the golden case).
const pipe = { outside_diameter_m: 0.32385, wall_thickness_m: 0.0127, smys_mpa: 448.16 };
const PROPAGATES = 'The external pressure exceeds the propagating buckle pressure: a buckle, once started, will run along the pipe '
  + 'at this depth. Buckle arrestors or a thicker wall are the usual answers.';

describe('propagating_buckle', () => {
  const run = depth => {
    const reply = server().call('propagating_buckle', { ...pipe, water_depth_m: depth });
    expect(reply.isError).toBe(false);
    return reply.structuredContent;
  };

  // Simulated test after PR #925: at 1,500 m beyond the transition depth the tool gave no warning.
  test('beyond the transition depth the reply warns that a buckle would run along the pipe', () => {
    const deep = run(600);
    expect(deep.result.transition_water_depth_m).toBeCloseTo(450.355, 2);
    expect(deep.result.depth_exceeds_transition).toBe(true);
    expect(deep.warnings).toContain(PROPAGATES);
  });

  test('above the transition depth there is no such warning; between the limits the arrestor warning stands', () => {
    expect(run(200).warnings).toEqual([]);
    const between = run(400);
    expect(between.result.depth_exceeds_arrestor_limit).toBe(true);
    expect(between.result.depth_exceeds_transition).toBe(false);
    expect(between.warnings).not.toContain(PROPAGATES);
    expect(between.warnings).toEqual([expect.stringMatching(/above the arrestor depth limit \(0\.80 p_p\)/)]);
  });
});
