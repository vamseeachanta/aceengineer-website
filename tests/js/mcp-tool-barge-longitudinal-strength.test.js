'use strict';

const { server, toolNamed } = require('./mcp-tools/_helpers');

const name = 'barge_longitudinal_strength';
const { example } = toolNamed(name);
const call = changes => server().call(name, { ...example, ...changes });
const strip = (x, w, b) => ({ x_end_m: x, weight_t_per_m: w, buoyancy_t_per_m: b });

test('Fig. 51.3 has its largest moment inside the second strip from aft', () => {
  // Barrass and Derrett, sixth edition, pp. 439–441. Reverse the plot signs
  // to integrate weight minus buoyancy. The second slope is +7 tf/m.
  const { result: r } = call({}).structuredContent;
  expect(r.displacement_t).toBe(1216);
  expect(r.max_shear_t).toBe(-40);
  expect(r.x_max_shear_m).toBe(8);
  expect(r.x_max_bending_moment_m).toBeCloseTo(8 + 40 / 7, 12);
  expect(r.max_bending_moment_t_m).toBeCloseTo(-274.3, 1);
  // Independent elastic check on the fictitious section.
  const inertia = 2 * 0.1 * 2 ** 2 + 0.08;
  const stress = (160 + 40 ** 2 / 14) * 9.81 / (1000 * inertia / 2);
  expect(r.deck_stress_mpa).toBeCloseTo(stress, 12);
  expect(r.bottom_stress_mpa).toBeCloseTo(stress, 12);
  expect(r.utilisation).toBeCloseTo(stress / example.allowable_stress_mpa, 12);
});

test('block buoyancy gives hogging and the smaller bottom modulus governs', () => {
  const { result: r, method, warnings } = call({
    strips: [strip(8, 10, 0), strip(24, 10, 20), strip(32, 10, 0)],
    section_elements: [...example.section_elements, { name: 'deck stiffeners', z_m: 3.5, area_m2: 0.04, i_self_m4: 0.0002 }],
    allowable_stress_mpa: 7, rule_edition: 'Synthetic test, revision C',
  }).structuredContent;
  expect(r.max_bending_moment_t_m).toBe(80 * 16 / 2);
  expect(r.x_max_bending_moment_m).toBe(16);
  expect(r.max_shear_t).toBe(80);
  expect(r.x_max_shear_m).toBe(8); // first of two equal magnitudes
  expect(r.neutral_axis_m).toBeCloseTo(2.2, 12);
  expect(r.inertia_m4).toBeCloseTo(0.88 + 0.26 * 0.2 ** 2 + 0.04 * 1.3 ** 2 + 0.0002, 12);
  expect(r.bottom_stress_mpa).toBeGreaterThan(r.deck_stress_mpa);
  expect(r.utilisation).toBeCloseTo(r.bottom_stress_mpa / 7, 12);
  expect(method.references.join(' ')).toContain('Synthetic test, revision C');
  expect(warnings.join(' ')).toMatch(/Still water only.*midship deflection/);
  expect(Object.keys(r).join(' ')).not.toMatch(/deflection|wave/);
});

test('force closure accepts equality and names the excess buoyancy outside tolerance', () => {
  // Integer loads put the exact boundary at 32 tf without subtraction noise.
  const run = delta => call({ strips: [strip(32, 1e9, 1e9 + delta)] });
  expect(run(1).isError).toBe(false);
  const bad = run(2);
  expect(bad.isError).toBe(true);
  expect(bad.content[0].text).toContain('Weight minus buoyancy is -64 t (limit ±32 t)');
});

test('moment closure is independent of force closure and uses the whole span', () => {
  // Equal opposing loads give zero net force. The moment is delta × 16².
  const run = delta => call({ strips: [strip(16, 1e9, 1e9 - delta), strip(32, 1e9, 1e9 + delta)] });
  expect(run(4).isError).toBe(false);
  const bad = run(5);
  expect(bad.isError).toBe(true);
  expect(bad.content[0].text).toMatch(/Weight minus buoyancy is 0 t.*Forward end moment is 1280 t·m \(limit ±1024 t·m\)/);
});

test('the report identifies the barge dimensions and longitudinal material', () => {
  const { renderReport } = require('../../scripts/mcp-report');
  const report = renderReport(JSON.stringify(call({}).structuredContent));
  // Without youngs_modulus_gpa the report lists it as not supplied, so the line reads "Other inputs".
  const inputs = report.match(/(?:Other inputs|Inputs) as supplied:[^<]+/)[0];
  expect(inputs).toContain('Barge breadth');
  expect(inputs).toContain('Depth to deck');
  expect(report).toContain('Longitudinal section elements');
});

