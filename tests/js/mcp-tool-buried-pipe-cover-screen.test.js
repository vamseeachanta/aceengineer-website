/**
 * buried_pipe_cover_screen: tests specific to this tool. Shared checks run in mcp-server.test.js.
 * Comparators are closed forms worked by hand, as in digitalmodel tests/subsea/pipeline/test_cover_screen_7717.py:
 * - trapezoid trench area between heights a and b above the trench bottom, w (b - a) + s (b^2 - a^2);
 * - soil in the vertical block of pipe width D above the springline, gamma' H D + gamma' D^2 (1/2 - pi/8);
 * - specific gravity of saturated soil, (gamma' + rho_w g) / (rho_w g).
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');
const { WITHHELD_WARNING } = require('../../mcp-server/unit-check');
const { calculate } = require('../../mcp-server/server');

const G = 9.80665;

describe('buried_pipe_cover_screen', () => {
  const tool = TOOLS.find(t => t.name === 'buried_pipe_cover_screen');
  const page = require('node:fs').readFileSync(
    require('node:path').join(__dirname, '../../docs/mcp/tools/buried_pipe_cover_screen.md'), 'utf8');
  const { call } = server();
  const run = args => call('buried_pipe_cover_screen', args);
  const ok = args => run(args).structuredContent;
  const volume = (r, item) => r.quantities_per_km.find(q => q.item === item).volume_per_km_m3;

  test('the public example describes one load case by Archimedes’ principle', () => {
    expect(tool.example.pipe_outer_diameter_m).toBe(0.5);
    expect(tool.example.layers.map(l => l.material)).toEqual(['sand', 'rock']);
    const displaced = 1025 * G * Math.PI * 0.5 ** 2 / 4;
    expect(tool.example.pipe_specific_gravity).toBe(2.2);
    expect(tool.example.pipe_submerged_weight_n_per_m).toBeCloseTo(1.2 * displaced, 2);
    const [question] = require('../mcp-acceptance/questions/buried_pipe_cover_screen.json');
    expect(question.recorded[0].arguments).toEqual(tool.example);
    for (const prompt of [question.question, tool.catalog.page.example, page.match(/^> .+/m)[0]]) {
      expect(prompt).toContain(String(tool.example.pipe_specific_gravity));
    }
  });

  test('the required download is supplied, with the F110 clause explicitly assumed', () => {
    expect(tool.catalog.page.basis).toMatch(/required download.*caller.*assumed.*8\.3/i);
    expect(page).toMatch(/required download.*caller.*assumed.*8\.3/i);
  });

  test('the water factor, soil minimum and sinking exemption are assumed F109 interpretations', () => {
    const { result, method, assumptions, validity_range } = ok(tool.example);
    const documented = JSON.parse(page.split('Result:')[1].split('```')[1].slice(4));
    for (const [key, rule] of [['vertical_stability_in_water', 'water factor'],
      ['liquefied_backfill', 'minimum ratio'], ['sinking', 'sinking exemption']]) {
      expect(result[key].source_status).toMatch(/assumed pending verification/i);
      expect(result[key].source_status).toContain(rule);
      expect(documented[key]).toEqual(result[key]);
    }
    for (const text of [method.description, method.references.find(r => r.includes('F109')),
      method.citations[0].note, assumptions.find(a => a.includes('F109')), validity_range.find(v => v.includes('F109')),
      tool.catalog.page.summary, tool.catalog.page.basis]) {
      expect(text).toMatch(/assumed.*F109|F109.*assumed/i);
    }
    expect(page).toMatch(/F109.*assumed pending verification/i);
    expect(page).toMatch(/assumed F109 minimum/i);
  });

  test('rock owns the springline regardless of how the identical sand below it is split', () => {
    const [sand, rock] = tool.example.layers;
    for (const parts of [[0.25], [0.10, 0.15], [0.15, 0.10], [0.2500000001], [0.2499999999], [0.250001]]) {
      const layers = [...parts.map((thickness_m, i) => ({ ...sand, name: 'sand ' + i, thickness_m })), rock];
      const r = ok({ ...tool.example, layers, pipe_specific_gravity: 2, pipe_submerged_weight_n_per_m: 1973.669505 }).result;
      const inSand = parts[0] === 0.250001;
      // At the interface each half displaces a semicircle. Away from it
      // the extra sand is a strip of the circle from the centre to y.
      const y = inSand ? 0.000001 : 0;
      const strip = y * Math.sqrt(0.25 ** 2 - y ** 2) + 0.25 ** 2 * Math.asin(y / 0.25);
      const soil = 1 + (10000 - 2000 * strip / (Math.PI * 0.25 ** 2)) / (1025 * G);
      expect(r.liquefied_backfill.layer).toBe(inSand ? 'sand 0' : 'rock cover');
      expect(r.liquefied_backfill.ratio).toBeCloseTo(2 / soil, 12);
      expect(r.liquefied_backfill).toMatchObject({ status: 'pass', f109_status: 'pass' });
      expect(r.sinking.status).toBe('not established');
    }
  });

  test('a unit slip below the springline affects soil checks but neither water nor download', () => {
    const [sand, rock] = tool.example.layers;
    const args = { ...tool.example, pipe_specific_gravity: 1.7600056625, pipe_submerged_weight_n_per_m: 1500,
      required_download_n_per_m: 4000 };
    const check = weight => ok({ ...args, layers: [
      { ...sand, thickness_m: 0.25, submerged_unit_weight_n_per_m3: weight }, rock] }).result;
    const slip = check(9);
    expect(slip.liquefied_backfill).toMatchObject({ status: 'CHECK_UNITS', f109_status: 'CHECK_UNITS' });
    expect(slip.liquefied_backfill.ratio).toBeCloseTo(args.pipe_specific_gravity / (1 + 5504.5 / (1025 * G)), 12);
    expect(slip.download.status).toBe('pass');
    expect(slip.vertical_stability_in_water.status).toBe('pass');
    expect(check(9000).liquefied_backfill).toMatchObject({ status: 'fail', f109_status: 'fail' });
    expect(check(16001).sinking.status).toBe('CHECK_UNITS');
  });

  test('a springline unit slip withholds both flotation passes and download but keeps the numbers', () => {
    const [sand, rock] = tool.example.layers;
    const args = { ...tool.example, pipe_specific_gravity: 1.7600056625, pipe_submerged_weight_n_per_m: 1500 };
    const layers = [{ ...sand, submerged_unit_weight_n_per_m3: 9 }, rock];
    const { result, warnings } = ok({ ...args, layers });
    expect(result.liquefied_backfill.status).toBe('CHECK_UNITS');
    expect(result.liquefied_backfill.f109_status).toBe('CHECK_UNITS');
    expect(result.liquefied_backfill.ratio).toBeCloseTo(1.758431232496619, 12);
    expect(result.download.status).toBe('CHECK_UNITS');
    expect(result.download.available_n_per_m).toBeCloseTo(7001.591427066178, 9);
    expect(result.sinking.status).toBe('not established');
    expect(result.vertical_stability_in_water.status).toBe('pass');
    expect(warnings.filter(w => w === WITHHELD_WARNING)).toHaveLength(1);
    expect(ok(args).result.liquefied_backfill).toMatchObject({ status: 'fail', f109_status: 'fail' });
  });

  test('unit warnings follow the layers used and never hide a failure or an omitted check', () => {
    const [sand, rock] = tool.example.layers;
    const high = { ...sand, submerged_unit_weight_n_per_m3: 16001 };
    const { flotation_safety_factor, required_download_n_per_m, ...base } = tool.example;
    const r = ok({ ...base, layers: [high, rock] }).result;
    expect(r.sinking.status).toBe('CHECK_UNITS');
    expect(r.sinking.reason).not.toMatch(/no further/);
    expect(r.liquefied_backfill).toMatchObject({ status: 'not established', f109_status: 'fail' });
    expect(r.download.status).toBe('not established');
    const upper = [{ ...sand }, { ...rock, submerged_unit_weight_n_per_m3: 11 }];
    const heavy = { ...tool.example, pipe_specific_gravity: 2.2, layers: upper };
    expect(ok(heavy).result.liquefied_backfill.status).toBe('pass');
    expect(ok(heavy).result.download.status).toBe('fail');
    expect(ok({ ...heavy, required_download_n_per_m: 1000 }).result.download.status).toBe('CHECK_UNITS');
    const lower = [{ ...high, thickness_m: 0.25 }, rock];
    expect(ok({ ...heavy, layers: lower, required_download_n_per_m: 1000 }).result.download.status).toBe('pass');
  });

  test('exact decimal flotation limit passes and a real shortfall fails', () => {
    const [sand, rock] = tool.example.layers;
    const args = { ...tool.example, pipe_specific_gravity: 1.98, pipe_submerged_weight_n_per_m: 1934.20, flotation_safety_factor: 1.1,
      layers: [{ ...sand, submerged_unit_weight_n_per_m3: 8041.453 }, rock] };
    const r = ok(args).result.liquefied_backfill;
    expect(r.soil_specific_gravity).toBeCloseTo(1.8, 14);
    expect(r.status).toBe('pass');
    expect(ok({ ...args, flotation_safety_factor: 1.10001 }).result.liquefied_backfill.status).toBe('fail');
  });

  test('download compares loads within tolerance and preserves the signed margin', () => {
    const r = ok({ ...tool.example, required_download_n_per_m: 9459.82706618 }).result.download;
    expect(r.status).toBe('pass');
    expect(r.margin_n_per_m).toBeCloseTo(-2.12935e-9, 11);
    expect(ok({ ...tool.example, required_download_n_per_m: 9459.828 }).result.download.status).toBe('fail');
  });

  test('a stack exactly at the crown is covered with zero cover', () => {
    const [sand, rock] = tool.example.layers;
    const args = { ...tool.example, pipe_outer_diameter_m: 0.4, pipe_submerged_weight_n_per_m: 1515.78,
      layers: [{ ...sand, thickness_m: 0.3 }, { ...rock, thickness_m: 0.1 }] };
    const reply = run(args);
    expect(reply.isError && reply.content[0].text).toBe(false);
    expect(reply.structuredContent.result.cover_over_crown_m).toBe(0);
    expect(run({ ...args, pipe_outer_diameter_m: 0.400001 }).isError).toBe(true);
  });

  test('one full diameter of cover does not trigger the thin-cover warning', () => {
    const args = { ...tool.example, pipe_outer_diameter_m: 0.4, pipe_submerged_weight_n_per_m: 1515.78, layers: [tool.example.layers[0]] };
    expect(ok(args).warnings).toEqual([]);
    expect(ok({ ...args, pipe_outer_diameter_m: 0.400001 }).warnings.join(' ')).toMatch(/thinner/);
  });

  test('every numeric input rejects non-numbers and each layer needs every column', () => {
    const { properties } = tool.inputSchema;
    const refuse = args => {
      expect(tool.crossCheck(args)).toBeTruthy();
      expect(() => tool.compute(args)).toThrow();
      expect(calculate({ name: tool.name, arguments: args }, {}).state).toBe('invalid_input');
    };
    for (const value of [true, false, NaN, Infinity, null, new Date(0), '1 day', '2026-03-01', '1+2j', '9 kN', { mask: true }]) {
      for (const [field, schema] of Object.entries(properties)) {
        if (schema.type === 'number') refuse({ ...tool.example, [field]: value });
      }
      for (const field of ['thickness_m', 'submerged_unit_weight_n_per_m3']) {
        refuse({ ...tool.example, layers: tool.example.layers.map(l => ({ ...l, [field]: value })) });
      }
    }
    for (const field of properties.layers.items.required) {
      refuse({ ...tool.example, layers: tool.example.layers.map(({ [field]: missing, ...rest }) => rest) });
    }
    refuse({ ...tool.example, uplift_clay_roughness: 2 });
    refuse({ ...tool.example, layers: [{ ...tool.example.layers[0], name: ' ' }] });
  });

  const withSG = sg => ({
    ...tool.example, pipe_specific_gravity: sg,
    pipe_submerged_weight_n_per_m: (sg - 1) * 1025 * G * Math.PI * 0.25 ** 2,
  });
  const sand = (name, thickness_m, submerged_unit_weight_n_per_m3) =>
    ({ name, material: 'sand', thickness_m, submerged_unit_weight_n_per_m3 });

  test('weight and SG describe the same pipe and content case', () => {
    expect(tool.example.pipe_submerged_weight_n_per_m).toBeCloseTo(withSG(2.2).pipe_submerged_weight_n_per_m, 1);
    const mismatch = run({ ...tool.example, pipe_submerged_weight_n_per_m: 1500 });
    expect(mismatch.isError).toBe(true);
    expect(mismatch.content[0].text).toMatch(/pipe_specific_gravity.*pipe_submerged_weight/);
    const actual = ok({ ...tool.example, pipe_submerged_weight_n_per_m: 1500,
      pipe_specific_gravity: 1 + 1500 / (1025 * G * Math.PI * 0.25 ** 2) }).result.liquefied_backfill;
    expect(actual.ratio).toBeCloseTo(0.928586, 6);
    expect(actual.status).toBe('fail');
    expect(ok(withSG(1)).result.vertical_stability_in_water.status).toBe('fail');
  });

  test.each([[2368.4, 2.2], [1500, 1.76]])('accepts rounded weight %s N/m and SG %s', (weight, sg) => {
    const { result } = ok({ ...tool.example, pipe_submerged_weight_n_per_m: weight, pipe_specific_gravity: sg });
    expect(result.download.available_n_per_m).toBeCloseTo(weight + result.overburden_block_n_per_m, 9);
    expect(result.liquefied_backfill.ratio).toBeCloseTo(sg / (1 + 9000 / (1025 * G)), 9);
  });

  test('a sinking verdict that the weight-implied SG reverses is withheld; download still uses the weight', () => {
    const r = ok({ ...tool.example, pipe_submerged_weight_n_per_m: 1772.4, pipe_specific_gravity: 1.89,
      required_download_n_per_m: 8850 }).result;
    // 1 + 1772.4 / 1973.669505 = 1.898023 > saturated sand 1 + 9000 / (1025 g) = 1.895361.
    expect(r.sinking.status).toBe('not established');
    expect(r.sinking.implied_specific_gravity).toBeCloseTo(1.898022691, 8);
    expect(r.sinking.reason).toMatch(/different verdicts/);
    expect(r.download.status).toBe('pass');
    expect(r.download.margin_n_per_m).toBeCloseTo(13.827066, 5);
    // Soil ratio 1.89 / 1.895361 = 0.997172 fails, 1.898023 / 1.895361 = 1.001405 passes: withheld too.
    expect(r.liquefied_backfill.f109_status).toBe('not established');
    expect(r.vertical_stability_in_water.status).toBe('pass');
  });

  test('a water flotation pass that the weight-implied SG reverses is withheld', () => {
    const water = ok({ ...tool.example, pipe_submerged_weight_n_per_m: 196, pipe_specific_gravity: 1.101 })
      .result.vertical_stability_in_water;
    // 1.1 / (1 + 196 / 1973.669505) = 1.1 / 1.099307407 = 1.000630 > 1.
    expect(water.status).toBe('not established');
    expect(water.implied_specific_gravity).toBeCloseTo(1.099307407, 8);
    expect(water.utilisation).toBeCloseTo(1.1 / 1.101, 12);
  });

  test('a soil flotation verdict that the weight-implied SG reverses is withheld', () => {
    // Saturated sand SG 1.895361; weight 1767 N/m implies 1.895287 (ratio < 1) while SG 1.9 gives ratio > 1.
    const soil = ok({ ...tool.example, pipe_submerged_weight_n_per_m: 1767, pipe_specific_gravity: 1.9,
      flotation_safety_factor: 1.0 }).result.liquefied_backfill;
    expect(soil.f109_status).toBe('not established');
    expect(soil.status).toBe('not established');
    expect(soil.implied_specific_gravity).toBeCloseTo(1 + 1767 / 1973.6695053896565, 12);
  });

  test('the independent 1% SG guard still applies inside the weight allowance', () => {
    // Stress case: at SG 201 the weight allowance is 2 buoyancies. An implied
    // SG of 199 differs by 2, more than 1% of 199. At 200 the limit is 2.
    expect(tool.crossCheck({ ...withSG(199), pipe_specific_gravity: 201 })).toMatch(/expected SG .* within 1%/);
    expect(tool.crossCheck({ ...withSG(200), pipe_specific_gravity: 202 })).toBeNull();
  });

  test('both SG estimates use the same rounding tolerance at water and soil limits', () => {
    const near = sg => ({ ...withSG(sg),
      pipe_submerged_weight_n_per_m: withSG(sg * (1 - 5e-10)).pipe_submerged_weight_n_per_m });
    expect(ok(near(1.1)).result.vertical_stability_in_water.status).toBe('pass');
    const r = ok(near(1 + 9000 / (1025 * G))).result;
    expect(r.liquefied_backfill).toMatchObject({ status: 'pass', f109_status: 'pass' });
    expect(r.sinking.implied_specific_gravity).toBeUndefined();
  });

  test('verdicts that agree at both SG values are unchanged', () => {
    const r = ok(tool.example).result;
    for (const k of ['vertical_stability_in_water', 'liquefied_backfill', 'sinking']) {
      expect(r[k].implied_specific_gravity).toBeUndefined();
    }
    expect(r.liquefied_backfill.status).toBe('pass');
  });

  test.each([true, null, 'NaN', '1.9', [1.9], { v: 1.9 }, '2026-12-29', 'abc'])(
    'pipe_specific_gravity %p is refused', (v) => {
      expect(run({ ...tool.example, pipe_specific_gravity: v }).isError).toBe(true);
      expect(run({ ...tool.example, pipe_submerged_weight_n_per_m: v }).isError).toBe(true);
    });

  test('springline tolerance resolves decimal sums without moving a distinct interface', () => {
    const layer = h => ok({ ...tool.example, bedding_thickness_m: 0,
      layers: [sand('a', 0.1, 9000), sand('b', h, 9000), sand('upper', 0.9, 9000)] }).result.liquefied_backfill.layer;
    expect(layer(0.15 + 5e-13)).toBe('upper');
    // At z = 0.25 m the relative tolerance is 2.5e-10 m.
    expect(layer(0.15 + 2e-10)).toBe('upper');
    expect(layer(0.15 + 3e-10)).toBe('b');
  });

  test('equal weights through the pipe and a different weight above the crown allow both checks', () => {
    const r = ok({ ...tool.example, layers: [
      sand('lower', 0.25, 9000), sand('upper', 0.25, 9000), sand('cap', 0.5, 11000),
    ] }).result;
    expect(r.liquefied_backfill).toMatchObject({ layer: 'upper', status: 'pass', f109_status: 'pass' });
    expect(r.sinking.soil_specific_gravity).toBeCloseTo(1 + 9000 / (1025 * G), 12);
  });

  test('the catalogue identifies download as a caller input and flags the unverified attribution', () => {
    expect(tool.catalog.page.basis).toMatch(/required download.*input/i);
    expect(tool.catalog.page.basis).toMatch(/8\.3.*unverified/i);
  });

  test('the F109 clause details are identified as assumed in replies and public guidance', () => {
    const response = ok(tool.example);
    const page = require('fs').readFileSync('docs/mcp/tools/buried_pipe_cover_screen.md', 'utf8');
    for (const text of [response.method.description, response.method.references.find(x => x.includes('F109')),
      response.assumptions.find(x => x.includes('content')), tool.catalog.page.basis, page.split('Prompt:')[0]]) {
      expect(text).toMatch(/F109.*assumed|assumed.*F109/i);
    }
  });

  test('liquefied sand on either side of the springline displaces half the pipe area each', () => {
    const r = ok({ ...tool.example, pipe_specific_gravity: 1.85, pipe_submerged_weight_n_per_m: 1677.62,
      layers: [sand('lower', 0.25, 11000), sand('upper', 1.25, 7500)] }).result;
    const soil = 1 + 9250 / (1025 * G);
    expect(r.liquefied_backfill.ratio).toBeCloseTo(1.85 / soil, 12);
    expect(r.liquefied_backfill).toMatchObject({ status: 'fail', f109_status: 'fail' });
    expect(r.sinking.soil_specific_gravity).toBeCloseTo(soil, 12);
    expect(r.sinking.status).toBe('pass');
    for (const check of [r.sinking, r.liquefied_backfill]) {
      expect(check.basis).toMatch(/displaced.area weighting.*website extension to digitalmodel/i);
      expect(check.basis).toMatch(/layered.soil.*F109.*3\.3.*assumed pending verification/i);
    }
  });

  test('the public method distinguishes the website extensions from the engine and F109', () => {
    const { method } = ok(tool.example);
    for (const text of [method.description, method.citations[0].note, tool.catalog.page.basis, page]) {
      expect(text).toMatch(/area weighting.*download cap.*website extensions to digitalmodel/i);
      expect(text).toMatch(/layered.soil.*F109.*3\.3.*assumed pending verification/i);
    }
  });

  const clayDownload = hOverD => {
    const thickness_m = (1 + hOverD) * 0.5;
    return ok({ ...tool.example, pipe_specific_gravity: 1.5, pipe_submerged_weight_n_per_m: 986.83,
      bedding_thickness_m: 0, trench_depth_m: thickness_m,
      layers: [{ name: 'clay fill', material: 'clay', thickness_m, submerged_unit_weight_n_per_m3: 7500 }],
      uplift_remoulded_shear_strength_n_per_m2: 2000, uplift_clay_roughness: 0, required_download_n_per_m: 10000 }).result;
  };

  test.each([6, 7.9])('at H/D %s the clay block is capped by local uplift resistance', hOverD => {
    const r = clayDownload(hOverD);
    const nc = 2 * Math.PI * (1 + Math.atan(4.5) / 3);
    const available = 986.83 + 0.55 * nc * 2000 * 0.5;
    expect(r.download.status).toBe('fail');
    expect(r.download.basis).toMatch(/download cap.*website extension to digitalmodel/i);
    expect(r.download.available_n_per_m).toBeCloseTo(available, 6);
    expect(r.download.margin_n_per_m).toBeCloseTo(available - 10000, 6);
    expect(986.83 + r.uplift_shear_resistance.governing.high.n_per_m).toBeCloseTo(8278.89, 2);
  });

  test.each([1, 8, 8.1])('at H/D %s the clay block cannot establish download', hOverD => {
    const r = clayDownload(hOverD);
    expect(r.download).toEqual({ status: 'not established', reason: expect.stringContaining('1 < H/D < 8'),
      required_n_per_m: 10000 });
    const { answer } = require('../../scripts/mcp/report-tools/buried_pipe_cover_screen');
    expect(answer({}, r, String)).toContain('available download is not established');
  });

  test.each([[500, 1.25], [200, 1.10]])('%s N/m is consistent with rounded SG %s', (weight, sg) => {
    const args = { ...tool.example, pipe_submerged_weight_n_per_m: weight, pipe_specific_gravity: sg };
    expect(run(args).isError).not.toBe(true);
    expect(run({ ...args, pipe_specific_gravity: sg + 0.01 }).isError).toBe(true);
  });

  test.each([-1, 1])('the SG rounding allowance includes the half-step in direction %s', sign => {
    const displaced = 1025 * G * Math.PI * 0.5 ** 2 / 4;
    const check = delta => run({ ...tool.example, pipe_specific_gravity: 1.25,
      pipe_submerged_weight_n_per_m: (0.25 + sign * delta) * displaced });
    expect(check(0.005).isError).not.toBe(true);
    expect(check(0.00501).isError).toBe(true);
  });

  test('the example weight and SG describe one pipe and inconsistent pairs are refused', () => {
    const old = { ...tool.example, pipe_specific_gravity: 2.2, pipe_submerged_weight_n_per_m: 1500 };
    expect(run(old).isError).toBe(true);
    const displaced = 1025 * G * Math.PI * 0.5 ** 2 / 4;
    expect(tool.example.pipe_submerged_weight_n_per_m).toBeCloseTo(1.2 * displaced, 2);
    expect(ok({ ...old, pipe_specific_gravity: 1 + 1500 / displaced }).result.liquefied_backfill.status).toBe('fail');
  });

  test('0.1 + 0.2 and 0.3 m put the springline in the same upper layer', () => {
    const check = lower => ok({ ...tool.example, pipe_outer_diameter_m: 0.6, pipe_specific_gravity: 1.98,
      pipe_submerged_weight_n_per_m: 2785.24, bedding_thickness_m: 0,
      layers: [...lower, sand('upper', 0.9, 7500)] }).result;
    for (const r of [check([sand('a', 0.1, 11000), sand('b', 0.2, 11000)]), check([sand('a', 0.3, 11000)])]) {
      expect(r.sinking.status).toBe('not established');
      expect(r.liquefied_backfill.layer).toBe('upper');
      expect(r.liquefied_backfill.ratio).toBeCloseTo(1.98 / (1 + 9250 / (1025 * G)), 12);
    }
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

  test('liquefied backfill: pipe specific gravity over that of the displaced sand', () => {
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
    expect(r.download.available_n_per_m).toBeCloseTo(2368.4 + r.overburden_block_n_per_m, 9);
    expect(r.download.required_n_per_m).toBe(6000);
    expect(r.download.margin_n_per_m).toBeCloseTo(r.download.available_n_per_m - 6000, 9);
    expect(r.download.status).toBe('pass');
    const fail = ok({ ...tool.example, required_download_n_per_m: 10000 }).result.download;
    expect(fail.status).toBe('fail');
  });

  test('without a friction angle the uplift shear term is not established; sinking of a pipe heavier than the springline layer is not established', () => {
    const { result: r } = ok(tool.example);
    expect(r.uplift_shear_resistance.status).toBe('not established');
    expect(r.sinking.status).toBe('not established');
    expect(r.sinking.basis).toBe('DNV-RP-F109 (October 2010) Sec. 3.3 (assumed)');
    expect(r.sinking.soil_specific_gravity).toBeCloseTo((9000 + 1025 * G) / (1025 * G), 12);
  });

  // digitalmodel #7785: DNV-RP-F109 (October 2010) Sec. 3.2, Eq. (3.1) with gamma_W = 1.1, and Sec. 3.3.
  test('flotation in water is gamma_W / s_g against 1.00 with gamma_W = 1.1 (F109 Sec. 3.2)', () => {
    const water = ok(tool.example).result.vertical_stability_in_water;
    expect(water.safety_factor).toBe(1.1);
    expect(water.utilisation).toBeCloseTo(1.1 / 2.2, 12);
    expect(water.status).toBe('pass');
    expect(water.basis).toBe('DNV-RP-F109 (October 2010) Sec. 3.2, Eq. (3.1) (assumed)');
    expect(ok(withSG(1.05)).result.vertical_stability_in_water.status).toBe('fail');
  });

  test('liquefied backfill: F109 Sec. 3.3 minimum ratio 1.00; a lighter pipe passes sinking and fails flotation', () => {
    const heavy = ok(tool.example).result.liquefied_backfill;
    expect(heavy.f109_minimum_ratio).toBe(1.0);
    expect(heavy.f109_status).toBe('pass');
    expect(heavy.basis).toBe('DNV-RP-F109 (October 2010) Sec. 3.3 (assumed)');
    const light = ok(withSG(1.5)).result;
    expect(light.liquefied_backfill.f109_status).toBe('fail');
    expect(light.liquefied_backfill.status).toBe('fail');
    expect(light.sinking.status).toBe('pass');
    expect(light.sinking.reason).toMatch(/no further sinking analysis is required/);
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

  test('weak clay caps a passing block calculation below the requested download', () => {
    const r = ok({ ...clayOnly, uplift_remoulded_shear_strength_n_per_m2: 500 }).result;
    const nc = 2 * Math.PI * (1 + Math.atan(3.1) * 1.5 / 3);
    expect(r.download.available_n_per_m).toBeCloseTo(2368.4 + 0.55 * nc * 500 * 0.5, 9);
    expect(r.download.status).toBe('fail');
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
    const { required_download_n_per_m: _demand, ...noDemand } = clayOnly;
    const download = ok({ ...noDemand, layers: [{ ...clayOnly.layers[0], thickness_m: 0.95 }] }).result.download;
    expect(download).toEqual({ status: 'not established', reason: shallow.result.uplift_shear_resistance.reason });
    const soft = ok({ ...clayOnly, uplift_remoulded_shear_strength_n_per_m2: 1500 }).result.uplift_shear_resistance;
    expect(soft.warnings).toEqual(['sur (N/m^2) 1500 is outside the Table B-8 range [2000, 20000]']);
    const sandTop = ok({ ...clayOnly, layers: [{ ...clayOnly.layers[0], material: 'sand' }] });
    expect(sandTop.result.download.status).toBe('not established');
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
