/**
 * fire_water_demand_screen: tests specific to this tool. Shared checks run in mcp-server.test.js.
 *
 * Comparators are the table values digitalmodel thermal/fire_water_demand_screen.py holds (#8046), with their
 * locators: NFPA 13-2019 Figure 19.3.3.1.1 design points and curve ends, NFPA 13-2019 Table 19.3.3.1.2 hose
 * allowance and duration, UFC 3-600-01 Tables 9-3 and 9-4 (values only). Each expected flow, duration and volume
 * below is worked by hand from those values (density x area, plus hose, times duration), not read from the tool.
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');

const GAL_TO_M3 = 3.785411784e-3;

describe('fire_water_demand_screen', () => {
  const tool = TOOLS.find(t => t.name === 'fire_water_demand_screen');
  const { call } = server();
  const run = args => call('fire_water_demand_screen', args);
  const ok = args => run(args).structuredContent;
  const refusal = args => {
    const reply = run(args);
    expect(reply.isError).toBe(true);
    return reply.content.map(c => c.text).join(' ');
  };

  test('the tool is listed, ported from fire_water_demand_screen, with an Ordinary Hazard Group 1 hall', () => {
    expect(tool).toBeDefined();
    expect(tool.example).toEqual({ hazard_class: 'ordinary_1' });
    expect(tool.portedFrom).toEqual(['digitalmodel.thermal.fire_water_demand_screen.fire_water_demand_screen']);
  });

  test('OH1 wet at the NFPA 13 design point: 0.15 x 1,500 = 225 gpm, + 250 hose = 475 gpm, 90 min, 42,750 gal', () => {
    const r = ok({ hazard_class: 'ordinary_1' }).result;
    expect(r.density_gpm_ft2).toBe(0.15);
    expect(r.design_area_ft2).toBe(1500);
    expect(r.sprinkler_flow_gpm).toBeCloseTo(225, 10);
    expect(r.hose_allowance_gpm).toBe(250);
    expect(r.total_flow_gpm).toBeCloseTo(475, 10);
    expect(r.duration_min).toBe(90);
    expect(r.tank_volume_gal).toBeCloseTo(42750, 8);
    expect(r.tank_volume_m3).toBeCloseTo(42750 * GAL_TO_M3, 8);
    expect(r.total_flow_m3_h).toBeCloseTo(475 * GAL_TO_M3 * 60, 8);
    expect(r.base_of_riser_pressure_psi).toBeNull();
  });

  test('supervised and monitored takes the lower duration: OH1 60 min, 475 x 60 = 28,500 gal', () => {
    const r = ok({ hazard_class: 'ordinary_1', supervised_monitored: true }).result;
    expect(r.duration_min).toBe(60);
    expect(r.tank_volume_gal).toBeCloseTo(28500, 8);
  });

  test('a point on the light curve: 2,000 ft2 gives 0.10 - 0.03 x 500/1,500 = 0.09; overage 1.1; tank for sprinklers only', () => {
    const envelope = ok({ hazard_class: 'light', design_area_ft2: 2000, overage_factor: 1.1, hose_from_tank: false });
    const r = envelope.result;
    expect(r.density_gpm_ft2).toBeCloseTo(0.09, 12);
    expect(r.sprinkler_flow_gpm).toBeCloseTo(0.09 * 2000 * 1.1, 10);
    expect(r.total_flow_gpm).toBeCloseTo(198 + 100, 10);
    expect(r.duration_min).toBe(30);
    expect(r.tank_volume_gal).toBeCloseTo(198 * 30, 8);
    expect(envelope.warnings.join(' ')).toMatch(/Tank serves sprinklers only/);
  });

  test('dry pipe and double interlock raise the area 30 %: EH1 4,000 ft2 gives 0.24 over 5,200 ft2, 120 min', () => {
    const dry = ok({ hazard_class: 'ordinary_2', system_type: 'dry' }).result;
    expect(dry.design_area_ft2).toBeCloseTo(1950, 10);
    expect(dry.sprinkler_flow_gpm).toBeCloseTo(390, 10);
    const r = ok({ hazard_class: 'extra_1', system_type: 'preaction_double', design_area_ft2: 4000 }).result;
    expect(r.density_gpm_ft2).toBeCloseTo(0.24, 12);
    expect(r.design_area_ft2).toBeCloseTo(5200, 10);
    expect(r.total_flow_gpm).toBeCloseTo(0.24 * 5200 + 500, 10);
    expect(r.duration_min).toBe(120);
    expect(r.tank_volume_gal).toBeCloseTo((0.24 * 5200 + 500) * 120, 6);
  });

  test('UFC 3-600-01: ordinary wet, 20 ft ceiling, 0.2 x 2,500 + 250 for 60 min; extra deluge at 50 ft, 0.5 x 4,000 + 500 for 90 min', () => {
    const r = ok({ hazard_class: 'ordinary_1', criteria: 'ufc_3_600_01', ceiling_height_ft: 20 }).result;
    expect([r.density_gpm_ft2, r.design_area_ft2, r.hose_allowance_gpm, r.duration_min]).toEqual([0.2, 2500, 250, 60]);
    expect(r.tank_volume_gal).toBeCloseTo(45000, 8);
    const e = ok({ hazard_class: 'extra_2', criteria: 'ufc_3_600_01', ceiling_height_ft: 50, system_type: 'deluge' }).result;
    expect([e.density_gpm_ft2, e.design_area_ft2, e.hose_allowance_gpm, e.duration_min]).toEqual([0.5, 4000, 500, 90]);
    expect(e.tank_volume_gal).toBeCloseTo(225000, 6);
  });

  test('remote sprinkler and feed path: (19.5/5.6)^2 psi at the sprinkler, Hazen-Williams over 310 ft, 0.433 x 20 ft', () => {
    const r = ok({
      hazard_class: 'ordinary_1', sprinkler_k: 5.6, sprinkler_coverage_ft2: 130, path_length_ft: 250,
      path_equivalent_length_ft: 60, path_diameter_in: 4.026, path_c_factor: 120, path_elevation_ft: 20,
    }).result;
    const pEnd = (19.5 / 5.6) ** 2;
    const friction = 4.52 * Math.pow(225, 1.85) / (Math.pow(120, 1.85) * Math.pow(4.026, 4.87)) * 310;
    expect(r.end_sprinkler_flow_gpm).toBeCloseTo(19.5, 10);
    expect(r.end_sprinkler_pressure_psi).toBeCloseTo(pEnd, 10);
    expect(r.friction_loss_psi).toBeCloseTo(friction, 10);
    expect(r.elevation_psi).toBeCloseTo(8.66, 10);
    expect(r.base_of_riser_pressure_psi).toBeCloseTo(pEnd + friction + 8.66, 10);
  });

  test('the engine flags reach the caller: hazard class set by NFPA 75, no overage, value status', () => {
    const envelope = ok({ hazard_class: 'ordinary_1' });
    expect(envelope.warnings.join(' ')).toMatch(/no hydraulic overage/);
    const assumptions = envelope.assumptions.join(' ');
    expect(assumptions).toMatch(/set by NFPA 75/);
    expect(assumptions).toMatch(/density_area: confirmed/);
    expect(envelope.method.references.join(' ')).toMatch(/NFPA 13-2019 Table 19\.3\.3\.1\.2/);
  });

  test('inputs the engine refuses are refused', () => {
    expect(refusal({ hazard_class: 'ordinary_1', design_area_ft2: 1000 })).toMatch(/outside the ordinary_1 curve 1500-4000 ft2/);
    expect(refusal({ hazard_class: 'light', criteria: 'ufc_3_600_01' })).toMatch(/ceiling_height_ft: required/);
    expect(refusal({ hazard_class: 'light', criteria: 'ufc_3_600_01', ceiling_height_ft: 20, design_area_ft2: 2000 }))
      .toMatch(/fixed by UFC Table 9-3/);
    expect(refusal({ hazard_class: 'light', criteria: 'ufc_3_600_01', ceiling_height_ft: 61 })).toMatch(/ceiling_height_ft/);
    expect(refusal({ hazard_class: 'light', sprinkler_k: 5.6 })).toMatch(/together/);
    expect(refusal({ hazard_class: 'light', path_length_ft: 100, path_diameter_in: 2, path_c_factor: 120 }))
      .toMatch(/needs sprinkler_k/);
    expect(refusal({ hazard_class: 'light', sprinkler_k: 5.6, sprinkler_coverage_ft2: 100, path_length_ft: 100 }))
      .toMatch(/path_diameter_in: required/);
    expect(refusal({ hazard_class: 'light', overage_factor: 0.9 })).toMatch(/overage_factor/);
    expect(refusal({ hazard_class: 'office' })).toMatch(/hazard_class/);
  });
});
