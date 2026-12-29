/**
 * buried_pipe_cover_screen: tests specific to this tool. Shared checks run in mcp-server.test.js.
 * Comparators are closed forms worked by hand, as in digitalmodel tests/subsea/pipeline/test_cover_screen_7717.py:
 * - trapezoid trench area between heights a and b above the trench bottom, w (b - a) + s (b^2 - a^2);
 * - soil in the vertical block of pipe width D above the springline, gamma' H D + gamma' D^2 (1/2 - pi/8);
 * - specific gravity of saturated soil, (gamma' + rho_w g) / (rho_w g).
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');

const G = 9.80665;

describe('buried_pipe_cover_screen', () => {
  const tool = TOOLS.find(t => t.name === 'buried_pipe_cover_screen');
  const page = require('node:fs').readFileSync(
    require('node:path').join(__dirname, '../../docs/mcp/tools/buried_pipe_cover_screen.md'), 'utf8');
  const { call } = server();
  const run = args => call('buried_pipe_cover_screen', args);
  const ok = args => run(args).structuredContent;
  const volume = (r, item) => r.quantities_per_km.find(q => q.item === item).volume_per_km_m3;

  test('the example is the 0.5 m pipe under sand and rock of digitalmodel #7717', () => {
    expect(tool.example.pipe_outer_diameter_m).toBe(0.5);
    expect(tool.example.layers.map(l => l.material)).toEqual(['sand', 'rock']);
  });

  test('overburden of the vertical block and cover over the crown match the closed form', () => {
    const { result: r } = ok(tool.example);
    const expected = 9000 * 0.3 * 0.5 + 9000 * 0.25 * (0.5 - Math.PI / 8) + 11000 * 1.0 * 0.5;
    expect(Math.abs(expected - 7091.427)).toBeLessThan(1e-3);
    expect(r.cover_over_crown_m).toBeCloseTo(1.3, 12);
    expect(Math.abs(r.overburden_block_n_per_m / expected - 1)).toBeLessThan(1e-12);
  });

  test('quantities per km follow the trapezoid trench and add up to the trench', () => {
    const { result: r } = ok(tool.example);
    const pipe = Math.PI * 0.25 ** 2;
    expect(volume(r, 'trench')).toBeCloseTo(1000 * (2.0 + 1.5 * 4.0), 6);
    expect(volume(r, 'bedding')).toBeCloseTo(1000 * (0.2 + 1.5 * 0.04), 6);
    expect(volume(r, 'sand backfill')).toBeCloseTo(1000 * (0.8 + 1.5 * 0.96 - pipe), 6);
    expect(volume(r, 'rock cover')).toBeCloseTo(1000 * (1.0 + 1.5 * 3.0), 6);
    expect(volume(r, 'open trench')).toBeCloseTo(0, 9);
    const parts = ['pipe', 'bedding', 'sand backfill', 'rock cover'].reduce((s, k) => s + volume(r, k), 0);
    expect(parts).toBeCloseTo(volume(r, 'trench'), 6);
  });

  test('liquefied backfill: pipe specific gravity over that of the saturated layer at the springline', () => {
    const { result: r } = ok(tool.example);
    const sgSoil = (9000 + 1025 * G) / (1025 * G);
    expect(r.liquefied_backfill.layer).toBe('sand backfill');
    expect(r.liquefied_backfill.soil_specific_gravity).toBeCloseTo(sgSoil, 12);
    expect(r.liquefied_backfill.ratio).toBeCloseTo(2.2 / sgSoil, 12);
    expect(r.liquefied_backfill.status).toBe('pass');
    const { flotation_safety_factor: _sf, ...noFactor } = tool.example;
    const none = ok(noFactor).result.liquefied_backfill;
    expect(none.status).toBe('not established');
  });

  test('available download is the pipe weight plus the block overburden, against the demand given', () => {
    const { result: r } = ok(tool.example);
    expect(r.download.available_n_per_m).toBeCloseTo(1500 + r.overburden_block_n_per_m, 9);
    expect(r.download.required_n_per_m).toBe(6000);
    expect(r.download.margin_n_per_m).toBeCloseTo(r.download.available_n_per_m - 6000, 9);
    expect(r.download.status).toBe('pass');
    const fail = ok({ ...tool.example, required_download_n_per_m: 9000 }).result.download;
    expect(fail.status).toBe('fail');
  });

  test('without a friction angle the uplift shear term is not established; sinking of a pipe heavier than the springline layer is not established', () => {
    const { result: r } = ok(tool.example);
    expect(r.uplift_shear_resistance.status).toBe('not established');
    expect(r.sinking.status).toBe('not established');
    expect(r.sinking.basis).toBe('DNV-RP-F109 (October 2010) Sec. 3.3');
    expect(r.sinking.soil_specific_gravity).toBeCloseTo((9000 + 1025 * G) / (1025 * G), 12);
  });

  // digitalmodel #7785: DNV-RP-F109 (October 2010) Sec. 3.2, Eq. (3.1) with gamma_W = 1.1, and Sec. 3.3.
  test('flotation in water is gamma_W / s_g against 1.00 with gamma_W = 1.1 (F109 Sec. 3.2)', () => {
    const water = ok(tool.example).result.vertical_stability_in_water;
    expect(water.safety_factor).toBe(1.1);
    expect(water.utilisation).toBeCloseTo(1.1 / 2.2, 12);
    expect(water.status).toBe('pass');
    expect(water.basis).toBe('DNV-RP-F109 (October 2010) Sec. 3.2, Eq. (3.1)');
    expect(ok({ ...tool.example, pipe_specific_gravity: 1.05 }).result.vertical_stability_in_water.status).toBe('fail');
  });

  test('liquefied backfill: F109 Sec. 3.3 minimum ratio 1.00; a lighter pipe passes sinking and fails flotation', () => {
    const heavy = ok(tool.example).result.liquefied_backfill;
    expect(heavy.f109_minimum_ratio).toBe(1.0);
    expect(heavy.f109_status).toBe('pass');
    expect(heavy.basis).toBe('DNV-RP-F109 (October 2010) Sec. 3.3');
    const light = ok({ ...tool.example, pipe_specific_gravity: 1.5 }).result;
    expect(light.liquefied_backfill.f109_status).toBe('fail');
    expect(light.liquefied_backfill.status).toBe('fail');
    expect(light.sinking.status).toBe('pass');
    expect(light.sinking.reason).toMatch(/no further sinking analysis is required/);
  });

  test('equal specific gravities pass both flotation limits and leave sinking unestablished', () => {
    // Decimal arithmetic: 1025 × 9.80665 = 10051.81625 and 9046.634625 = 0.9 × 10051.81625.
    const layers = [{ ...tool.example.layers[0], thickness_m: 1.8, submerged_unit_weight_n_per_m3: 9046.634625 }];
    const { liquefied_backfill: soil, sinking } = ok({ ...tool.example, layers, pipe_specific_gravity: 1.9 }).result;
    expect(soil.soil_specific_gravity).toBeCloseTo(1.9, 14);
    expect(soil.ratio).toBeCloseTo(1, 14);
    expect({ sinking: sinking.status, flotation: soil.f109_status, caller: soil.status })
      .toEqual({ sinking: 'not established', flotation: 'pass', caller: 'pass' });
    const strict = ok({ ...tool.example, layers, pipe_specific_gravity: 1.9, flotation_safety_factor: 1.01 }).result;
    expect(strict.liquefied_backfill).toMatchObject({ f109_status: 'pass', status: 'fail' });
    const lighter = ok({ ...tool.example, layers, pipe_specific_gravity: 1.899999 }).result;
    expect(lighter.liquefied_backfill.f109_status).toBe('fail');
    expect(lighter.sinking.status).toBe('pass');
  });

  test('water flotation uses the relative limit without rounding the returned utilisation', () => {
    const water = pipe_specific_gravity => ok({ ...tool.example, pipe_specific_gravity }).result.vertical_stability_in_water;
    const near = water(1.0999999999);
    expect(near.utilisation).toBeGreaterThan(1);
    expect(near.status).toBe('pass');
    expect(water(1.1).status).toBe('pass');
    expect(water(1.099999).status).toBe('fail');
  });

  test('the upper sand governs at the 0.30 m springline even when the gravel is split', () => {
    const trench = { ...tool.example, pipe_outer_diameter_m: 0.6, bedding_thickness_m: 0, pipe_specific_gravity: 2 };
    const sand = { ...trench.layers[0], thickness_m: 1.2 };
    const gravel = { name: 'gravel', material: 'gravel', thickness_m: 0.3, submerged_unit_weight_n_per_m3: 11000 };
    const split = [{ ...gravel, name: 'lower gravel', thickness_m: 0.1 }, { ...gravel, name: 'upper gravel', thickness_m: 0.2 }];
    // Direct weight ratio: 2 × 10051.81625 / (10051.81625 + 9000) = 1.05520818782828645.
    for (const layers of [[gravel, sand], [...split, sand]]) {
      const { liquefied_backfill: soil, sinking } = ok({ ...trench, layers }).result;
      expect(soil.layer).toBe('sand backfill');
      expect(soil.ratio).toBeCloseTo(1.05520818782828645, 12);
      expect(soil.f109_status).toBe('pass');
      expect(soil.status).toBe('pass');
      expect(sinking.status).toBe('not established');
    }
    // A real thickness above the springline still selects gravel.
    const inside = ok({ ...trench, layers: [{ ...gravel, thickness_m: 0.300001 }, sand] }).result;
    expect(inside.liquefied_backfill.layer).toBe('gravel');
    expect(inside.liquefied_backfill.ratio).toBeCloseTo(0.9549595275419526, 12);
    expect(inside.liquefied_backfill.f109_status).toBe('fail');
    expect(inside.sinking.status).toBe('pass');
  });

  test('the checked F109 edition distinguishes the conditional factor and the assumed springline proxy', () => {
    const { method, result, assumptions } = ok(tool.example);
    expect(method.edition_basis).toMatch(/^Follows DNV-RP-F109 2010-10\./);
    expect(method.citations[0]).toMatchObject({ code_id: 'dnv-rp-f109', revision: '2010-10',
      section: expect.stringMatching(/3\.2.*\(3\.1\).*3\.3.*page 9/) });
    expect(result.vertical_stability_in_water.source_status).toMatch(/assumed.*1\.1.*negative buoyancy/i);
    for (const check of [result.liquefied_backfill, result.sinking]) {
      expect(check.source_status).toMatch(/assumed.*springline/i);
    }
    expect(method.description).toMatch(/screen assumes.*springline/i);
    expect(assumptions.join(' ')).toMatch(/maximum content density for sinking.*minimum.*for flotation/i);
    expect(tool.catalog.page.summary).toMatch(/assumes.*springline/i);
  });

  test('the worked example and report identify the assumptions behind the F109 checks', () => {
    const { renderReport } = require('../../scripts/mcp-report');
    const html = renderReport(JSON.stringify(ok(tool.example)));
    const headings = [...html.matchAll(/<th scope="row">([^<]+)<\/th>/g)].map(m => m[1]);
    expect(headings).toContain('Assumed water flotation factor');
    expect(headings).toContainEqual(expect.stringMatching(/assumed springline proxy/i));
    expect(page).toContain('https://rules.dnv.com/docs/pdf/dnvpm/codes/docs/2010-10/RP-F109.pdf#page=9');
    expect(page).toMatch(/screen assumes.*springline/i);
    expect(page).toMatch(/1\.1.*negative buoyancy/i);
  });

  // digitalmodel #7808: DNV-RP-F110 (October 2007) App. B.3 sand uplift, Eq. (B.1) with f from Eq. (B.5) to (B.10).
  const sandOnly = {
    ...tool.example,
    layers: [{ name: 'sand backfill', material: 'sand', thickness_m: 1.8, submerged_unit_weight_n_per_m3: 9000 }],
    uplift_friction_angle_deg: 35,
  };

  test('sand mobilisation flags the assumed upper endpoint alongside the alternative range', () => {
    const u = ok(sandOnly).result.uplift_shear_resistance;
    const [low, high] = u.models.lower_bound.mobilisation_displacement_m;
    expect(low * 1000).toBeCloseTo(6.5, 9);
    expect(high * 1000).toBeCloseTo(13, 9);
    expect(page).toMatch(/0[.]010H is assumed.*10[.]4 mm/);
    expect(u.mobilisation_note).toMatch(/0[.]010H is assumed.*0[.]008H/);
  });

  test('sand source status qualifies the offsets, angle limits and Schaminee warning', () => {
    const reply = ok({ ...sandOnly, uplift_friction_angle_deg: 42 });
    const u = reply.result.uplift_shear_resistance;
    expect(page).toMatch(/B[.]5–B[.]10.*Schaminee warning.*assumed/);
    expect(u.models.schaminee_lower_bound.note).toContain('40 deg');
    expect(u.source_status).toMatch(/assumed.*0[.]38.*0[.]19.*30.*45.*Schaminee.*40 deg/i);
    expect(reply.method.references.join(' ')).toMatch(/F110.*assumed.*B[.]3/i);
  });

  test('sand uplift: Eq. (B.1) for every f model, the lowest resistance governs (F110 App. B.3)', () => {
    const u = ok(sandOnly).result.uplift_shear_resistance;
    expect(u.status).toBe('established');
    expect(u.layer).toBe('sand backfill');
    const t = Math.tan(35 * Math.PI / 180);
    const H = 1.3;
    const Hc = H + 0.25;
    const weight = 9000 * H * 0.5 + 9000 * 0.25 * (0.5 - Math.PI / 8);
    const f = { k0: (1 - Math.sin(35 * Math.PI / 180)) * t, lower_bound: 0.1 + 5 / 30,
      upper_bound: 0.1 + 5 / 30 + 0.38, schaminee_lower_bound: 1.4 * (t - 0.5), mean: 0.1 + 5 / 30 + 0.19 };
    for (const [k, v] of Object.entries(f)) {
      expect(u.models[k].value).toBeCloseTo(v, 12);
      expect(u.models[k].eq_b1_n_per_m).toBeCloseTo(weight + v * 9000 * Hc * Hc, 6);
      expect(u.models[k].eq_b3_n_per_m).toBeCloseTo((1 + v * Hc / 0.5) * 9000 * Hc * 0.5, 6);
    }
    // Hand check: 9000 x 1.3 x 0.5 + 9000 x 0.25 x (1/2 - pi/8) + (1/6 + 0.1) x 9000 x 1.55^2 = 11857.4 N/m.
    expect(Math.abs(u.governing.eq_b1_n_per_m - 11857.4)).toBeLessThan(0.1);
    expect(u.governing.model).toBe('lower_bound');
    expect(u.models.kp.status).toBe('not established');
    expect(u.models.k0.mobilisation_displacement_m).toEqual([0.005 * H, 0.010 * H]);
    expect(u.max_over_min).toBeCloseTo(u.models.upper_bound.eq_b1_n_per_m / u.governing.eq_b1_n_per_m, 12);
    const kp = ok({ ...sandOnly, uplift_roughness: -1 }).result.uplift_shear_resistance.models.kp;
    expect(kp.value).toBeCloseTo(t / (Math.sqrt(1 + t * t)) ** 2, 12);
  });

  test('sand uplift is not established without an angle or for a layered or rock top; bad angles are refused', () => {
    expect(ok(tool.example).result.uplift_shear_resistance.reason).toMatch(/no uplift_friction_angle_deg/);
    const layered = ok({ ...tool.example, uplift_friction_angle_deg: 35 }).result.uplift_shear_resistance;
    expect(layered.status).toBe('not established');
    expect(layered.reason).toMatch(/layered covers are not established/);
    const low = ok({ ...sandOnly, uplift_friction_angle_deg: 15 }).result.uplift_shear_resistance;
    expect(low.models.schaminee_lower_bound.status).toBe('not established');
    expect(low.models.mean.status).toBe('not established');
    expect(run({ ...sandOnly, uplift_friction_angle_deg: 90 }).isError).toBe(true);
    expect(run({ ...sandOnly, uplift_roughness: 0.5 }).isError).toBe(true);
  });

  // One ploughed clay layer to the seabed: H = 2.0 - 0.7 = 1.3 m, H/D = 2.6, inside 1 < H/D < 8 of F110 Table B-8.
  const clayOnly = {
    ...tool.example,
    layers: [{ name: 'clay backfill', material: 'clay', thickness_m: 1.8, submerged_unit_weight_n_per_m3: 7000 }],
    uplift_remoulded_shear_strength_n_per_m2: 5000,
    uplift_clay_roughness: 0.5,
  };

  test.each([['sand', sandOnly], ['ploughed clay', clayOnly]])(
    'the %s report distinguishes water flotation from uplift resistance', (_, args) => {
      const { JSDOM } = require('jsdom');
      const { renderReport } = require('../../scripts/mcp-report');
      const report = JSDOM.fragment(renderReport(JSON.stringify(ok(args))));
      const rows = [...report.querySelectorAll('.quantities tbody tr')]
        .map(row => [...row.cells].map(cell => cell.textContent));
      expect(rows.filter(([name]) => name === 'Assumed water flotation factor'))
        .toEqual([['Assumed water flotation factor', 'γW', '1.100', '—']]);
      expect(rows).toContainEqual(['Uplift resistance factor (F110)', expect.stringMatching(/^none applied.*F110/)]);
    });

  test('refuses malformed fields, blank layer names and fully missing layer columns through tools/call', () => {
    // Test the wire forms after conversion to JSON. In particular a duration is text,
    // even when the source type (np.timedelta64) subclasses an integer.
    const { call } = server({ callsPerMinute: 1000 });
    const invalid = [true, false, null, NaN, Infinity, { mask: true, data: 1 }, { real: 1, imag: 2 }, [1], '', ' '];
    const nonNumeric = [...invalid, '1', '1.5x', 'NaN', 'P1D', '2026-12-29', '12:30:00', '2026-12-29T12:30:00Z'];
    const fields = tool.inputSchema.properties;
    for (const key of Object.keys(fields)) {
      const args = key.startsWith('uplift_clay') || key.startsWith('uplift_remoulded') ? clayOnly : tool.example;
      for (const value of nonNumeric) {
        const reply = call(tool.name, { ...args, [key]: value });
        expect(reply.content[0].text).toContain(key);
        expect(reply.isError).toBe(true);
      }
    }
    for (const key of fields.layers.items.required) {
      const missing = tool.example.layers.map(({ [key]: omitted, ...row }) => row);
      const refusal = call(tool.name, { ...tool.example, layers: missing });
      expect(refusal.content[0].text).toContain(`layers.0.${key}: field required`);
      expect(refusal.content[0].text).toContain(`layers.1.${key}: field required`);
      for (const value of key === 'name' ? invalid : nonNumeric) {
        const layers = [{ ...tool.example.layers[0], [key]: value }, tool.example.layers[1]];
        const reply = call(tool.name, { ...tool.example, layers });
        expect({ field: key, value, refused: reply.isError }).toEqual({ field: key, value, refused: true });
      }
    }
  });

  test.each([
    [[0.24], 'established'],
    [[0.25], 'not established'],
    [[0.10, 0.15], 'not established'],
    [[0.15, 0.10], 'not established'],
    [[0.26], 'not established'],
  ])('uplift requires the top layer to start below the springline with %j m underneath', (parts, status) => {
    const lower = parts.map((thickness_m, i) => ({ ...sandOnly.layers[0], name: 'fill ' + i, thickness_m }));
    const thickness_m = 1.8 - parts.reduce((sum, h) => sum + h, 0);
    for (const args of [clayOnly, sandOnly]) {
      const layers = [...lower, { ...args.layers[0], thickness_m }];
      const u = ok({ ...args, layers }).result.uplift_shear_resistance;
      expect(u.status).toBe(status);
      if (status === 'not established') expect(u).not.toHaveProperty('governing');
    }
  });

  test('clay basis identifies the assumed depth cap and the simplified global expression', () => {
    const reply = ok({ ...clayOnly, trench_depth_m: 4.2, layers: [{ ...clayOnly.layers[0], thickness_m: 4 }] });
    const u = reply.result.uplift_shear_resistance;
    expect(u.source_status).toMatch(/assumed.*B[.]4[.]3.*B-8.*4[.]5/i);
    expect(page).toMatch(/B[.]4[.]3.*B-8.*assumed/);
    expect(page).toMatch(/4[.]5 is an engine assumption/);
    expect(u.global_basis).toMatch(/simplified Table B-8.*B[.]24/i);
    expect(reply.method.references.join(' ')).toMatch(/F110.*assumed.*B[.]4[.]3/i);
  });

  test('ploughed clay uplift: local, global and drained models of F110 Table B-8, the lowest governs', () => {
    const u = ok(clayOnly).result.uplift_shear_resistance;
    expect(u.status).toBe('established');
    expect(u.layer).toBe('clay backfill');
    const D = 0.5;
    const H = 1.3;
    const Hc = H + D / 2;
    // Eq. (B.23): Nc = 2 pi [1 + arctan(Hc/D) (1 + r)/3], Hc/D = 3.1 <= 4.5.
    const nc = 2 * Math.PI * (1 + Math.atan(Hc / D) * 1.5 / 3);
    expect(u.bearing_factor_nc).toBeCloseTo(nc, 12);
    expect(u.h_over_d).toBeCloseTo(2.6, 12);
    // Eq. (B.22): Rlocal = eta Nc sur D, eta 0.55, 0.65, 0.80.
    expect(u.local_n_per_m.low).toBeCloseTo(0.55 * nc * 5000 * D, 6);
    expect(u.local_n_per_m.best_estimate).toBeCloseTo(0.65 * nc * 5000 * D, 6);
    expect(u.local_n_per_m.high).toBeCloseTo(0.80 * nc * 5000 * D, 6);
    // Rglobal = g H D + 2 sur Hc; Rdrained = g H D + f g Hc^2, f 0.25 and 0.40.
    expect(u.global_n_per_m).toBeCloseTo(7000 * H * D + 2 * 5000 * Hc, 6);
    expect(u.drained_n_per_m.low).toBeCloseTo(7000 * H * D + 0.25 * 7000 * Hc * Hc, 6);
    // Hand check: 7000 x 1.3 x 0.5 + 0.25 x 7000 x 1.55^2 = 4550 + 4204.375 = 8754.375 N/m.
    expect(u.governing.low).toEqual({ model: 'drained', n_per_m: expect.any(Number) });
    expect(Math.abs(u.governing.low.n_per_m - 8754.375)).toBeLessThan(1e-6);
    expect(u.governing.high.model).toBe('drained');
    expect(u.max_over_min).toBeCloseTo(u.governing.high.n_per_m / u.governing.low.n_per_m, 12);
    expect(u.mobilisation_displacement_m).toEqual([0.2 * D, 0.4 * D]);
    const w = ok(clayOnly).warnings.join(' ');
    expect(w).toMatch(/Table B-8 ploughed-clay value/);
  });

  test('ploughed clay: outside 1 < H/D < 8 not established, Table B-8 ranges warned, inputs refused', () => {
    const shallow = ok({ ...clayOnly, layers: [{ ...clayOnly.layers[0], thickness_m: 0.95 }], trench_depth_m: 1.15 });
    expect(shallow.result.uplift_shear_resistance.status).toBe('not established');
    expect(shallow.result.uplift_shear_resistance.reason).toMatch(/1 < H\/D < 8/);
    const soft = ok({ ...clayOnly, uplift_remoulded_shear_strength_n_per_m2: 1500 }).result.uplift_shear_resistance;
    expect(soft.warnings).toEqual(['sur (N/m^2) 1500 is outside the Table B-8 range [2000, 20000]']);
    const sandTop = ok({ ...clayOnly, layers: [{ ...clayOnly.layers[0], material: 'sand' }] });
    expect(sandTop.result.uplift_shear_resistance.status).toBe('not established');
    expect(sandTop.result.uplift_shear_resistance.reason).toMatch(/ploughed-clay model/);
    expect(run({ ...clayOnly, uplift_friction_angle_deg: 30 }).isError).toBe(true);
    expect(run({ ...clayOnly, uplift_clay_roughness: 1.5 }).isError).toBe(true);
    const { uplift_clay_roughness: _r, ...noRoughness } = clayOnly;
    expect(run(noRoughness).isError).toBe(true);
    expect(run({ ...clayOnly, uplift_remoulded_shear_strength_n_per_m2: 0 }).isError).toBe(true);
  });

  test('cover thinner than D and clay backfill are warned; a berm is not offered', () => {
    expect(ok(tool.example).result.berm.status).toBe('none');
    expect(run({ ...tool.example, berm_crest_width_m: 1.0 }).isError).toBe(true);
    const thin = ok({
      ...tool.example,
      layers: [{ name: 'clay backfill', material: 'clay', thickness_m: 0.8, submerged_unit_weight_n_per_m3: 7000 }],
    });
    expect(thin.warnings.join(' ')).toMatch(/thinner than the pipe diameter/);
    expect(thin.warnings.join(' ')).toMatch(/clay/);
  });

  test('refuses an uncovered pipe, a stack above the seabed without a berm and a trench narrower than the pipe', () => {
    expect(run({ ...tool.example, layers: [{ ...tool.example.layers[0], thickness_m: 0.3 }] }).isError).toBe(true);
    expect(run({ ...tool.example, trench_depth_m: 1.5 }).isError).toBe(true);
    expect(run({ ...tool.example, trench_bottom_width_m: 0.4 }).isError).toBe(true);
  });
});
