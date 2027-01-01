/**
 * box_hydro_coefficients: tests specific to this tool. Shared checks run in mcp-server.test.js.
 *
 * Expected values are the golden cases of digitalmodel #7737, computed from the legacy workbook's own extracted
 * formulas with synthetic inputs through a formula engine (Python formulas 1.3.4), rounded to 6 decimals.
 * They are independent of this tool and of the digitalmodel port.
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');

const INPUTS = ['weight_air_te', 'weight_water_te', 'length_m', 'width_m', 'height_m', 'perforation_pct', 'xg_m', 'yg_m', 'zg_m'];
const OUTPUTS = {
  ad_x_m2: [2.0, 0.9, 3.6], ad_y_m2: [3.0, 0.9, 3.6], ad_z_m2: [24.0, 7.2, 4.0],
  cds_x: [0.95, 0.933246, 1.130527], cds_y: [0.888564, 0.933246, 1.130527], cds_z: [1.165, 1.16, 1.16],
  cd_splash_x: [2.85, 2.799737, 3.39158], cd_splash_z: [3.495, 3.48, 3.48],
  ca_plate_x: [0.934, 0.947, 0.607], ca_plate_y: [0.947107, 0.947, 0.607], ca_plate_z: [0.69, 0.579, 0.579],
  lambda_x: [0.190744, 0.240253, 0.486833], lambda_z: [0.90739, 0.909091, 0.526316],
  added_mass_x_te: [1.264571, 0.343217, 4.924963], added_mass_y_te: [1.881625, 0.343217, 4.924963],
  added_mass_z_te: [65.06172, 11.574754, 5.712892],
  ca_x: [1.580713, 1.320064, 8.208272], ca_y: [2.352031, 1.320064, 8.208272], ca_z: [81.32715, 44.518283, 9.521487],
  added_inertia_x_te_m2: [1.083333, 0.19695, 0.362], added_inertia_y_te_m2: [2.416667, 0.19695, 0.362],
  added_inertia_z_te_m2: [3.466667, 0.39, 0.4],
  carot_x: [0.588905, 0.434979, 0.006321], carot_y: [0.251473, 0.434979, 0.006321], carot_z: [4.545145, 4.64506, 0.035325],
  i_bottom_x_te_m2: [9.625, 1.715, 15.373333], i_bottom_y_te_m2: [19.625, 1.715, 15.373333], i_bottom_z_te_m2: [26.0, 3.04, 2.666667],
};
// Golden cases 1, 2 and 4 (case 3 is refused, below).
const CASES = [[6.0, 5.2, 6.0, 4.0, 0.5, 0.0, 0.0, 0.0, 0.25], [2.0, 1.74, 3.0, 3.0, 0.3, 20.0, 0.1, -0.1, 0.15],
  [4.0, 3.4, 2.0, 2.0, 1.8, 0.0, 0.0, 0.0, 0.9]].map(v => Object.fromEntries(INPUTS.map((k, i) => [k, v[i]])));

describe('box_hydro_coefficients', () => {
  const tool = TOOLS.find(t => t.name === 'box_hydro_coefficients');
  const { call } = server();
  const run = args => call('box_hydro_coefficients', args);
  const cube = { ...CASES[0], weight_air_te: 2, weight_water_te: 0.975, length_m: 1, width_m: 1, height_m: 1, zg_m: 0 };

  test.each([[1, 2, 0.975], [2, 6, 5.2]])('%i m cube distinguishes centroidal and bottom-face axes', (s, mass, water) => {
    const { result, assumptions } = run({ ...cube, length_m: s, width_m: s, height_m: s,
      weight_air_te: mass, weight_water_te: water }).structuredContent;
    const centre = mass * s ** 2 / 6;
    for (const axis of 'xyz') {
      expect(result[`i_centre_${axis}_te_m2`]).toBeCloseTo(centre, 10);
      expect(result[`i_bottom_${axis}_te_m2`]).toBeCloseTo(centre + (axis === 'z' ? 0 : mass * (s / 2) ** 2), 10);
      expect(result).not.toHaveProperty(`i_cog_${axis}_te_m2`);
    }
    expect(assumptions.join(' ')).toMatch(/bottom-face centre/);
  });

  // After-merge read of #715: with the CoG off the box centre the unshifted value is about the CoG axes, not the box centre.
  // 1 m cube, 2 te, xg 0.3 m: I_zc = 2 (1 + 1)/12 = 0.333333; I_zb = 0.333333 + 2 (0.3² + 0²) = 0.513333 te·m².
  test('labels name assumed centroidal (CoG) axes and the workbook bottom-face estimate', () => {
    const envelope = run({ ...cube, xg_m: 0.3 }).structuredContent;
    expect(envelope.result.i_centre_z_te_m2).toBeCloseTo(2 / 6, 10);
    expect(envelope.result.i_bottom_z_te_m2).toBeCloseTo(2 / 6 + 2 * 0.09, 10);
    const { labels } = require('../../scripts/mcp/report-tools/box_hydro_coefficients.js');
    const doc = require('node:fs').readFileSync(require('node:path').join(__dirname, '../../docs/mcp/tools/box_hydro_coefficients.md'), 'utf8');
    const text = [tool.catalog.page.summary, tool.catalog.page.example, envelope.method.text ?? '', JSON.stringify(envelope.method),
      ...Object.values(labels).map(l => l[0]), doc].join(' ');
    expect(text).not.toMatch(/(?:about|through) the box centre/);
    for (const axis of 'xyz') {
      expect(labels[`i_centre_${axis}_te_m2`][0]).toMatch(/^Assumed centroidal .*through the CoG/);
      expect(labels[`i_bottom_${axis}_te_m2`][0]).toMatch(/^Workbook estimate .*bottom-face centre/);
    }
    expect(envelope.assumptions.join(' ')).toMatch(/assumed centroidal inertia.*only when the CoG is at that centre/);
  });

  // Input domain: JSON numbers inside the schema limits. Booleans, null, NaN, Infinity, text (numeric, date-only or
  // time-only), objects and arrays are refused by the shared validator for every input.
  test.each(INPUTS.concat('rotation_branch_ratio'))('%s refuses values that are not finite numbers', field => {
    for (const bad of [true, false, null, NaN, Infinity, 'about 1', '2026-12-27', '12:00', '1+1j', {}, [], [1]]) {
      expect([field, bad, run({ ...CASES[0], [field]: bad }).isError]).toEqual([field, bad, true]);
    }
  });

  // Independent digitalmodel results near the default rotation and perforation boundaries.
  test.each([
    [1.6, 1.3, 1.0171072362820548, 2, 1.74, 0.14540211200842706],
    [4.048, 4.764, 3.097, 6, 5.2, 0.14540211148016186],
  ])('rotation at r ≈ 1.6 for length %f m', (length_m, width_m, height_m, weight_air_te, weight_water_te, expected) => {
    const args = { ...cube, length_m, width_m, height_m, weight_air_te, weight_water_te };
    expect(run(args).structuredContent.result.carot_z).toBeCloseTo(expected, 10);
  });

  test('rounding at 34% selects the exponential heave reduction', () => {
    const box = { ...CASES[0], length_m: 4, width_m: 3, height_m: 0.8, zg_m: 0 };
    const heave = perforation_pct => run({ ...box, perforation_pct }).structuredContent.result.added_mass_z_te;
    expect(heave(33.99999999999999)).toBeCloseTo(10.68251852687314, 10);
    expect(heave(33.9999)).toBeGreaterThan(10.86);
  });

  test('a negative rotational fit is refused even with an explicit override', () => {
    const reply = run({ ...CASES[0], rotation_branch_ratio: 1 / 6 });
    expect(reply.isError).toBe(true);
    expect(reply.content[0].text).toMatch(/negative CArot.*x/i);
  });

  test('displacement cannot exceed the full seawater envelope', () => {
    expect(run({ ...cube, weight_water_te: 0.975 - 1e-12 }).isError).toBe(false);
    const reply = run({ ...cube, weight_air_te: 3, weight_water_te: 1 });
    expect(reply.isError).toBe(true);
    expect(reply.content[0].text).toMatch(/displaced mass/i);
  });

  test.each(['xg_m', 'yg_m', 'zg_m'])('%s must lie within the box on either side of centre', field => {
    for (const sign of [-1, 1]) {
      expect(run({ ...cube, [field]: sign * 0.5 }).isError).toBe(false);
      const reply = run({ ...cube, [field]: sign });
      expect(reply.isError).toBe(true);
      expect(reply.content[0].text).toContain(field);
    }
  });

  test('the example is golden case 1', () => {
    expect(tool.example).toEqual(CASES[0]);
  });

  test.each([0, 1, 2])('golden case %#: every output agrees to 1e-6 absolute', i => {
    const reply = run(CASES[i]);
    expect(reply.isError).toBe(false);
    const { result } = reply.structuredContent;
    for (const [key, values] of Object.entries(OUTPUTS)) {
      expect([key, Math.abs(result[key] - values[i]) <= 1e-6 + 1e-12]).toEqual([key, true]);
    }
  });

  // After-merge read of #576: dimensions that give a table end exactly. 1.2 / sqrt(3.6 x 0.4) = 1.2 / 1.2 = 1 gives T1
  // CDS 1.15 (JavaScript: 0.9999999999999998); 1.04 / 0.00104 = 1000 gives T3 CA 1 (JavaScript: 1000.0000000000001).
  // digitalmodel 470707d9 _lookup snaps a ratio within math.isclose(rel_tol=1e-9) of a table end to that end.
  const ends = { perforation_pct: 0, xg_m: 0, yg_m: 0, zg_m: 0 };
  const t1End = { ...ends, weight_air_te: 2, weight_water_te: 1.8, length_m: 3.6, width_m: 1.2, height_m: 0.4 };
  const t3End = { ...ends, weight_air_te: 0.006, weight_water_te: 0.0055, length_m: 1.04, width_m: 1.04, height_m: 0.00104 };
  test.each([[t1End, 'cds_y', 1.15], [t3End, 'ca_plate_x', 1]])('a ratio at a table end within 1e-9 is on the table (%#)',
    (args, key, expected) => {
      const reply = run(args);
      expect(reply.isError).toBe(false);
      expect(reply.structuredContent.result[key]).toBe(expected);
    });

  // Beyond the tolerance the ratio is still refused: 1.2 (1 - 1e-6) / 1.2 at T1 and 1000 (1 + 1e-6) at T3.
  test.each([
    [{ ...t1End, width_m: 1.2 * (1 - 1e-6) }, /table T1: ratio 1\.0000 is outside 1 to 1000/],
    [{ ...t3End, height_m: 0.00104 / (1 + 1e-6) }, /table T3: ratio 1000\.0010 is outside 1 to 1000/],
  ])('a ratio beyond a table end by 1e-6 is refused (%#)', (args, message) => {
    const reply = run(args);
    expect(reply.isError).toBe(true);
    expect(reply.content[0].text).toMatch(message);
  });

  // The endpoint calls keep the shared input domain: non-numbers in any field are refused.
  test.each(INPUTS)('%s of an endpoint call refuses values that are not finite numbers', field => {
    for (const bad of [true, null, NaN, '1.2 m', '2026-12-31', {}]) {
      expect([field, bad, run({ ...t1End, [field]: bad }).isError]).toEqual([field, bad, true]);
    }
  });

  test('golden case 3 is refused: the y-face L/D of 0.66 is outside table T1, named with its ratio', () => {
    const reply = run({ weight_air_te: 15, weight_water_te: 13, length_m: 12, width_m: 2.5, height_m: 1.2,
      perforation_pct: 40, xg_m: 0, yg_m: 0, zg_m: 0.6 });
    expect(reply.isError).toBe(true);
    expect(reply.content[0].text).toMatch(/length_m, width_m, height_m: table T1: ratio 0\.6588 is outside 1 to 1000/);
  });

  test('the rotational branch threshold is an input, 1.6 by default, with the 1/6 label note', () => {
    const envelope = run(CASES[0]).structuredContent;
    expect(envelope.result.rotation_branch_ratio).toBe(1.6);
    expect(envelope.assumptions.join(' ')).toMatch(/label reads 1\/6/);
    const moved = run({ ...cube, rotation_branch_ratio: 0.1 }).structuredContent;
    expect(moved.warnings.join(' ')).toMatch(/threshold is 0\.1/);
    expect(moved.result.carot_x).not.toBeCloseTo(run(cube).structuredContent.result.carot_x, 6);
  });

  test('references carry the DNV-RP-H103 (April 2011) locators of digitalmodel #7782; the CArot source stays not established', () => {
    const envelope = run(CASES[0]).structuredContent;
    const text = envelope.method.references.join(' ');
    expect(text).not.toMatch(/TO CONFIRM/);
    for (const locator of ['Table B-2, square rod parallel to flow', 'Table B-2, rectangular plate normal to flow direction',
      'Table A-2, rectangular plates, vertical motion', '4.6.2.4', '4.6.3.3', '4.6.4.1']) {
      expect([locator, text.includes(`DNV-RP-H103 (April 2011) ${locator}`)]).toEqual([locator, true]);
    }
    expect(text).toMatch(/4\.6\.2\.2 \(CD two to three times CDS\)/);
    expect(text).toMatch(/L\/D = 1000 point is a workbook extension/);
    expect(text).toMatch(/published source not established/);
    expect(envelope.assumptions.join(' ')).toMatch(/4\.6\.3\.3 is stated for heave; the workbook also applies it in x and y/);
    expect(JSON.stringify(envelope.method.citations)).not.toMatch(/TO CONFIRM/);
  });

  test('a submerged weight not below the weight in air is refused', () => {
    const reply = run({ ...CASES[0], weight_water_te: 6 });
    expect(reply.isError).toBe(true);
    expect(reply.content[0].text).toMatch(/weight_water_te: must be below weight_air_te/);
  });
});
