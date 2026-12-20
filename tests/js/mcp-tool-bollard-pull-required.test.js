/**
 * bollard_pull_required: tests specific to this tool. Shared checks run in mcp-server.test.js.
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');

describe('bollard_pull_required', () => {
  test('local gravity acts on wave drift while one tonne-force stays 9806.65 N', () => {
    const { result } = server().call('bollard_pull_required', {
      gravity_m_s2: 9.7, wind_parts: [{ area_m2: 100, shape_coefficient: 1, height_coefficient: 1 }],
      wind_speed_m_s: 10, current_speed_m_s: 2, bow_area_m2: 10, drag_coefficient: 1,
      beam_m: 8, hs_m: 1, reflection_coefficient: 1, tug_efficiency: 0.8,
    }).structuredContent;
    expect(result.wind_force_tf).toBeCloseTo(6100 / 9806.65, 12);
    expect(result.current_force_tf).toBeCloseTo(20500 / 9806.65, 12);
    expect(result.wave_drift_force_tf).toBeCloseTo(9942.5 / 9806.65, 12);
    expect(result.required_bollard_pull_tf).toBeCloseTo(36542.5 / (9806.65 * 0.8), 12);
  });

  test('bollard_pull_required sums the loads, divides by the efficiency and warns when wind has no area', () => {
    const tool = TOOLS.find(t => t.name === 'bollard_pull_required');
    const { call } = server();
    const { result, warnings } = call(tool.name, tool.example).structuredContent;
    expect(result.wind_force_tf + result.current_force_tf + result.wave_drift_force_tf).toBeCloseTo(result.tow_force_tf, 12);
    expect(result.required_bollard_pull_tf * 0.8).toBeCloseTo(result.tow_force_tf, 12);
    expect(warnings).toEqual([]);
    const noArea = call(tool.name, { ...tool.example, wind_parts: [] }).structuredContent;
    expect(noArea.result.wind_force_tf).toBe(0);
    expect(noArea.warnings.join(' ')).toMatch(/no wind area/);
    expect(() => tool.compute({ ...tool.example, hs_m: NaN })).toThrow(/numeric range/);
  });
});
