/**
 * equipment_pad_bearing_check: tests specific to this tool. Shared checks run in mcp-server.test.js.
 *
 * Comparators are written by hand from the statics of a rigid pad and the ASCE 7-16 ASD combinations
 * (2.4.1 (5) and (7); 2.4.5 (8) and (10), increased and reduced D), with IBC 2021 Table 1806.2 values in psf converted at
 * 1 psf = 0.0478802589803 kPa. No expected value is read from the tool or the digitalmodel port.
 */
const { RefusedInput } = require('../../mcp-server/tools/common');
const { server, TOOLS } = require('./mcp-tools/_helpers');

const PSF = 0.45359237 * 9.80665 / 0.3048 ** 2 / 1000;
const CASE = {
  equipment_weight_kn: 200, pad_length_m: 4, pad_width_m: 3, soil_class: 3, lateral_load: 'seismic',
  lateral_force_kn: 60, sds: 1.0, force_height_m: 1.5, pad_weight_kn: 72, anchor_spacing_m: 2, mounting_height_m: 0.25,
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
    expect(r.anchor_tension_per_side_kn).toBe(0); // 42 x (1.5 - 0.25) / 2 - 0.46 x 200 / 2 < 0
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

  const raisedPad = {
    equipment_weight_kn: 100, pad_weight_kn: 115.2, pad_length_m: 4, pad_width_m: 3, soil_class: 3,
    lateral_load: 'seismic', sds: 1, lateral_force_kn: 30, force_height_m: 0.65,
    eccentricity_m: -1.1, anchor_spacing_m: 1,
  };

  test('anchor uplift uses the mounting surface while pad pressure uses the soil interface', () => {
    // H = 21. Increased D: P = 245.328, |M_base| = 125.4 - 13.65 = 111.75.
    // CG is 0.6 m beyond the line. T = max(60, 114 x 0.6 - 5.25, 46 x 0.6 - 5.25).
    const r = ok({ ...raisedPad, mounting_height_m: 0.4 }).result;
    expect(r.anchor_tension_per_side_kn).toBeCloseTo(63.15, 10);
    expect(r.anchor_shear_kn).toBe(21);
    expect(r.overturning_moment_knm).toBeCloseTo(13.65, 10);
    expect(r.bearing_q_max_kpa).toBeCloseTo(34.41275, 10);
    expect(r.within_limits).toBe(true);
    expect(ok({ ...raisedPad, mounting_height_m: '0.40' }).result).toEqual(r);
  });

  test('missing mounting height withholds tension and leaves the pad checks and shear intact', () => {
    const out = ok(raisedPad);
    expect(out.result.anchor_tension_per_side_kn).toBeNull();
    expect(out.warnings.join(' ')).toMatch(/uplift.*mounting_height_m/i);
    expect(out.result.anchor_shear_kn).toBe(21);
    expect(out.result.bearing_q_max_kpa).toBeCloseTo(34.41275, 10);
    expect(out.result.within_limits).toBe(true);
  });

  test('wind uplift uses the reduced weight and vanishes at zero lever arm for a centered unit', () => {
    // H = 36. At the mount M = 36 x (2 - 0.5) = 54, so T = 54 / 1 - 30.
    const wind = { ...raisedPad, lateral_load: 'wind', lateral_force_kn: 60, force_height_m: 2, eccentricity_m: 0 };
    expect(ok({ ...wind, mounting_height_m: 0.5 }).result.anchor_tension_per_side_kn).toBeCloseTo(24, 10);
    expect(ok({ ...wind, mounting_height_m: 2 }).result.anchor_tension_per_side_kn).toBe(0);
  });

  test('mounting height must lie between the pad base and the applied force', () => {
    for (const height of [-0.01, 0.651, 101]) {
      const reply = call(tool.name, { ...raisedPad, mounting_height_m: height });
      expect(reply.isError).toBe(true);
      expect(reply.content[0].text).toMatch(/mounting_height_m: must/);
    }
  });

  test('seismic uplift can govern at increased D when the weight lies beyond the anchor lines', () => {
    // Lines at +/-0.75 m. M = 0.7 x 60 x 2 = 84 kN m, increased weight = 1.14 x 150 = 171 kN.
    const r = ok({ ...CASE, equipment_weight_kn: 150, force_height_m: 2, eccentricity_m: 1, anchor_spacing_m: 1.5, mounting_height_m: 0 }).result;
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
      lateral_load: 'wind', lateral_force_kn: wind, force_height_m: 2, eccentricity_m: offset, pad_weight_kn: 50, anchor_spacing_m: 1.5, mounting_height_m: 0,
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
      '2026-01-01', '12:00', '2026-01-01T12:00:00Z', new Date(0), [], [1], {}, { masked: true }];
    for (const field of Object.keys(tool.inputSchema.properties)) {
      const { call: checkField } = server();
      for (const value of bad) {
        const reply = checkField(tool.name, { ...CASE, [field]: value });
        expect([field, value, reply.isError]).toEqual([field, value, true]);
        expect(() => tool.compute({ ...CASE, [field]: value })).toThrow(RefusedInput);
      }
    }
  });

  test('direct calls require all dimensions and SDS when seismic is implied', () => {
    const { lateral_load, sds, ...pad } = CASE;
    expect(() => tool.compute(pad)).toThrow(/sds: field required/);
    const { pad_width_m, ...incomplete } = CASE;
    expect(() => tool.compute(incomplete)).toThrow(/pad_width_m/);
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

  test('the published triangular equation holds only for L / 6 < e < L / 2; beyond the edge there is no pressure', () => {
    // Wind, reduced D: P = 0.6 x 100 = 60 kN, M = 0.6 x 80 x 2 = 96 kN m, e = 1.6 m >= L / 2 = 1 m.
    // The triangular equation would give 2 x 60 / (3 x 2 x (1 - 1.6)) = -33.33 kPa over 3 x (1 - 1.6) = -1.8 m.
    const out = ok({
      equipment_weight_kn: 100, pad_length_m: 2, pad_width_m: 2, soil_class: 5, lateral_load: 'wind',
      lateral_force_kn: 80, force_height_m: 2,
    });
    const r = out.result;
    expect(r.bearing_eccentricity_m).toBeCloseTo(1.6, 12);
    expect(r.bearing_contact_length_m).toBe(0);
    expect(r.bearing_q_max_kpa).toBeNull();
    expect(r.failed_checks).toContain('bearing');
    const refs = out.method.references.join(' ');
    expect(refs).toContain('2 P / (3 B (L / 2 - e)) for L / 6 < e < L / 2');
    expect(refs).toContain('no compressive bearing equilibrium for e >= L / 2');
    expect(refs).not.toMatch(/else 2 P/);
    expect(out.method.description).toMatch(/for L \/ 6 < e < L \/ 2; at e >= L \/ 2 no compressive bearing equilibrium exists/);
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

// The printable report (scripts/mcp-report.js) must keep the tool's own failed checks.
describe('equipment_pad_bearing_check printable report', () => {
  const { createHandler } = require('../../mcp-server/server');
  const { renderReport } = require('../../scripts/mcp-report');
  const COMMIT = '0123456789abcdef0123456789abcdef01234567';
  const saved = args => {
    const body = JSON.stringify({
      jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'equipment_pad_bearing_check', arguments: args },
    });
    const env = { VERCEL_GIT_COMMIT_SHA: COMMIT };
    return JSON.parse(createHandler({ env })({ method: 'POST', headers: { 'content-type': 'application/json' }, body }).body)
      .result.structuredContent;
  };
  const text = e => renderReport(JSON.stringify(e), { local: { commit: COMMIT, sourceDigest: null } })
    .match(/<main>([\s\S]+?)<\/main>/)[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

  test('an omitted load kind is reported as assumed seismic', () => {
    const { lateral_load, anchor_spacing_m, mounting_height_m, ...args } = CASE;
    const e = saved(args);
    expect(e.result.lateral_load).toBe('seismic');
    expect(text(e)).toContain('Kind of lateral force seismic Assumed');
    expect(text(saved(CASE))).not.toContain('Kind of lateral force seismic Assumed');
  });

  test('acceptance of the soil class is an assumption without a code attribution', () => {
    expect(saved(CASE).assumptions).toContain(
      'It is assumed that the building official accepts the soil classification used for presumptive values.');
  });

  test('warnings request the missing mounting height and soil class once in plain language', () => {
    const { mounting_height_m, soil_class, ...args } = CASE;
    const t = text(saved({ ...args, soil_allowable_bearing_kpa: 150 }));
    expect(t).toContain('Give equipment mounting height above the pad base.');
    expect(t).toContain('Give the soil class for sliding resistance.');
  });

  test('a force at the pad base still demands sliding resistance but gives no overturning moment', () => {
    const { force_height_m, mounting_height_m, anchor_spacing_m, ...args } = CASE;
    const e = saved(args);
    expect(e.result.within_limits).toBe(true);
    expect(text(e)).toContain('no overturning moment, sliding ratio R_s/H 1.043');
  });

  test('a negative resisting moment is not charted as a pass and the notice names the failed checks', () => {
    // Wind: reduced D = 0.6 x 120 = 72 kN. M_R = 72 x 2 / 2 - 0.6 x 100 x 1.3 = -6 kN m; M_OT = 0.6 x 20 x 1 = 12 kN m.
    // Sliding 0.35 x 72 = 25.2 kN against H = 12 kN passes. e under D = 130 / 120 = 1.083 m >= L / 2: no bearing.
    const e = saved({
      equipment_weight_kn: 100, pad_weight_kn: 20, pad_length_m: 2, pad_width_m: 2, soil_class: 3,
      lateral_load: 'wind', lateral_force_kn: 20, force_height_m: 1, eccentricity_m: 1.3,
    });
    expect(e.result.overturning_resisting_moment_knm).toBeCloseTo(-6, 9);
    expect(e.result.failed_checks).toEqual(['bearing', 'overturning']);
    const t = text(e);
    expect(t).not.toMatch(/ratio -/i);
    expect(t).not.toMatch(/Sliding demand does not meet/);
    expect(t).toMatch(/overturning ratio M_R\/M_OT none \(resisting moment -6 kN m, not positive\)/);
    expect(t).toMatch(/Sliding demand 12 kN against sliding resistance 25\.2 kN Ratio 0\.4762, within limit/);
    expect(t).toMatch(/Fails Bearing \(resultant outside the pad\) and overturning \(resisting moment -6 kN m, not positive\) fail\./);
  });

  test('a failed check is charted as failing, a passing one as within limit', () => {
    // Class 4 example: sliding 0.25 x 0.46 x 272 = 31.28 kN against 42 kN fails; bearing and overturning pass.
    const e = saved({ ...CASE, soil_class: 4 });
    expect(e.result.failed_checks).toEqual(['sliding']);
    const t = text(e);
    expect(t).toMatch(/Governs Sliding \(ratio R_s\/H 0\.7448\) fails\./);
    expect(t).toMatch(/Sliding demand does not meet the sliding resistance/);
    expect(t).toMatch(/Sliding demand 42 kN against sliding resistance 31\.28 kN Ratio 1\.343, exceeds limit/);
    expect(t).not.toMatch(/Overturning moment does not meet/);
    expect(t).not.toMatch(/\bthe the\b/);
  });

  test('a withheld verdict charts no row as within limit', () => {
    // An allowable of 1000.01 kPa is above the 1000 kPa unit-check bound, so the example's pass is withheld.
    const e = saved({ ...CASE, soil_allowable_bearing_kpa: 1000.01 });
    const t = text(e);
    expect(t).toMatch(/verdict withheld/);
    expect(t).not.toMatch(/within limit/);
  });
});
