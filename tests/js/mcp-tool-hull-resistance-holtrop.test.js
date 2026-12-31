/**
 * hull_resistance_holtrop: tests specific to this tool. Shared checks run in mcp-server.test.js.
 * Comparator: the numerical example of Holtrop and Mennen (1982), International Shipbuilding Progress 29 (335),
 * p. 170, as asserted in digitalmodel tests/naval_architecture/test_hull_resistance_holtrop_7715.py:
 * S 7381.45 m2, 1+k1 1.156, RF 869.63 kN, RAPP 8.83 kN, RW 557.11 kN, RB 0.049 kN, RTR 0, RA 221.98 kN, RT 1793.26 kN,
 * PE 23 063 kW at 25 kn.
 */
const { readFileSync } = require('node:fs');
const { server, TOOLS, ROOT } = require('./mcp-tools/_helpers');
const { RefusedInput } = require('../../mcp-server/tools/common');
const guide = readFileSync(`${ROOT}/docs/mcp/tools/hull_resistance_holtrop.md`, 'utf8');

describe('hull_resistance_holtrop', () => {
  const tool = TOOLS.find(t => t.name === 'hull_resistance_holtrop');
  const { call } = server();
  const run = args => call('hull_resistance_holtrop', args);
  const ok = args => run(args).structuredContent;

  test.each(['crossCheck', 'compute'])('%s also refuses invalid direct calls before arithmetic', method => {
    // JSON would convert NaN to null. Exercise both exports with the original values.
    const invalid = [true, false, NaN, Infinity, null, undefined, '12 kn', '1e', '2026-01-01',
      'PT1S', new Date(0), { real: 2, imaginary: 1 }];
    for (const [field, value] of Object.entries(tool.example)) {
      const { [field]: omitted, ...missing } = tool.example;
      const cases = invalid.map(item => ({ ...tool.example, [field]: Array.isArray(value) ? [item] : item }));
      for (const args of [missing, ...cases]) {
        if (method === 'crossCheck') expect(tool.crossCheck(args)).toContain(field);
        else expect(() => tool.compute(args)).toThrow(RefusedInput);
      }
    }
  });

  test('the example is the H82 p. 170 ship at 25 kn', () => {
    expect(tool.example.length_waterline_m).toBe(205);
    expect(tool.example.displacement_volume_m3).toBe(37500);
    expect(tool.example.speeds_knots).toContain(25);
  });

  test('RT and PE agree within 0.1 % at 25 kn and the guide reports the RB and RA differences', () => {
    const { result: r } = ok({ ...tool.example, speeds_knots: [25] });
    expect(Math.abs(r.wetted_surface_m2 / 7381.45 - 1)).toBeLessThan(1e-5);
    expect(Math.abs(r.form_factor_1_plus_k1 - 1.156)).toBeLessThan(5e-4);
    const row = r.by_speed[0];
    expect(row.status).toBe('computed');
    for (const [key, printed] of [['rf_n', 869.63e3], ['rapp_n', 8.83e3], ['rw_n', 557.11e3], ['rt_n', 1793.26e3],
      ['pe_kw', 23063]]) {
      expect(Math.abs(row[key] / printed - 1)).toBeLessThan(1e-3);
    }
    for (const [key, printed, difference] of [['rb_n', 49, 0.3831], ['ra_n', 221980, -0.6342]]) {
      expect(100 * (row[key] / printed - 1)).toBeCloseTo(difference, 4);
      expect(guide).toContain(`${difference} %`);
    }
    expect(guide).not.toContain('each value agrees within 0.1 %');
    expect(row.rtr_n).toBe(0);
    expect(row.froude_number).toBeCloseTo(25 * 1852 / 3600 / Math.sqrt(9.80665 * 205), 12);
  });

  test('the guide and reply state the assumed speed cutoff and friction domain', () => {
    const reply = ok(tool.example);
    for (const text of [guide, [...reply.assumptions, ...reply.validity_range].join(' ')]) {
      expect(text).toMatch(/assume.*H84.*Fn <= 0\.4.*H82/i);
      expect(text).toContain('Re > 100');
    }
  });

  test('the guide and reply distinguish ship-type ranges from the H82 stern coefficients', () => {
    for (const text of [guide, ok(tool.example).validity_range.join(' ')]) {
      expect(text).toMatch(/Gaafer \(2021\), p\. 4/);
      expect(text).toMatch(/Cstern[^.]*H82 p\. 166/);
    }
  });

  test.each([
    [53792, 1, -8],
    [53792, 1, 8],
    [20500, 1, 55 / 6], // CP = 0.3125, zero length of run
    [15707.592, 0.939, 149 / 153], // CP = 0.255, zero length of run
  ])('refuses a singular run or LCB term at V=%d, CM=%d, LCB=%d', (volume, cm, lcb) => {
    const out = run({ ...tool.example, displacement_volume_m3: volume, midship_coefficient: cm,
      waterplane_coefficient: 0.9, lcb_aft_percent_lwl: lcb, speeds_knots: [15] });
    expect(out.isError).toBe(true);
    expect(out.content[0].text).toContain('lcb_aft_percent_lwl');
  });

  test.each([[8242.96, 0.986], [2065.8, 0.939]])('refuses rounded CP endpoints at V=%d, CM=%d', (volume, cm) => {
    const out = run({ ...tool.example, length_waterline_m: 88, beam_m: 20, draft_m: 5, draft_forward_m: 5,
      displacement_volume_m3: volume, midship_coefficient: cm, waterplane_coefficient: 0.98, lcb_aft_percent_lwl: 0,
      stern_shape_cstern: 0, bulb_transverse_area_m2: 0, bulb_centre_height_m: 0, transom_area_m2: 0,
      appendage_areas_m2: [], appendage_form_factors: [], speeds_knots: [10] });
    expect(out.isError).toBe(true);
    expect(out.content[0].text).toContain('midship_coefficient');
  });

  test.each([
    [40, { bulb_centre_height_m: 6.5 }, 'bulb_centre_height_m'],
    [40, { transom_area_m2: 400 }, 'transom_area_m2'],
    [36, { draft_forward_m: 7, bulb_centre_height_m: 5 }, 'bulb_centre_height_m'],
    [36, { transom_area_m2: 320 }, 'transom_area_m2'],
  ])('checks geometry even at %d kn with %j', (speed, changes, field) => {
    const out = run({ ...tool.example, ...changes, speeds_knots: [speed] });
    expect(out.isError).toBe(true);
    expect(out.content[0].text).toContain(field);
  });

  test.each([
    [{ draft_forward_m: 8.1, bulb_centre_height_m: 4.86 }, 1861391.618126],
    [{ beam_m: 31.4, transom_area_m2: 307.72 }, 5289560.356561],
  ])('computes inclusive geometry %j at 25 kn', (changes, rt) => {
    const out = run({ ...tool.example, ...changes, speeds_knots: [25] });
    expect(out.isError).toBe(false);
    expect(out.structuredContent.result.by_speed[0].rt_n).toBeCloseTo(rt, 5);
  });

  test('checks bulb immersion at Fn = 0.4 and skips it above the cutoff', () => {
    const args = { ...tool.example, length_waterline_m: 103.00984593865, beam_m: 16, draft_m: 5,
      draft_forward_m: 2, displacement_volume_m3: 4687.5, bulb_centre_height_m: 1, bulb_transverse_area_m2: 200 };
    const out = run({ ...args, speeds_knots: [24.713, 24.712758] });
    expect(out.isError).toBe(true);
    expect(out.content[0].text).toContain('bulb_transverse_area_m2');
    expect(ok({ ...args, speeds_knots: [24.713] }).result.by_speed[0].status).toBe('not established');
  });

  test('checks the slowest speed for cancellation without rejecting a positive immersion', () => {
    const args = { ...tool.example, draft_forward_m: 3.8864789452921, bulb_centre_height_m: 2,
      bulb_transverse_area_m2: 64 };
    expect(run({ ...args, speeds_knots: [25, 5.295591] }).isError).toBe(true);
    expect(ok({ ...args, speeds_knots: [5.295592] }).result.by_speed[0].rb_n).toBeGreaterThan(0);
  });

  test('the Reynolds guard also applies to a later row without appendages', () => {
    const args = { ...tool.example, appendage_areas_m2: [], appendage_form_factors: [] };
    const out = run({ ...args, speeds_knots: [25, 0.000001] });
    expect(out.isError).toBe(true);
    expect(out.content[0].text).toMatch(/speeds_knots.*Reynolds/);
    expect(ok({ ...args, speeds_knots: [0.00000113] }).result.by_speed[0].rf_n).toBeGreaterThan(0);
  });

  test('accepts the bulb and transom limits even when all speeds are unavailable', () => {
    const out = ok({ ...tool.example, speeds_knots: [40], bulb_centre_height_m: 6, transom_area_m2: 313.6 });
    expect(out.result.by_speed[0].status).toBe('not established');
  });

  test('each wetted appendage requires at least its friction drag', () => {
    const a = { ...tool.example, speeds_knots: [25], appendage_areas_m2: [0, 200] };
    for (const factor of [0, 0.99]) {
      expect(run({ ...a, appendage_form_factors: [1, factor] }).isError).toBe(true);
    }
    const r = ok({ ...a, appendage_form_factors: [0, 1] }).result;
    expect(r.by_speed[0].rapp_n).toBeCloseTo(r.by_speed[0].rf_n * 200 / r.wetted_surface_m2, 6);
  });

  test('refuses a negative aft draught', () => {
    const out = run({ ...tool.example, draft_forward_m: 22, speeds_knots: [25] });
    expect(out.isError).toBe(true);
    expect(out.content[0].text).toMatch(/aft draught/);
  });

  test('CP 0.8 requires Fn <= 0.24 in the only matching ship type', () => {
    const a = { ...tool.example, displacement_volume_m3: 51430.4, waterplane_coefficient: 0.90 };
    const limit = 0.24 * Math.sqrt(9.80665 * 205) * 3600 / 1852;
    expect(ok({ ...a, speeds_knots: [limit] }).warnings).toEqual([]);
    const out = ok({ ...a, speeds_knots: [20, 25, 40] });
    expect(out.warnings).toHaveLength(1);
    expect(out.warnings[0]).toMatch(/25 kn.*ship type/);
    expect(out.result.by_speed.map(row => row.status)).toEqual(['computed', 'computed', 'not established']);
  });

  test('CP and proportions must fit the same ship type even at low speed', () => {
    const out = ok({ ...tool.example, length_waterline_m: 256, displacement_volume_m3: 64225.28, speeds_knots: [10] });
    expect(out.warnings.join(' ')).toMatch(/ship type/);
  });

  test('RT is the sum of the components and PE is RT V', () => {
    for (const row of ok(tool.example).result.by_speed.filter(x => x.status === 'computed')) {
      const k1 = ok(tool.example).result.form_factor_1_plus_k1;
      expect(row.rt_n).toBeCloseTo(row.rf_n * k1 + row.rapp_n + row.rw_n + row.rb_n + row.rtr_n + row.ra_n, 6);
      expect(row.pe_kw).toBeCloseTo(row.rt_n * row.speed_m_s / 1000, 9);
    }
  });

  test('a speed above Fn = 0.4 is not established and the others are still computed', () => {
    const { result: r } = ok({ ...tool.example, speeds_knots: [25, 40] });
    expect(r.by_speed[0].status).toBe('computed');
    expect(r.by_speed[1].status).toBe('not established');
    expect(r.by_speed[1].rt_n).toBeNull();
    expect(r.by_speed[1].reason).toMatch(/Fn = 0\.459 exceeds the wave-resistance range Fn <= 0\.4/);
  });

  test('the speed reason shows Fn above the limit even when it rounds to 0.400', () => {
    const [row] = ok({ ...tool.example, speeds_knots: [34.87] }).result.by_speed;
    const shown = Number(row.reason.match(/Fn = ([\d.]+) exceeds/)[1]);
    expect(shown).toBeGreaterThan(0.4);
    expect(shown).toBeCloseTo(row.froude_number, 8);
  });

  test('the form warning shows Cp above the limit even when it rounds to 0.850', () => {
    const out = ok({ ...tool.example, displacement_volume_m3: 54656.01 });
    const shown = Number(out.warnings.join(' ').match(/Cp = ([\d.]+) is outside/)[1]);
    expect(shown).toBeGreaterThan(0.85);
    expect(shown).toBeCloseTo(out.result.prismatic_coefficient, 8);
  });

  test('the inclusive tolerance also covers the form and ship-type limits', () => {
    const args = { ...tool.example, displacement_volume_m3: 54644.8 * (1 + 1e-10),
      speeds_knots: [0.24 * (1 + 1e-10) * Math.sqrt(9.80665 * 205) * 3600 / 1852] };
    expect(ok(args).warnings).toEqual([]);
  });

  test('a hull outside the form envelope is warned, not refused', () => {
    const out = ok({ ...tool.example, beam_m: 60, displacement_volume_m3: 70000 });
    expect(out.warnings.join(' ')).toMatch(/L\/B = 3\.417 is outside 3\.9 to 9\.5/);
    expect(out.result.by_speed[0].status).toBe('computed');
  });

  test('refuses a block coefficient above 1, a bulb above 0.6 TF and unmatched appendage lists', () => {
    expect(run({ ...tool.example, displacement_volume_m3: 70000 }).isError).toBe(true);
    expect(run({ ...tool.example, bulb_centre_height_m: 6.5 }).isError).toBe(true);
    expect(run({ ...tool.example, appendage_form_factors: [] }).isError).toBe(true);
  });

  test('the result is a calm-water screen and no powering prediction', () => {
    expect(ok(tool.example).validity_range.join(' ')).toMatch(/calm water/);
  });
});
