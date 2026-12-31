/**
 * cad_feature_feasibility_check: tests specific to this tool. Shared checks run in mcp-server.test.js.
 *
 * Comparators are the Protolabs guideline limits for sheet metal hole >= t, edge distance >= 3.175 mm above 0.9144 mm stock, flange >= 4 t (must),
 * tab width >= max(2 t, 3.2 mm); moulding ABS wall 0.045 to 0.140 in, draft >= 3 deg for a light texture,
 * rib 0.4 to 0.6 wall; machining hole depth <= 6 diameters, pocket depth <= 51 mm.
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

  test('light and heavy textures require 3 and 5 degrees respectively', () => {
    const drafts = (light, heavy) => ok({ process: 'injection_moulding', features: [
      { type: 'draft', texture: 'light', angle_deg: light }, { type: 'draft', texture: 'heavy', angle_deg: heavy },
    ] }).result;
    const r = drafts(2, 3.5);
    expect(r.feasible).toBe(false);
    expect(r.violations.map(v => [v.limit, v.severity])).toEqual([[3, 'error'], [5, 'error']]);
    expect(drafts(3, 5).violations).toEqual([]);
  });

  test('a flange and hole in one sheet must have the same stock thickness', () => {
    const r = ok({ process: 'sheet_metal', features: [
      { type: 'flange', thickness: 1, length: 8 }, { type: 'hole', thickness: 2, diameter: 4, edge_distance: 5 },
    ] }).result;
    expect(r.feasible).toBe(false);
    expect(rules(r)).toEqual([[1, 'stock_thickness_uniform', 'error']]);
    expect(r.violations[0]).toMatchObject({ value: 2, limit: 1 });
  });

  test('sheet stock must be within the inclusive 0.609 to 6.35 mm range', () => {
    const flange = thickness => ok({ process: 'sheet_metal', features: [{ type: 'flange', thickness, length: 40 }] }).result;
    expect(flange(8).feasible).toBe(false);
    expect(flange(8).violations[0]).toMatchObject({ value: 8, limit: 6.35, severity: 'error' });
    expect(flange(0.6).feasible).toBe(false);
    expect(flange(0.609).feasible).toBe(true);
    expect(flange(6.35).feasible).toBe(true);
  });

  test('milling a five-diameter hole can exceed the single-side reach', () => {
    const reply = ok({ process: 'machining', features: [
      { type: 'hole', diameter: 15, depth: 75 }, { type: 'hole', diameter: 15, depth: 50.8 },
    ] });
    expect(reply.result.violations).toEqual([expect.objectContaining({
      feature: 0, limit: 50.8, value: 75, severity: 'warning', source: expect.stringContaining('/cnc-milling/'),
    })]);
    expect(reply.warnings.join(' ')).toMatch(/both sides/);
  });

  test('ribs and bosses warn below 40% of the wall and pass at 40% and 60%', () => {
    const r = ok({ process: 'injection_moulding', features: [
      { type: 'rib', thickness: 0.75, wall_thickness: 3 }, { type: 'boss', thickness: 0.75, wall_thickness: 3 },
      { type: 'rib', thickness: 1.2, wall_thickness: 3 }, { type: 'boss', thickness: 1.8, wall_thickness: 3 },
    ] }).result;
    expect(rules(r)).toEqual([[0, 'rib_ratio_min', 'warning'], [1, 'boss_ratio_min', 'warning']]);
    expect(r.violations.map(v => [v.value, v.limit])).toEqual([[0.25, 0.4], [0.25, 0.4]]);
    expect(r.feasible).toBe(true);
  });

  test('the 0.036 inch edge-distance threshold includes 0.9144 mm', () => {
    const hole = (thickness, edge_distance) => ok({ process: 'sheet_metal', features: [
      { type: 'hole', thickness, diameter: 2, edge_distance },
    ] }).result.violations;
    expect(hole(0.9144, 2)).toEqual([]);
    expect(hole(0.9144, 1.5748)).toEqual([]);
    expect(hole(0.9144, 1.574)[0].limit).toBeCloseTo(1.5748, 12);
    expect(hole(0.9145, 2)[0].limit).toBe(3.175);
  });

  test('an inherited property name is an unchecked material', () => {
    const r = ok({ process: 'injection_moulding', features: [{ type: 'wall', thickness: 2, material: 'constructor' }] });
    expect(r.result.not_checked).toEqual(["feature 0: no wall range held for 'constructor'"]);
  });

  test('machining checks hole aspect ratio independently of reach and pocket depth', () => {
    const r = ok({ process: 'machining', features: [
      { type: 'hole', diameter: 10, depth: 70 }, { type: 'pocket', depth: 60 }, { type: 'hole', diameter: 10, depth: 60 },
    ] }).result;
    expect(rules(r)).toEqual([[0, 'hole_depth_ratio_max', 'warning'], [0, 'hole_depth_max', 'warning'],
      [1, 'feature_depth_max', 'warning'], [2, 'hole_depth_max', 'warning']]);
  });

  test('a feature type outside the process and a missing field are refused', () => {
    expect(out({ process: 'machining', features: [{ type: 'flange', length: 5, thickness: 1 }] }).isError).toBe(true);
    expect(out({ process: 'sheet_metal', features: [{ type: 'flange', length: 5 }] }).content[0].text).toMatch(/needs thickness/);
  });
});
