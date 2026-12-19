/**
 * towline_load: tests specific to this tool. Shared checks run in mcp-server.test.js.
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');

describe('towline_load', () => {
  test('towline_load follows DNV-ST-N001 Table 11-18 and checks a chosen line only when one is given', () => {
    const tool = TOOLS.find(t => t.name === 'towline_load');
    const { call } = server();
    // Bollard pull, area, towline and bridle leg [t], as in digitalmodel test_towing.py.
    for (const [bp, area, towline, leg] of [
      [30, 'other', 90, 112.5], [40, 'other', 120, 150], [60, 'other', 160, 200], [70, 'other', 175, 215],
      [100, 'other', 200, 240], [120, 'other', 240, 280], [30, 'benign', 60, 75], [70, 'benign', 140, 175],
    ]) {
      const { result, warnings } = call(tool.name, { continuous_bollard_pull_t: bp, towing_area: area }).structuredContent;
      expect(result.required_towline_mbl_t).toBeCloseTo(towline, 9);
      expect(result.required_bridle_leg_ulc_t).toBeCloseTo(leg, 9);
      expect(result.towline_strong_enough).toBeNull();
      expect(result.towline_utilisation).toBeNull();
      expect(warnings).toEqual([]);
    }
    const weak = call(tool.name, { continuous_bollard_pull_t: 30, towing_area: 'other', selected_mbl_t: 60 }).structuredContent;
    expect(weak.result).toMatchObject({ towline_strong_enough: false, towline_utilisation: 1.5 });
    expect(weak.warnings).toEqual([expect.stringMatching(/weaker than the required/)]);
    expect(weak.validity_range.join(' ')).toMatch(/outside ice.*11\.13\.4\.7/);
    expect(() => tool.compute({ ...tool.example, continuous_bollard_pull_t: NaN })).toThrow(/numeric range/);
  });
});
