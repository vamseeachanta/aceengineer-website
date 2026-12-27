/**
 * cad_feature_feasibility_check: tests specific to this tool. Shared checks run in mcp-server.test.js.
 *
 * Comparators are the Protolabs guideline limits as digitalmodel tests/specialized/manufacturing/test_dfm_check_8063.py
 * states them: sheet metal hole >= t, edge distance >= 3.175 mm above 0.914 mm stock, flange >= 4 t (must),
 * tab width >= max(2 t, 3.2 mm); moulding ABS wall 0.045 to 0.140 in, draft >= 3 deg for a light texture,
 * rib <= 0.6 wall; machining hole depth <= 6 diameters, pocket depth <= 51 mm.
 * No expected value is read from the tool or the digitalmodel port.
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');

describe('cad_feature_feasibility_check', () => {
  const tool = TOOLS.find(t => t.name === 'cad_feature_feasibility_check');
  const { call } = server();
  const out = args => call('cad_feature_feasibility_check', args);
  const ok = args => out(args).structuredContent;
  const rules = r => r.violations.map(v => [v.feature, v.rule, v.severity]);

  test('the tool is listed and ports the digitalmodel function', () => {
    expect(tool).toBeDefined();
    expect(tool.portedFrom).toEqual(['digitalmodel.specialized.manufacturing.dfm_check.cad_feature_feasibility_check']);
  });

  test('sheet metal: a hole below t warns, a flange below 4 t is an error, the tab passes', () => {
    const r = ok(tool.example).result;
    expect(rules(r)).toEqual([[0, 'hole_diameter_min', 'warning'], [1, 'flange_length_min', 'error']]);
    expect(r.violations[1].limit).toBeCloseTo(6.0, 12);
    expect(r.feasible).toBe(false);
  });

  test('injection moulding: ABS wall under 0.045 in, light-texture draft under 3 deg, rib over 0.6 wall; PEEK not held', () => {
    const r = ok({ process: 'injection_moulding', features: [
      { type: 'wall', thickness: 1.0, material: 'ABS' },
      { type: 'draft', angle_deg: 1.0, texture: 'light' },
      { type: 'rib', thickness: 2.0, wall_thickness: 3.0 },
      { type: 'wall', thickness: 2.0, material: 'PEEK' },
    ] }).result;
    expect(rules(r)).toEqual([[0, 'wall_thickness_min', 'warning'], [1, 'draft_angle_min', 'error'], [2, 'rib_ratio_max', 'warning']]);
    expect(r.violations[0].limit).toBeCloseTo(0.045 * 25.4, 12);
    expect(r.not_checked).toEqual(["feature 3: no wall range held for 'PEEK'"]);
    expect(r.feasible).toBe(false);
  });

  const mould = feature => ok({ process: 'injection_moulding', features: [feature] }).result;

  test.each([['light', 1, 3], ['heavy', 4, 5]])('%s texture requires its minimum draft', (texture, angle, limit) => {
    const draft = angle_deg => mould({ type: 'draft', texture, angle_deg });
    expect(draft(angle)).toMatchObject({ feasible: false, violations: [{ severity: 'error', limit }] });
    expect(draft(limit)).toMatchObject({ feasible: true, violations: [] });
  });

  test('the chart name and short name for long-fiber reinforced plastics use the same range', () => {
    const wall = material => mould({ type: 'wall', thickness: 1, material });
    const r = wall('Long-fiber reinforced plastics');
    expect(r).toEqual(wall('long-fiber reinforced'));
    expect(r.violations[0].limit).toBeCloseTo(1.905, 12);
  });

  test('an inherited property is an unknown plastic', () => {
    const r = mould({ type: 'wall', thickness: 2, material: 'constructor' });
    expect(r.not_checked).toEqual(["feature 0: no wall range held for 'constructor'"]);
    expect(r.violations).toEqual([]);
  });

  test('machining: a 7-diameter hole and a 60 mm pocket warn; a value on the limit passes', () => {
    const r = ok({ process: 'machining', features: [
      { type: 'hole', diameter: 10, depth: 70 }, { type: 'pocket', depth: 60 }, { type: 'hole', diameter: 10, depth: 60 },
    ] }).result;
    expect(rules(r)).toEqual([[0, 'hole_depth_ratio_max', 'warning'], [1, 'feature_depth_max', 'warning']]);
  });

  test('a feature type outside the process and a missing field are refused', () => {
    expect(out({ process: 'machining', features: [{ type: 'flange', length: 5, thickness: 1 }] }).isError).toBe(true);
    expect(out({ process: 'sheet_metal', features: [{ type: 'flange', length: 5 }] }).content[0].text).toMatch(/needs thickness/);
  });
});
