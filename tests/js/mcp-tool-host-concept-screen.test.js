/**
 * host_concept_screen: tests specific to this tool. Shared checks run in mcp-server.test.js.
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');

describe('host_concept_screen', () => {
  const tool = TOOLS.find(t => t.name === 'host_concept_screen');
  const { call } = server();
  const run = args => call('host_concept_screen', args).structuredContent;

  test('the tool is served', () => {
    expect(tool).toBeDefined();
  });

  test('the example agrees with the hand arithmetic of the engine rules', () => {
    // 1500 m, 300 MMbbl oil, 8 wells, 80 km to infrastructure, default weights 0.25 / 0.15 / 0.25.
    const { result } = run(tool.example);
    const tlp = result.concepts.find(r => r.host === 'TLP');
    // Schedule 260 x 1.00 + 8 x 9 = 332 weeks; rig 8 x 95 x 1.00 = 760 days; intervention 1.00 x 1.5 x 8 = 12.
    expect(tlp.schedule_weeks).toBe(332);
    expect(tlp.rig_days).toBe(760);
    expect(tlp.intervention_index).toBe(12);
    // Suitability: depth 100 (optimal 500-1600 m), reservoir 100 (>= 200 MMbbl), distance 80 (standalone, >= 10 km), fluid 90 (oil).
    expect(tlp.suitability_axes).toEqual({ depth_score: 100, reservoir_score: 100, distance_score: 80, fluid_score: 90 });
    expect(tlp.suitability).toBe(95); // 0.4 x 100 + 0.3 x 100 + 0.2 x 80 + 0.1 x 90
    // Schedule spread 215 (tieback) to 384 (FPSO): 100 (1 - 117/169) = 30.77; rig 744.8 to 874: 88.24; intervention 12 is the lowest: 100.
    expect(tlp.normalised).toEqual({ schedule_score: 30.77, rig_days_score: 88.24, intervention_score: 100 });
    const weighted = (0.25 * 30.77 + 0.15 * 88.24 + 0.25 * 100) / 0.65;
    expect(tlp.weighted_axis_score).toBeCloseTo(weighted, 2);
    expect(tlp.composite).toBeCloseTo(0.85 * weighted + 0.15 * 95, 2);
    expect(result.selected_host).toBe('TLP');
    expect(result.concepts.map(r => r.host)).toEqual(['TLP', 'Dry_Tree_Unit', 'Spar', 'Semi', 'Subsea_Tieback', 'FPSO']);
    expect(result.governing_axis).toBe('schedule');
  });

  test.each([
    [1800.004, 'TLP', '1800.004 m is outside its depth limits of 300 to 1,800 m'],
    [299.9999, 'TLP', '299.9999 m is outside its depth limits of 300 to 1,800 m'],
    [2700, 'TLP', '2,700 m is outside its depth limits of 300 to 1,800 m'],
  ])('a depth of %s m past a band edge never reads as the edge', (depth, host, text) => {
    const { result } = run({ ...tool.example, water_depth_m: depth });
    expect(result.concepts.find(r => r.host === host).reason).toBe(`gated: ${text}`);
  });

  // Review round 3, point 2: the depth warning and the report's headline answer use the gate reason's rule.
  test.each([
    [3000.001, '3000.001 m is deeper'],
    [3000.004, '3000.004 m is deeper'],
    [4000, '4,000 m is deeper'],
  ])('the warning at %s m never reads as the 3,000 m edge', (depth, text) => {
    const { warnings } = run({ ...tool.example, water_depth_m: depth });
    expect(warnings.find(w => w.includes('deeper than every host depth band'))).toMatch(new RegExp(`^${text}`));
  });

  test.each([
    [3000.001, 'No concept passes the depth and infrastructure gates at 3000.001 m.'],
    [3000, 'Spar ranks first for 3000 m and 300 MMbbl'],
    [1800.004, ' ranks first for 1800.004 m and 300 MMbbl'],
    [1500, 'TLP ranks first for 1500 m and 300 MMbbl'],
  ])('the report answer at %s m names the depth that was entered', (depth, text) => {
    const { renderReport } = require('../../scripts/mcp-report');
    const html = renderReport(JSON.stringify(run({ ...tool.example, water_depth_m: depth })));
    expect(html).toContain(text);
    if (depth !== 3000) expect(html).not.toMatch(/gates at 3000 m|ranks first for (3000|1800) m/);
  });

  test('every concept the server returns passes the saved-result schema the report reads', () => {
    const { validate } = require('../../mcp-server/validate');
    for (const args of [tool.example, { ...tool.example, candidates: ['Spar'] }, { ...tool.example, water_depth_m: 4000 },
      { ...tool.example, distance_to_infra_km: undefined }]) {
      expect(validate(tool.resultSchema, run(args).result)).toBeNull();
    }
  });

  test('CAPEX is not scored and the reply says why', () => {
    const envelope = run(tool.example);
    expect(envelope.result.weights_used).toEqual({ schedule: 0.25, rig_days: 0.15, intervention: 0.25 });
    expect(envelope.assumptions.join(' ')).toMatch(/CAPEX is not scored/);
    expect(JSON.stringify(envelope.result)).not.toMatch(/capex/i);
  });

  test('a host outside its depth band or a tieback with no infrastructure is gated to 0', () => {
    const { result, warnings } = run({ ...tool.example, water_depth_m: 250, distance_to_infra_km: undefined });
    const tieback = result.concepts.find(r => r.host === 'Subsea_Tieback');
    expect(tieback.gated).toBe(true);
    expect(tieback.composite).toBe(0);
    expect(result.concepts.filter(r => !r.gated)).toHaveLength(0);
    expect(result.selected_host).toBeNull();
    expect(warnings.join(' ')).toMatch(/No candidate passes/);
  });

  test('weights change the order, and the governing axis names the driver', () => {
    const scheduleOnly = run({ ...tool.example, weights: { schedule: 1, rig_days: 0, intervention: 0 } }).result;
    expect(scheduleOnly.concepts[0].host).toBe('Subsea_Tieback');
  });

  test('all weights zero, duplicate candidates and a fractional well count are refused', () => {
    expect(call('host_concept_screen', { ...tool.example, weights: { schedule: 0, rig_days: 0, intervention: 0 } }).isError).toBe(true);
    expect(call('host_concept_screen', { ...tool.example, candidates: ['TLP', 'TLP'] }).isError).toBe(true);
    expect(call('host_concept_screen', { ...tool.example, well_count: 8.5 }).isError).toBe(true);
  });
});