test('midship deflection matches the moment-area hand check (digitalmodel#9477)', () => {
  // 100 m barge, buoyancy 10 t/m, weight 6, 14, 6 t/m over 25, 50, 25 m.
  // M(50) = -2500 t·m (sagging); midship sits below the end chord by
  // integral_0^50 x M dx / EI = -6 640 625/3 t·m³ / EI.
  const { result: r, warnings } = call({
    length_m: 100, barge_breadth_m: 20,
    strips: [strip(25, 6, 10), strip(75, 14, 10), strip(100, 6, 10)],
    youngs_modulus_gpa: 200,
  }).structuredContent;
  const inertia = 2 * 0.1 * 2 ** 2 + 0.08;
  const expected = -6640625 / 3 * 9.81e3 / (200e9 * inertia);
  expect(r.max_bending_moment_t_m).toBeCloseTo(-2500, 9);
  expect(r.midship_x_m).toBe(50);
  expect(r.midship_deflection_m).toBeCloseTo(expected, 12);
  expect(r.midship_deflection_m).toBeLessThan(0);
  expect(r.max_deflection_m).toBeCloseTo(expected, 12);
  expect(r.x_max_deflection_m).toBe(50);
  expect(r.youngs_modulus_gpa).toBe(200);
  expect(warnings.join(' ')).not.toMatch(/deflection is not computed/);
});

test('deflection halves when E doubles and hogging lifts midship', () => {
  const hog = e => call({ strips: [strip(8, 10, 0), strip(24, 10, 20), strip(32, 10, 0)], youngs_modulus_gpa: e })
    .structuredContent.result;
  expect(hog(210).midship_deflection_m).toBeGreaterThan(0);
  expect(hog(420).midship_deflection_m).toBeCloseTo(hog(210).midship_deflection_m / 2, 15);
  expect(call({ youngs_modulus_gpa: 0 }).isError).toBe(true);
});

test('largest deflection is found between stations, as with subdivided strips (digitalmodel#9500)', () => {
  // Website #815 review case: net load 14, -28/3, 2/3 t/m over 0-10, 10-30 and
  // 30-100 m, buoyancy 10 t/m, E = 200 GPa and I = 2 x 0.125 x 2² = 1 m⁴.
  // Station sampling gave 0.051571 m at 50 m; digitalmodel #9500 gives
  // 0.054451 m at 39.586 m, the value with 100 sub-strips per strip.
  const spans = [[0, 10, 14], [10, 30, -28 / 3], [30, 100, 2 / 3]];
  const strips = n => spans.flatMap(([x0, x1, net]) =>
    Array.from({ length: n }, (_, k) => strip(x0 + (x1 - x0) * (k + 1) / n, 10 + net, 10)));
  const run = n => call({
    length_m: 100, barge_breadth_m: 20,
    section_elements: [{ name: 'bottom', z_m: 0, area_m2: 0.125 }, { name: 'deck', z_m: 4, area_m2: 0.125 }],
    strips: strips(n), youngs_modulus_gpa: 200,
  }).structuredContent.result;
  const coarse = run(1);
  const fine = run(100);
  expect(coarse.inertia_m4).toBeCloseTo(1, 15);
  expect(coarse.midship_deflection_m).toBeCloseTo(fine.midship_deflection_m, 12);
  expect(coarse.max_deflection_m).toBeCloseTo(0.054451, 6);
  expect(coarse.x_max_deflection_m).toBeCloseTo(39.586, 3);
  expect(Math.abs(coarse.max_deflection_m - fine.max_deflection_m)).toBeLessThan(1e-6 * Math.abs(fine.max_deflection_m));
  expect(Math.abs(coarse.x_max_deflection_m - fine.x_max_deflection_m)).toBeLessThan(0.5);
  expect([0, 10, 30, 50, 100]).not.toContain(coarse.x_max_deflection_m);
});

