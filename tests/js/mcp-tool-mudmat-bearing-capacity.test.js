/**
 * mudmat_bearing_capacity: tests specific to this tool. Shared checks run in mcp-server.test.js.
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');

describe('mudmat_bearing_capacity', () => {
  const surfaceMat = {
    width_b_m: 4, length_l_m: 8, embedment_depth_m: 0, condition: 'undrained', submerged_unit_weight_kn_m3: 6,
    undrained_shear_strength_kpa: 10, vertical_load_kn: 800,
  };
  const check = args => server().call('mudmat_bearing_capacity', args);

  test('vertical resistance must be recalculated when the vertical load changes at fixed moment', () => {
    const args = { ...surfaceMat, vertical_load_kn: 2000, moment_knm: 800 };
    const { result, assumptions } = check(args).structuredContent;
    expect(result.vertical_capacity_kn).toBeCloseTo(1421.55, 2);
    const reapplied = check({ ...args, vertical_load_kn: result.vertical_capacity_kn }).structuredContent;
    expect(reapplied.result.vertical_capacity_kn).toBeCloseTo(1267.31, 2);
    expect(reapplied.result.bearing_utilisation).toBeCloseTo(1.122, 3);
    expect(assumptions.join(' ')).toMatch(/resistance at the supplied load combination.*recalculate.*vertical load/i);
  });

  test.each([['B', 750.15], ['L', -1500.3]])('refuses zero effective area along %s despite roundoff', (axis, moment) => {
    const args = { width_b_m: 3, length_l_m: 6, embedment_depth_m: 0, condition: 'drained', submerged_unit_weight_kn_m3: 9,
      friction_angle_deg: 30, vertical_load_kn: 500.1, horizontal_load_kn: 100, eccentricity_axis: axis, moment_knm: moment };
    const reply = check(args);
    expect(reply.isError).toBe(true);
    expect(reply.content[0].text).toMatch(/overturns/);
    expect(check({ ...args, moment_knm: moment * (1 - 1e-6) }).structuredContent.result.effective_area_m2).toBeGreaterThan(0);
  });

  test('the method reduces the effective width for a negative moment', () => {
    const { result, method } = check({ ...surfaceMat, moment_knm: -800 }).structuredContent;
    expect(result.effective_width_m).toBe(2);
    expect(result.vertical_capacity_kn).toBeCloseTo(863.79, 2);
    expect(method.description).toContain('2 |M| / V');
  });

  test('high applied pressure can be below the ultimate bearing pressure', () => {
    const { result, warnings } = check({ ...surfaceMat, length_l_m: 4, undrained_shear_strength_kpa: 250, vertical_load_kn: 17600 }).structuredContent;
    expect(result.ultimate_bearing_pressure_kpa).toBeCloseTo(1542.48, 2);
    expect(result.bearing_utilisation).toBeCloseTo(0.713, 3);
    expect(warnings[0]).toMatch(/1100 kPa.*ordinary range of 1 to 1000 kPa.*unusually high applied pressure/);
  });

  test('mudmat_bearing_capacity agrees with hand calculations and the limits of sliding', () => {
    const { example } = TOOLS.find(t => t.name === 'mudmat_bearing_capacity');
    const at = args => server().call('mudmat_bearing_capacity', args).structuredContent;
    const { moment_knm: _moment, horizontal_load_kn: _horizontal, ...centred } = example;
    // Surface mat: (2 + pi) x 10 kPa x (1 + 0.2 x 4 / 8) x 32 m2.
    const surface = { ...centred, embedment_depth_m: 0 };
    expect(at(surface).result.vertical_capacity_kn).toBeCloseTo((2 + Math.PI) * 10 * 1.1 * 32, 9);
    // At H = su A' the inclination factor is 0.5. Any larger load slides.
    const limit = at({ ...surface, horizontal_load_kn: 320 });
    expect(limit.result.vertical_capacity_kn).toBeCloseTo((2 + Math.PI) * 10 * 1.1 * 16, 9);
    expect(limit.result.sliding_utilisation).toBe(1);
    expect(limit.warnings).toEqual([]);
    const sliding = at({ ...surface, horizontal_load_kn: 320.1 });
    expect(sliding.result).toMatchObject({ vertical_capacity_kn: 0, bearing_utilisation: null, governing_check: 'sliding' });
    expect(sliding.warnings.join(' ')).toMatch(/base slides/);
  });

  test('mudmat_bearing_capacity uses k = arctan(D/B\') above D/B\' = 1, as digitalmodel does (#620)', () => {
    const { example } = TOOLS.find(t => t.name === 'mudmat_bearing_capacity');
    const at = args => server().call('mudmat_bearing_capacity', args).structuredContent.result;
    const { moment_knm: _moment, horizontal_load_kn: _horizontal, ...centred } = example;
    // D/B' = 5 / 4 = 1.25: k = atan(1.25) = 0.896055, dc = 1.358422 and
    // q = 10 x (2 + pi) x 1.1 x dc + 6 x 5 = 106.828987 kPa on 32 m2 (digitalmodel 3418.5275850426483 kN).
    const deep = at({ ...centred, embedment_depth_m: 5 });
    expect(deep.depth_factors.dc).toBeCloseTo(1 + 0.4 * Math.atan(1.25), 12);
    expect(deep.vertical_capacity_kn).toBeCloseTo(((2 + Math.PI) * 10 * 1.1 * (1 + 0.4 * Math.atan(1.25)) + 30) * 32, 9);
    // Exactly on D/B' = 1 (D = 4, B' = 4 - 2 x 0 and D = 0.1 x 40 against B' = 4) k is 1, the linear branch.
    expect(at({ ...centred, embedment_depth_m: 4 }).depth_factors.dc).toBe(1.4);
    expect(at({ ...centred, embedment_depth_m: 0.1 * 40 }).depth_factors.dc).toBeCloseTo(1.4, 12);
    // Drained: dq = 1 + 2 tan 30 (1 - sin 30)^2 atan(1.25) (digitalmodel 1.2586689087455394).
    const drained = at({
      width_b_m: 4, length_l_m: 8, embedment_depth_m: 5, condition: 'drained', submerged_unit_weight_kn_m3: 9,
      friction_angle_deg: 30, effective_cohesion_kpa: 5, vertical_load_kn: 2000, horizontal_load_kn: 300,
    });
    expect(drained.depth_factors.dq).toBeCloseTo(1 + 2 * Math.tan(Math.PI / 6) * 0.25 * Math.atan(1.25), 12);
    expect(drained.vertical_capacity_kn).toBeCloseTo(40419.15927555262, 6);
  });

  test('mudmat_bearing_capacity states that it applies no safety factor and warns outside the depth range', () => {
    const tool = TOOLS.find(t => t.name === 'mudmat_bearing_capacity');
    const envelope = server().call(tool.name, tool.example).structuredContent;
    expect(envelope.method.citations[0]).toMatchObject({ code_id: 'dnv-rp-c212', revision: null });
    // #555 after-merge read, CHANGES 2: the factor forms are digitalmodel's, not checked against the 1970 paper.
    expect(envelope.method.citations[0].note).not.toMatch(/factors are the Brinch Hansen \(1970\) forms/);
    expect(envelope.method.citations[0].note).toMatch(/attributed by digitalmodel to Brinch Hansen \(1970\); not checked against the bulletin/);
    expect(envelope.validity_range.join(' ')).toMatch(/unfactored.*not an acceptance/);
    const deep = server().call(tool.name, { ...tool.example, embedment_depth_m: 4 }).structuredContent;
    expect(deep.warnings.join(' ')).toMatch(/embedment exceeds/);
    expect(() => tool.compute({ ...tool.example, vertical_load_kn: NaN })).toThrow(/vertical_load_kn: must be a finite number/);
  });

  // #621 after-merge read, CHANGES 1 and 2. Drained B = 2 m, L = 3 m, D = 2.4 m, φ = 32°, γ' = 8 kN/m3, V = 1000 kN.
  // By hand: dq = 1 + 2 tan 32° (1 - sin 32°)² atan(1.2) = 1 + 0.27616213 × 0.87605805.
  // With Nq = 23.17677621, sq = 1 + (2/3) tan 32° and sγ = 1 - 0.4 × 2/3,
  // Q = 6 × (19.2 Nq sq dq + 8 × 1.5 (Nq - 1) tan 32° sγ) = 5428.945 kN.
  test('the citation distinguishes digitalmodel depth factors from the assumed attribution and states the Vesic shape factor', () => {
    const tool = TOOLS.find(t => t.name === 'mudmat_bearing_capacity');
    const deep = { width_b_m: 2, length_l_m: 3, embedment_depth_m: 2.4, condition: 'drained', submerged_unit_weight_kn_m3: 8,
      vertical_load_kn: 1000, friction_angle_deg: 32 };
    const { result, method } = server().call(tool.name, deep).structuredContent;
    expect(result.depth_factors.dq).toBeCloseTo(1.24193406, 8);
    expect(result.vertical_capacity_kn).toBeCloseTo(5428.945, 3);
    expect(result.shape_factors.sq).toBeCloseTo(1.41657957, 8);
    const { note } = method.citations[0];
    expect(note).toContain('digitalmodel uses the same drained shape factors');
    expect(note).toMatch(/digitalmodel marks the source of sc as assumed/);
    expect(note).not.toMatch(/factors listed in the method are those of digitalmodel/);
    expect(note).toContain("Above D/B' = 1 this tool and digitalmodel use k = arctan(D/B')");
    expect(note).toContain('Attribution of this depth rule to Brinch Hansen (1970), DGI Bulletin No. 28, is assumed');
    expect(tool.evidence.known_limits.join(' ')).toContain("arctan(D/B')");
    expect(note).toMatch(/sq = 1 \+ \(B'\/L'\) tan φ and sγ = 1 - 0\.4 B'\/L' are Vesic's \(1973\) forms; Brinch Hansen \(1970\) writes sq = 1 \+ \(B'\/L'\) sin φ/);
    expect(note).not.toMatch(/sq[^.]*attributed[^.]*Brinch Hansen/);
  });
});

// #621 after-merge read: the accepted input domain. Every number field takes a finite JSON number inside its schema range,
// condition and eccentricity_axis take one of their listed texts, and nothing else. JSON carries no NaN, NumPy, masked,
// timedelta, datetime or complex value, so each arrives as null, a boolean or a text; the server's schema check
// (mcp-server/validate.js) refuses all of them, naming the field.
const WRONG_TYPES = [true, false, null, NaN, '', 'about 12', '2026-12-26', '12:00:00', 'P1D', '1+2j', '1e3 kN', 'NaN', [], [12], {}];
describe('mudmat_bearing_capacity refuses every value outside its input domain', () => {
  const tool = TOOLS.find(t => t.name === 'mudmat_bearing_capacity');
  const rows = Object.keys(tool.inputSchema.properties).flatMap(field => WRONG_TYPES.map(value => [field, value]));
  test.each(rows)('%s = %p', (field, value) => {
    const args = { ...tool.example, [field]: value };
    const reply = server().call(tool.name, args);
    expect(reply.isError).toBe(true);
    expect(reply.content[0].text).toContain(field);
    expect(() => tool.compute(args)).toThrow(field);
  });
  test('a NaN or a missing required field is refused', () => {
    expect(server().call(tool.name, { ...tool.example, vertical_load_kn: NaN }).isError).toBe(true);
    for (const field of tool.inputSchema.required) {
      const { [field]: _gone, ...rest } = tool.example;
      expect([field, server().call(tool.name, rest).isError]).toEqual([field, true]);
    }
  });
});
