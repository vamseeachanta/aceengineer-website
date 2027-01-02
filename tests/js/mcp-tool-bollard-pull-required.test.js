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
    expect(result.wind_force_tf).toBeCloseTo(6110 / 9806.65, 12);
    expect(result.current_force_tf).toBeCloseTo(20500 / 9806.65, 12);
    expect(result.wave_drift_force_tf).toBeCloseTo(9942.5 / 9806.65, 12);
    expect(result.required_bollard_pull_tf).toBeCloseTo(36552.5 / (9806.65 * 0.8), 12);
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

  // Issue #511: local gravity scales the wave drift in kN only; a tonne-force is 9.80665 kN whatever
  // the local gravity. Hand values: drift = 1.025 g B (R Hs)^2 / 8 / 9.80665 (DNV-RP-H103 (2011)
  // 7.2.6.4), current = 0.5 x 1.025 x Cd S V^2 / 9.80665, as digitalmodel required_bollard_pull.
  const still = { wind_parts: [], wind_speed_m_s: 0, current_speed_m_s: 0, bow_area_m2: 200, drag_coefficient: 1,
    beam_m: 40, hs_m: 0, reflection_coefficient: 0.88, tug_efficiency: 1, gravity_m_s2: 9.78 };

  test('zero coefficients identify each omitted exposed part even when another part takes wind', () => {
    const { call } = server();
    const part = { area_m2: 250, shape_coefficient: 1, height_coefficient: 1 };
    const wind_parts = [{ ...part, height_coefficient: 0 }, { ...part, area_m2: 50 }, { ...part, shape_coefficient: 0 }];
    const args = { ...still, wind_speed_m_s: 20, tug_efficiency: 0.8, wind_parts };
    const { result, warnings } = call('bollard_pull_required', args).structuredContent;
    expect(result.wind_force_tf).toBeGreaterThan(0);
    expect(warnings.join(' ')).toContain('wind_parts[0].height_coefficient');
    expect(warnings.join(' ')).toContain('wind_parts[2].shape_coefficient');
    expect(warnings.join(' ')).not.toContain('wind_parts[1]');
    const omitted = call('bollard_pull_required', { ...args, wind_parts: [wind_parts[0]] }).structuredContent;
    expect(omitted.warnings.join(' ')).not.toMatch(/no wind area/);
  });

  test.each(['bow_area_m2', 'drag_coefficient'])('positive current and zero %s require confirmation', field => {
    const { call } = server();
    const args = { ...still, current_speed_m_s: 2, bow_area_m2: 120, drag_coefficient: 0.8, beam_m: 30, tug_efficiency: 0.75 };
    const { result, warnings } = call('bollard_pull_required', { ...args, [field]: 0 }).structuredContent;
    expect(result.required_bollard_pull_tf).toBe(0);
    expect(warnings.join(' ')).toContain(field);
    expect(warnings.join(' ')).toMatch(/confirm .*current load/i);
    expect(call('bollard_pull_required', args).structuredContent.result.required_bollard_pull_tf).toBeCloseTo(26.75735, 5);
    expect(call('bollard_pull_required', { ...still, [field]: 0 }).structuredContent.warnings).toEqual([]);
  });

  test('efficiency depends on the tug and sea state without a fixed size trend', () => {
    const { assumptions } = server().call('bollard_pull_required', { ...still, hs_m: 3 }).structuredContent;
    expect(assumptions.join(' ')).toMatch(/efficiency .*depends on tug characteristics and sea state/i);
  });

  test('a small current triggers a unit check without prescribing a slack-water speed', () => {
    const { warnings } = server().call('bollard_pull_required', { ...still, current_speed_m_s: 0.005 }).structuredContent;
    expect(warnings.join(' ')).toMatch(/Check the unit of current_speed_m_s/);
    expect(warnings.join(' ')).not.toMatch(/slack water still drifts|1 cm\/s/);
  });

  test('local gravity scales the wave drift', () => {
    const tool = TOOLS.find(t => t.name === 'bollard_pull_required');
    const { call } = server();
    const { result } = call(tool.name, { ...still, hs_m: 3, tug_efficiency: 0.75 }).structuredContent;
    const drift = 1.025 * 9.78 * 40 * (0.88 * 3) ** 2 / 8 / 9.80665;
    expect(result.wave_drift_force_tf).toBeCloseTo(drift, 10);
    expect(result.wave_drift_force_tf).toBeCloseTo(35.6221, 4);
    expect(result.required_bollard_pull_tf).toBeCloseTo(47.4962, 4);
  });

  test('local gravity leaves the current force in tonne-force unchanged', () => {
    const tool = TOOLS.find(t => t.name === 'bollard_pull_required');
    const { call } = server();
    const { result } = call(tool.name, { ...still, current_speed_m_s: 1.5 }).structuredContent;
    expect(result.current_force_tf).toBeCloseTo(0.5 * 1.025 * 200 * 1.5 ** 2 / 9.80665, 10);
    expect(result.current_force_tf).toBeCloseTo(23.5172, 4);
  });
});
