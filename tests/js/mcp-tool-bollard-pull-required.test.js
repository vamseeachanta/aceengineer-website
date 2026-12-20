/**
 * bollard_pull_required: tests specific to this tool. Shared checks run in mcp-server.test.js.
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');

describe('bollard_pull_required', () => {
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
