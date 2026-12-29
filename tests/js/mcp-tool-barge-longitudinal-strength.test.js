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
  const inputs = report.match(/Inputs as supplied:[^<]+/)[0];
  expect(inputs).toContain('Barge breadth');
  expect(inputs).toContain('Depth to deck');
  expect(report).toContain('Longitudinal section elements');
});
