/**
 * equipment_pad_bearing_check: tests specific to this tool. Shared checks run in mcp-server.test.js.
 *
 * Comparators are written by hand from the statics of a rigid pad and the ASCE 7-16 ASD combinations
 * (2.4.1 (5) and (7); 2.4.5 (8) and (10), increased and reduced D), with IBC 2021 Table 1806.2 values in psf converted at
 * 1 psf = 0.0478802589803 kPa. No expected value is read from the tool or the digitalmodel port.
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');

const PSF = 0.45359237 * 9.80665 / 0.3048 ** 2 / 1000;
const CASE = {
  equipment_weight_kn: 200, pad_length_m: 4, pad_width_m: 3, soil_class: 3, lateral_load: 'seismic',
  lateral_force_kn: 60, sds: 1.0, force_height_m: 1.5, pad_weight_kn: 72, anchor_spacing_m: 2,
};

describe('equipment_pad_bearing_check', () => {
  const tool = TOOLS.find(t => t.name === 'equipment_pad_bearing_check');
  const { call } = server();
  const ok = args => call('equipment_pad_bearing_check', args).structuredContent;

  test('the tool is listed, ports the digitalmodel function and its example is the class 3 gravel pad', () => {
    expect(tool).toBeDefined();
    expect(tool.example).toEqual(CASE);
    expect(tool.portedFrom).toEqual(['digitalmodel.structural.equipment_support.equipment_pad_bearing_check']);
  });

  test('the example force is at the ASCE 7-16 Eq. 13.3-3 floor 0.3 SDS Ip Wp (Ip = 1.0)', () => {
    expect(CASE.lateral_force_kn).toBeGreaterThanOrEqual(0.3 * CASE.sds * 1.0 * CASE.equipment_weight_kn);
  });

  test('seismic example: trapezoidal bearing 33.72 kPa against 3000 psf, sliding 0.35 x 0.46 D against 0.7 Fp', () => {
    const r = ok(CASE).result;
    const pB = 1.14 * 272;
    const e = 63 / pB;
    expect(r.bearing_vertical_kn).toBeCloseTo(310.08, 10);
    expect(r.bearing_eccentricity_m).toBeCloseTo(e, 12);
    expect(r.bearing_q_max_kpa).toBeCloseTo(pB / 12 * (1 + 6 * e / 4), 10);
    expect(r.bearing_q_min_kpa).toBeCloseTo(pB / 12 * (1 - 6 * e / 4), 10);
    expect(r.bearing_q_max_kpa).toBeCloseTo(33.715, 10);
    expect(r.bearing_combination).toBe('ASCE 7-16 2.4.5 (8), increased D: (1.0 + 0.14 SDS) D + 0.7 Eh');
    expect(r.bearing_allowable_kpa).toBeCloseTo(3000 * PSF, 10);
    expect(r.overturning_ratio).toBeCloseTo((0.46 * 272 * 2) / 63, 10);
    expect(r.sliding_resistance_kn).toBeCloseTo(0.35 * 0.46 * 272, 10);
    expect(r.sliding_demand_kn).toBeCloseTo(42, 12);
    expect(r.sliding_ratio).toBeCloseTo(43.792 / 42, 10);
    expect(r.anchor_tension_per_side_kn).toBe(0); // 63 / 2 - 0.46 x 200 / 2 < 0
    expect(r.within_limits).toBe(true);
  });

  test('ASCE 7-16 item numbers: seismic 2.4.5 (8) and (10), wind 2.4.1 (5) and (7), none from 12.4.2.3', () => {
    const out = ok(CASE);
    expect(out.result.overturning_combination).toBe('ASCE 7-16 2.4.5 (10), reduced D: (0.6 - 0.14 SDS) D + 0.7 Eh');
    expect(out.method.citations[0].section).toBe('2.4.1 combinations 5 and 7; 2.4.5 combinations 8 and 10 (ASD with seismic load effects); 12.4.2');
    expect(out.method.references[0]).toMatch(/^ASCE 7-16 2\.4\.5 \(8\) and \(10\) /);
    expect(JSON.stringify(out)).not.toMatch(/12\.4\.2\.3 \(\d|not cited|item numbers assumed/);
  });

  test('the listing says L is along the force, with pad_length_m sharing the plain [m] label', () => {
    expect(tool.listDescription).toMatch(/L along force/);
    expect(tool.listDescription).toContain('Pad-centered anchors');
    expect(tool.inputSchema.properties.pad_length_m.description).toBe('[m]');
  });

  test('seismic uplift can govern at increased D when the weight lies beyond the anchor lines', () => {
    // Lines at +/-0.75 m. M = 0.7 x 60 x 2 = 84 kN m, increased weight = 1.14 x 150 = 171 kN.
    const r = ok({ ...CASE, equipment_weight_kn: 150, force_height_m: 2, eccentricity_m: 1, anchor_spacing_m: 1.5 }).result;
    expect(r.anchor_tension_per_side_kn).toBeCloseTo((84 + 171 * 0.25) / 1.5, 10);
  });

  // Pad-centered lines at +/-0.75 m. At a +0.2 m offset, reduced weight adds 90 x 0.2 = 18 kN m.
  test.each([
    [60, 0.2, 15], // (72 + 18) / 1.5 - 45
    [50, 0.2, 7],  // (60 + 18) / 1.5 - 45
    [60, -0.2, 0], // (72 - 18) / 1.5 < 45
    [10, -1, 25],  // CG outside the lines. D alone lifts the opposite side by 150 x 0.25 / 1.5.
  ])('wind %i kN at offset %f m gives %f kN peak anchor uplift', (wind, offset, tension) => {
    const r = ok({
      equipment_weight_kn: 150, pad_length_m: 3, pad_width_m: 2.5, soil_allowable_bearing_kpa: 150, soil_class: 3,
      lateral_load: 'wind', lateral_force_kn: wind, force_height_m: 2, eccentricity_m: offset, pad_weight_kn: 50, anchor_spacing_m: 1.5,
    }).result;
    expect(r.overturning_moment_knm).toBeCloseTo(1.2 * wind, 12);
    expect(r.anchor_tension_per_side_kn).toBeCloseTo(tension, 10);
    expect(r.bearing_allowable_source).toBe('user supplied');
    expect(r.overturning_combination).toBe('ASCE 7-16 2.4.1 (7): 0.6 D + 0.6 W');
  });

  test('class 5 with opposing offset uses the area of the lower capped resistance', () => {
    const pad = {
      equipment_weight_kn: 100, pad_weight_kn: 20, pad_length_m: 3, pad_width_m: 2, soil_class: 5,
      lateral_load: 'wind', lateral_force_kn: 56, force_height_m: 0.9, eccentricity_m: -1.08,
    };
    // H = 33.6, M = 30.24. Reduced D gives e = 34.56 / 72 = 0.48, full contact capped at 36 kN.
    // D + 0.6W gives e = 77.76 / 120 = 0.648, area = 6 x (1.5 - 0.648) = 5.112 m2.
    const r = ok(pad).result;
    expect(r.sliding_contact_area_m2).toBeCloseTo(5.112, 12);
    expect(r.sliding_resistance_kn).toBeCloseTo(130 * PSF * 5.112, 10);
    expect(r.sliding_ratio).toBeCloseTo(130 * PSF * 5.112 / 33.6, 10);
    expect(r.failed_checks).toEqual(['sliding']);
    expect(r.within_limits).toBe(false);

    // Halving the loads preserves both areas. The reduced-D cap of 18 now governs over 30 kN.
    const capped = ok({ ...pad, equipment_weight_kn: 50, pad_weight_kn: 10, lateral_force_kn: 28 }).result;
    expect(capped.sliding_resistance_kn).toBeCloseTo(18, 12);
    expect(capped.sliding_contact_area_m2).toBe(6);
    expect(capped.within_limits).toBe(true);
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

  test('triangular contact over 3 (L / 2 - e): the reduced-D combination governs bearing', () => {
    // M = 0.6 x 60 x 2 = 72 kN m. D + 0.6 W: P = 100, e = 0.72, q = 200 / (6 x 0.78) = 42.7 kPa.
    // 0.6 D + 0.6 W: P = 60, e = 1.2 > L / 6, q = 120 / (6 x 0.3) = 66.7 kPa over 0.9 m.
    const r = ok({
      equipment_weight_kn: 100, pad_length_m: 3, pad_width_m: 2, soil_class: 2, lateral_load: 'wind',
      lateral_force_kn: 60, force_height_m: 2.0,
    }).result;
    expect(r.bearing_full_contact).toBe(false);
    expect(r.bearing_combination).toBe('ASCE 7-16 2.4.1 (7): 0.6 D + 0.6 W');
    expect(r.bearing_vertical_kn).toBeCloseTo(60, 12);
    expect(r.bearing_contact_length_m).toBeCloseTo(0.9, 12);
    expect(r.bearing_q_max_kpa).toBeCloseTo(120 / (6 * 0.3), 9);
    expect(r.overturning_ratio).toBeCloseTo(90 / 72, 12);
    expect(r.failed_checks).toEqual(['sliding']); // 0.35 x 60 = 21 kN < 36 kN
  });

  test('a large overturning moment puts the reduced-D resultant outside the pad and fails all three', () => {
    // M = 0.6 x 80 x 2 = 96 kN m; 0.6 D = 60 kN, e = 1.6 m >= L / 2 = 1 m: no bearing under that combination.
    const out = ok({
      equipment_weight_kn: 100, pad_length_m: 2, pad_width_m: 2, soil_class: 2, lateral_load: 'wind',
      lateral_force_kn: 80, force_height_m: 2.0,
    });
    const r = out.result;
    expect(r.bearing_q_max_kpa).toBeNull();
    expect(r.bearing_combination).toBe('ASCE 7-16 2.4.1 (7): 0.6 D + 0.6 W');
    expect(r.bearing_contact_length_m).toBe(0);
    expect(r.overturning_ratio).toBeCloseTo(60 / 96, 12);
    expect(r.failed_checks).toEqual(['bearing', 'overturning', 'sliding']); // 0.35 x 60 = 21 kN < 48 kN
    expect(r.within_limits).toBe(false);
    expect(out.warnings.join(' ')).toMatch(/outside the pad/);
  });

  test('second reader case: class 5 cohesion acts on the partial contact area only (sliding fails)', () => {
    // 0.6 D = 108 kN, M = 0.6 x 70 x 2.7 = 113.4 kN m, e = 1.05 m, contact 3 x 0.45 = 1.35 m, area 4.05 m2;
    // R = 130 psf x 4.05 = 25.21 kN (below 0.5 x 108) against H = 42 kN.
    const r = ok({
      equipment_weight_kn: 126, pad_weight_kn: 54, pad_length_m: 3, pad_width_m: 3, soil_class: 5,
      lateral_load: 'wind', lateral_force_kn: 70, force_height_m: 2.7,
    }).result;
    expect(r.sliding_contact_area_m2).toBeCloseTo(4.05, 12);
    expect(r.sliding_resistance_kn).toBeCloseTo(130 * PSF * 4.05, 10);
    expect(r.sliding_ratio).toBeCloseTo(130 * PSF * 4.05 / 42, 10);
    expect(r.failed_checks).toContain('sliding');
    expect(r.within_limits).toBe(false);
  });

  test('Codex case: 100 kN on 2 x 2 m class 5, 20 kN wind at 4 m: cohesion 7.47 kN against 12 kN', () => {
    // 0.6 D = 60, M = 48, e = 0.8, contact 3 x 0.2 = 0.6 m, area 1.2 m2.
    const r = ok({
      equipment_weight_kn: 100, pad_length_m: 2, pad_width_m: 2, soil_class: 5, soil_allowable_bearing_kpa: 200,
      lateral_load: 'wind', lateral_force_kn: 20, force_height_m: 4,
    }).result;
    expect(r.sliding_resistance_kn).toBeCloseTo(130 * PSF * 1.2, 10);
    expect(r.sliding_demand_kn).toBeCloseTo(12, 12);
    expect(r.within_limits).toBe(false);
  });

  test('second reader case: reduced dead load gives 160 kPa against 3000 psf and fails bearing', () => {
    // 0.6 D = 180, M = 0.6 x 100 x 3.75 = 225, e = 1.25 m, contact 0.75 m, q = 360 / (3 x 3 x 0.25) = 160 kPa.
    const r = ok({
      equipment_weight_kn: 246, pad_weight_kn: 54, pad_length_m: 3, pad_width_m: 3, soil_class: 3,
      lateral_load: 'wind', lateral_force_kn: 100, force_height_m: 3.75,
    }).result;
    expect(r.bearing_q_max_kpa).toBeCloseTo(160, 9);
    expect(r.bearing_utilisation).toBeCloseTo(160 / (3000 * PSF), 10);
    expect(r.failed_checks).toContain('bearing');
    expect(r.within_limits).toBe(false);
  });

  test('Codex case: 100 kN on 2 x 2 m class 1, allowable 100, 45 kN wind at 2 m: 200 kPa fails bearing', () => {
    // 0.6 D = 60, M = 54, e = 0.9, contact 0.3 m, q = 120 / (3 x 2 x 0.1) = 200 kPa.
    const r = ok({
      equipment_weight_kn: 100, pad_length_m: 2, pad_width_m: 2, soil_class: 1, soil_allowable_bearing_kpa: 100,
      lateral_load: 'wind', lateral_force_kn: 45, force_height_m: 2,
    }).result;
    expect(r.bearing_q_max_kpa).toBeCloseTo(200, 9);
    expect(r.within_limits).toBe(false);
  });

  test('eccentricity_m is positive in the force direction, and the listing says so', () => {
    const base = {
      equipment_weight_kn: 200, pad_weight_kn: 20, pad_length_m: 3, pad_width_m: 3, soil_class: 3,
      lateral_load: 'wind', lateral_force_kn: 50, force_height_m: 3,
    };
    // + 0.9 m: M_R = 0.6 x 220 x 1.5 - 0.6 x 200 x 0.9 = 90 against M = 0.6 x 50 x 3 = 90.
    expect(ok({ ...base, eccentricity_m: 0.9 }).result.overturning_ratio).toBeCloseTo(1, 12);
    expect(ok({ ...base, eccentricity_m: 0.9 }).result.within_limits).toBe(false);
    // - 0.9 m: M_R = 198 + 108 = 306, ratio 3.4.
    expect(ok({ ...base, eccentricity_m: -0.9 }).result.overturning_ratio).toBeCloseTo(3.4, 12);
    expect(tool.inputSchema.properties.eccentricity_m.description).toMatch(/\+ in force direction/);
    expect(tool.inputSchema.properties.lateral_force_kn.description).toMatch(/Nominal \(unfactored\)/);
  });

  test('every field refuses booleans, null, NaN, infinities, text, dates, arrays and objects', () => {
    // Number text such as '1' is read as a number since main's #925; text that is not a finite number is refused.
    const bad = [true, false, null, NaN, Infinity, -Infinity, '', 'NaN', 'Infinity', 'about 12', '1e3 kN', 'P1D', '1+2j',
      '2026-01-01', '12:00', '2026-01-01T12:00:00Z', [], [1], {}];
    for (const field of Object.keys(tool.inputSchema.properties)) {
      for (const value of bad) {
        const reply = call('equipment_pad_bearing_check', { ...CASE, [field]: value });
        expect([field, value, reply.isError]).toEqual([field, value, true]);
      }
    }
  });

  test("number text is read as the number ('200' as 200), and is refused where the field is a choice", () => {
    expect(ok({ ...CASE, equipment_weight_kn: '200' }).result).toEqual(ok(CASE).result);
    expect(ok({ ...CASE, pad_length_m: ' 4 ' }).result).toEqual(ok(CASE).result);
    expect(call('equipment_pad_bearing_check', { ...CASE, lateral_load: '1' }).isError).toBe(true);
  });

  describe('write_report states the verdict of this tool', () => {
    const answerOf = args => {
      const step = call('equipment_pad_bearing_check', args).structuredContent;
      const reply = call('write_report', { results: [step] });
      expect(reply.isError).toBe(false);
      return reply.structuredContent.result.markdown.split('## Answer')[1].split('## Inputs')[0];
    };

    test('a pad that fails sliding is not reported as within capacity', () => {
      // Class 4 sand: 0.25 x 0.46 x 272 = 31.28 kN against 0.7 x 60 = 42 kN.
      const answer = answerOf({ ...CASE, soil_class: 4 });
      expect(answer).not.toContain('demand within capacity');
      expect(answer).toContain('Overall: at least one check failed or remains unresolved.');
      expect(answer).toContain('Step 1 (equipment_pad_bearing_check): within_limits = false.');
    });

    test('a resultant outside the pad gives a failing overall line, not "no verdict"', () => {
      const answer = answerOf({
        equipment_weight_kn: 50, pad_length_m: 2, pad_width_m: 2, soil_class: 1, lateral_load: 'wind',
        lateral_force_kn: 100, force_height_m: 3.0,
      });
      expect(answer).not.toContain('No step reports');
      expect(answer).not.toContain('demand within capacity');
      expect(answer).toContain('Overall: at least one check failed or remains unresolved.');
      expect(answer).toContain('Step 1 (equipment_pad_bearing_check): within_limits = false.');
    });

    test('sliding not established withholds the overall pass', () => {
      const answer = answerOf({
        equipment_weight_kn: 120, pad_length_m: 2.5, pad_width_m: 2, soil_allowable_bearing_kpa: 100,
        lateral_force_kn: 30, sds: 0.8, force_height_m: 1.0,
      });
      expect(answer).not.toContain('demand within capacity');
      expect(answer).toContain('Overall: at least one check failed or remains unresolved.');
      expect(answer).toContain('Step 1 (equipment_pad_bearing_check): within_limits = null.');
    });

    test('the passing example keeps the within-capacity line and states the verdict', () => {
      const answer = answerOf(CASE);
      expect(answer).toContain('demand within capacity');
      expect(answer).toContain('Step 1 (equipment_pad_bearing_check): within_limits = true.');
    });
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
