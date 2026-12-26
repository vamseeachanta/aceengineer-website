/**
 * equipment_pad_bearing_check: tests specific to this tool. Shared checks run in mcp-server.test.js.
 *
 * Comparators are written by hand from the statics of a rigid pad and the ASCE 7-16 ASD combinations
 * (2.4.1 (5) and (7); 12.4.2.3 (5) and (8)), with IBC 2021 Table 1806.2 values in psf converted at
 * 1 psf = 0.0478802589803 kPa. No expected value is read from the tool or the digitalmodel port.
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');

const PSF = 0.45359237 * 9.80665 / 0.3048 ** 2 / 1000;
const CASE = {
  equipment_weight_kn: 200, pad_length_m: 4, pad_width_m: 3, soil_class: 4, lateral_load: 'seismic',
  lateral_force_kn: 40, sds: 1.0, force_height_m: 1.5, pad_weight_kn: 72, anchor_spacing_m: 2,
};

describe('equipment_pad_bearing_check', () => {
  const tool = TOOLS.find(t => t.name === 'equipment_pad_bearing_check');
  const { call } = server();
  const ok = args => call('equipment_pad_bearing_check', args).structuredContent;

  test('the tool is listed, ports the digitalmodel function and its example is the class 4 sand pad', () => {
    expect(tool).toBeDefined();
    expect(tool.example).toEqual(CASE);
    expect(tool.portedFrom).toEqual(['digitalmodel.structural.equipment_support.equipment_pad_bearing_check']);
  });

  test('seismic example: trapezoidal bearing 31.09 kPa against 2000 psf, sliding 0.25 x 0.46 D against 0.7 Fp', () => {
    const r = ok(CASE).result;
    const pB = 1.14 * 272;
    const e = 42 / pB;
    expect(r.bearing_vertical_kn).toBeCloseTo(310.08, 10);
    expect(r.bearing_eccentricity_m).toBeCloseTo(e, 12);
    expect(r.bearing_q_max_kpa).toBeCloseTo(pB / 12 * (1 + 6 * e / 4), 10);
    expect(r.bearing_q_min_kpa).toBeCloseTo(pB / 12 * (1 - 6 * e / 4), 10);
    expect(r.bearing_allowable_kpa).toBeCloseTo(2000 * PSF, 10);
    expect(r.overturning_ratio).toBeCloseTo((0.46 * 272 * 2) / 42, 10);
    expect(r.sliding_resistance_kn).toBeCloseTo(0.25 * 0.46 * 272, 10);
    expect(r.sliding_demand_kn).toBeCloseTo(28, 12);
    expect(r.anchor_tension_per_side_kn).toBe(0); // 42 / 2 - 0.46 x 200 / 2 < 0
    expect(r.within_limits).toBe(true);
  });

  test('wind: anchor uplift M / d - 0.6 We / 2 = 72 / 1.5 - 45 = 3 kN', () => {
    const r = ok({
      equipment_weight_kn: 150, pad_length_m: 3, pad_width_m: 2.5, soil_allowable_bearing_kpa: 150, soil_class: 3,
      lateral_load: 'wind', lateral_force_kn: 60, force_height_m: 2, eccentricity_m: 0.2, pad_weight_kn: 50, anchor_spacing_m: 1.5,
    }).result;
    expect(r.overturning_moment_knm).toBeCloseTo(72, 12);
    expect(r.anchor_tension_per_side_kn).toBeCloseTo(3, 10);
    expect(r.bearing_allowable_source).toBe('user supplied');
    expect(r.overturning_combination).toBe('ASCE 7-16 2.4.1 (7): 0.6 D + 0.6 W');
  });

  test('class 5 clay: sliding resistance is cohesion x area capped at half the stability dead load (1806.3.2)', () => {
    const r = ok({
      equipment_weight_kn: 300, pad_length_m: 3, pad_width_m: 3, soil_class: 5, lateral_force_kn: 60, sds: 0.5,
      force_height_m: 1.2, pad_weight_kn: 54,
    }).result;
    const pS = (0.6 - 0.07) * 354;
    expect(r.sliding_resistance_kn).toBeCloseTo(Math.min(130 * PSF * 9, 0.5 * pS), 10);
    expect(r.soil_cohesion_kpa).toBeCloseTo(130 * PSF, 12);
  });

  test('a large overturning moment gives triangular contact over 3 (L / 2 - e) and fails all three', () => {
    const r = ok({
      equipment_weight_kn: 100, pad_length_m: 2, pad_width_m: 2, soil_class: 2, lateral_load: 'wind',
      lateral_force_kn: 80, force_height_m: 2.0,
    }).result;
    expect(r.bearing_full_contact).toBe(false);
    expect(r.bearing_contact_length_m).toBeCloseTo(3 * (1 - 0.96), 12);
    expect(r.bearing_q_max_kpa).toBeCloseTo(2 * 100 / (3 * 2 * (1 - 0.96)), 9);
    expect(r.overturning_ratio).toBeCloseTo(60 / 96, 12);
    expect(r.failed_checks).toEqual(['bearing', 'overturning', 'sliding']); // 833 kPa > 4000 psf; 0.35 x 60 = 21 kN < 48 kN
    expect(r.within_limits).toBe(false);
  });

  test('a resultant outside the pad gives no bearing pressure and fails bearing', () => {
    const out = ok({
      equipment_weight_kn: 50, pad_length_m: 2, pad_width_m: 2, soil_class: 1, lateral_load: 'wind',
      lateral_force_kn: 100, force_height_m: 3.0,
    });
    expect(out.result.bearing_q_max_kpa).toBeNull();
    expect(out.result.failed_checks).toContain('bearing');
    expect(out.warnings.join(' ')).toMatch(/outside the pad/);
  });

  test('without a soil class the sliding check is not established and the verdict is null', () => {
    const out = ok({
      equipment_weight_kn: 120, pad_length_m: 2.5, pad_width_m: 2, soil_allowable_bearing_kpa: 100,
      lateral_force_kn: 30, sds: 0.8, force_height_m: 1.0,
    });
    expect(out.result.not_established).toEqual(['sliding']);
    expect(out.result.within_limits).toBeNull();
  });
});