// Box barge poised on a cosine wave (digitalmodel box_barge_wave_bending, #9495, #9497).
// Hand check: a uniform box on a cosine wave one hull length long carries no
// still-water moment, so its midship moment is rho B H L² / (4 pi²) and its
// largest shear rho B H L / (4 pi) at the quarter points.
const RHO = 1.025;
// The JSON round trip drops fields set to undefined, as a client would.
const boxBarge = (wave, strips = [{ x_end_m: 100, weight_t_per_m: 82 }]) => call(JSON.parse(JSON.stringify({
  length_m: 100, barge_breadth_m: 20, barge_depth_m: 8,
  section_elements: [
    { name: 'bottom', z_m: 0, area_m2: 0.4 },
    { name: 'deck', z_m: 8, area_m2: 0.4 },
    { name: 'sides', z_m: 4, area_m2: 0.16, i_self_m4: 0.85 },
  ],
  strips, allowable_stress_mpa: 150, rule_edition: 'Synthetic test, revision W',
  water_density_t_m3: RHO, wave_height_m: 5, wave_length_m: 100, ...wave,
})));

test('uniform box barge hogging on a hull-length wave matches rho B H L² / (4 pi²)', () => {
  const { result: r, warnings, method } = boxBarge({ wave_case: 'hogging' }).structuredContent;
  const moment = RHO * 20 * 5 * 100 ** 2 / (4 * Math.PI ** 2); // 25 963.5 t·m
  expect(Math.abs(r.max_bending_moment_t_m / moment - 1)).toBeLessThan(1e-4);
  expect(r.x_max_bending_moment_m).toBeCloseTo(50, 9);
  expect(Math.abs(Math.abs(r.max_shear_t) / (RHO * 20 * 5 * 100 / (4 * Math.PI)) - 1)).toBeLessThan(1e-4);
  expect(r.displacement_t).toBeCloseTo(8200, 9);
  expect(r.wave_case).toBe('hogging');
  expect(r.mean_draft_m).toBeCloseTo(4, 9);
  expect(r.trim_slope).toBeCloseTo(0, 12);
  expect(r.min_draft_m).toBeCloseTo(1.5, 9);
  expect(r.max_draft_m).toBeCloseTo(6.5, 9);
  expect(warnings.join(' ')).toMatch(/cosine wave/);
  expect(warnings.join(' ')).not.toMatch(/Still water only/);
  expect(method.description).toMatch(/cosine wave/);
  expect(method.references.join(' ')).toMatch(/Principles of Naval Architecture/);
});

test('sagging is the mirror of hogging', () => {
  const { result: r } = boxBarge({ wave_case: 'sagging' }).structuredContent;
  expect(Math.abs(r.max_bending_moment_t_m / (-RHO * 20 * 5 * 100 ** 2 / (4 * Math.PI ** 2)) - 1)).toBeLessThan(1e-4);
  expect(r.wave_case).toBe('sagging');
});

test('the still case solves the box buoyancy and equals the strip integration', () => {
  // Displacement 8200 t, draft 4.0 m. M(50) = -11 × 25² - 550 × 25 + 11 × 25² = -13 750 t·m.
  const three = [
    { x_end_m: 25, weight_t_per_m: 60 }, { x_end_m: 75, weight_t_per_m: 104 }, { x_end_m: 100, weight_t_per_m: 60 },
  ];
  const { result: r } = boxBarge({ wave_case: 'still', wave_height_m: undefined, wave_length_m: undefined }, three).structuredContent;
  expect(r.max_bending_moment_t_m).toBeCloseTo(-13750, 6);
  expect(r.mean_draft_m).toBeCloseTo(4, 9);
});

test('wave mode refuses supplied buoyancy, a missing wave and a waterline over the deck', () => {
  const refused = res => { expect(res.isError).toBe(true); return res.content[0].text; };
  expect(refused(boxBarge({ wave_case: 'hogging' }, [strip(100, 82, 82)]))).toMatch(/buoyancy_t_per_m/);
  expect(refused(boxBarge({ wave_case: 'hogging', wave_height_m: undefined }))).toMatch(/wave_height_m/);
  expect(refused(boxBarge({ wave_case: 'hogging', wave_height_m: 9 }))).toMatch(/uncovers the bottom/);
  // 123 t/m floats at 6.0 m; a 5 m wave takes the crest to 8.5 m over an 8 m deck.
  expect(refused(boxBarge({ wave_case: 'hogging' }, [{ x_end_m: 100, weight_t_per_m: 123 }]))).toMatch(/deck edge/);
  expect(refused(call({ strips: [{ x_end_m: 32, weight_t_per_m: 38 }] }))).toMatch(/buoyancy_t_per_m/);
  expect(refused(call({ wave_height_m: 2 }))).toMatch(/Give wave_case with wave_height_m/);
  expect(refused(boxBarge({ wave_case: 'sagging', water_density_t_m3: undefined }))).toMatch(/water_density_t_m3/);
});
