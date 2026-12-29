/**
 * jtube_pull_in: tests specific to this tool. Shared checks run in mcp-server.test.js.
 */
const { server, toolNamed } = require('./mcp-tools/_helpers');

const tool = toolNamed('jtube_pull_in');
const EX = tool.example;
const PRODUCT = EX.line[0];
const envelope = args => {
  const reply = server().call(tool.name, args);
  if (reply.isError) throw new Error(reply.content[0].text);
  return reply.structuredContent;
};
const result = args => envelope(args).result;
const unitWarnings = reply => reply.warnings.filter(w => /^Check the unit/.test(w));
const bend = (radius_m, start_inclination_deg, end_inclination_deg) => ({ kind: 'bend', radius_m, start_inclination_deg, end_inclination_deg });
const straight = (length_m, inclination_deg) => ({ kind: 'straight', length_m, inclination_deg });
const product = change => [{ ...PRODUCT, ...change }];

test('friction, back tension and clearance are required with a basis, and nothing has a default', () => {
  for (const key of ['friction', 'back_tension', 'radial_clearance']) expect(tool.inputSchema.required.filter(f => f.startsWith(key))).toHaveLength(2);
  expect(JSON.stringify(tool.inputSchema)).not.toContain('"default"');
});

test('the four parts add up to the top tension, and each piece starts where the last one ended', () => {
  const r = result({ ...EX, path: [straight(5, 45), bend(4, 45, 90), straight(30, 90), bend(6, 90, 45), bend(6, 45, 90)], line: product({ length_m: 60 }) });
  const parts = Object.values(r.components_kn).reduce((a, b) => a + b);
  expect(parts).toBeCloseTo(r.top_tension_kn, 9);
  r.segments.slice(1).forEach((s, i) => expect(s.start_tension_kn).toBe(r.segments[i].end_tension_kn));
});

test('without friction the top tension is the back tension plus weight times rise', () => {
  const r = result({ ...EX, friction_coefficient: 0 });
  expect(r.top_tension_kn).toBeCloseTo(20 + 10 * 0.5 + 5 * Math.cos(Math.PI / 6) + 20, 10);
});

test.each([
  // Without friction T(0) = 2.97 + 100 (cos 14° - 1) = -0.000427 kN.
  [-14, 0, 2.97],
  // With friction the near-zero minimum shifts to about -atan(0.2).
  [-30, 0.2, 5.49713],
])('compression between samples is refused from %s degrees', (start, mu, back) => {
  const args = { ...EX, path: [bend(50, start, 90)], line: product({ length_m: 110, submerged_weight_kn_m: 2 }),
    friction_coefficient: mu, back_tension_kn: back };
  expect(() => result(args)).toThrow(/carry compression/);
  expect(result({ ...args, back_tension_kn: back + 0.001 }).top_tension_kn).toBeGreaterThan(0);
});

test('the straight-run method adds friction even when the line is buoyant', () => {
  const reply = envelope({ ...EX, path: [straight(10, 0)], line: product({ submerged_weight_kn_m: -1 }),
    friction_coefficient: 0.3, back_tension_kn: 10 });
  expect(reply.result.top_tension_kn).toBe(13);
  expect(reply.method.description).toContain('μ |w cos φ| L');
});

test('without weight the tension follows the capstan relation over bends of either hand', () => {
  const path = [bend(4, 0, 90), bend(6, 90, 45), bend(6, 45, 90)];
  const r = result({ ...EX, path, line: product({ submerged_weight_kn_m: 0 }), friction_coefficient: 0.2, back_tension_kn: 100 });
  expect(r.top_tension_kn).toBeCloseTo(100 * Math.exp(0.2 * Math.PI), 9);
});

test('the closed form solves the equilibrium equation, also where the line changes sides', () => {
  const [R, w, mu, T0] = [4, 0.8, 0.2, 0.5];
  const r = result({ ...EX, path: [bend(R, 45, 90)], line: product({ submerged_weight_kn_m: w }), friction_coefficient: mu, back_tension_kn: T0 });
  expect(r.segments[0].contact_switch_inclinations_deg).toHaveLength(1);
  // Fourth-order Runge-Kutta in arc length on dT/ds = w sin(phi) + mu |T / R - w cos(phi)|.
  const slope = (s, T) => { const phi = Math.PI / 4 + s / R; return w * Math.sin(phi) + mu * Math.abs(T / R - w * Math.cos(phi)); };
  const n = 20000;
  const h = R * Math.PI / 4 / n;
  let T = T0;
  for (let i = 0; i < n; i += 1) {
    const s = i * h;
    const k1 = slope(s, T);
    const k2 = slope(s + h / 2, T + h * k1 / 2);
    const k3 = slope(s + h / 2, T + h * k2 / 2);
    const k4 = slope(s + h, T + h * k3);
    T += h * (k1 + 2 * k2 + 2 * k3 + k4) / 6;
  }
  expect(Math.abs(r.top_tension_kn / T - 1)).toBeLessThan(1e-8);
});

describe('the verdict covers bending alone', () => {
  const quarter = { ...EX, path: [bend(5, 0, 90)], friction_coefficient: 0.2, radial_clearance_m: 0.2, allowable_bending_stress_mpa: 73 };
  const tightStress = 500 * 0.15 / (4.8 * Math.PI * (0.3 ** 4 - 0.25 ** 4) / 64) / 1000;

  test('zero contact uses the tighter radius for either bend direction', () => {
    for (const start of [180, 0]) {
      const r = result({ ...quarter, path: [bend(5, start, 90)], back_tension_kn: 0, line: product({ length_m: 8, submerged_weight_kn_m: 0 }) });
      expect(r.peak_bending_stress_mpa).toBeCloseTo(tightStress, 8);
      expect(r.bending_pass_fail).toBe('FAIL');
      expect(r.segments[0]).toMatchObject({ max_contact_kn_m: 0, intrados_contact: false, extrados_contact: false });
    }
  });

  test('inner contact in a later section sets the radius for the whole bend', () => {
    const line = [{ ...PRODUCT, length_m: 2.5 }, { ...PRODUCT, name: 'tail', length_m: 6, bending_stiffness_kn_m2: 200 }];
    const r = result({ ...quarter, line, back_tension_kn: 1 });
    expect(r.segments.map(s => s.intrados_contact)).toEqual([false, true]);
    expect(r.segments.map(s => s.product_radius_m)).toEqual([4.8, 4.8]);
    expect(r.peak_bending_stress_mpa).toBeCloseTo(tightStress, 8);
    expect(r.bending_pass_fail).toBe('FAIL');
  });

  test('missing product properties leave bending stress unknown', () => {
    const args = { ...quarter, back_tension_kn: 10, radial_clearance_m: 0.1, allowable_bending_stress_mpa: 70 };
    const reply = envelope({ ...args, line: [{ name: 'product', length_m: 8, submerged_weight_kn_m: 1 }] });
    expect(reply.result.peak_bending_stress_mpa).toBeNull();
    expect(reply.warnings.join(' ')).toMatch(/bending stress.*unknown/i);
    expect(result(args).bending_pass_fail).toBe('FAIL');
  });

  test('it is absent, with a warning, when there is nothing to compare', () => {
    const { allowable_bending_stress_mpa: _a, allowable_basis: _b, ...open } = EX;
    const wire = [{ name: 'wire', length_m: 60, submerged_weight_kn_m: 0.1 }];
    for (const args of [open, { ...EX, line: wire }, { ...EX, path: [straight(20, 90)] }]) {
      const reply = envelope(args);
      expect(reply.result).not.toHaveProperty('bending_pass_fail');
      expect(reply.warnings.join(' ')).toMatch(/^NOT EVALUATED/);
    }
  });

  test('a section without diameters and EI in a bend is named', () => {
    const line = [{ ...PRODUCT, length_m: 12 }, { name: 'wire', length_m: 40, submerged_weight_kn_m: 0.1 }];
    expect(envelope({ ...EX, line }).warnings).toEqual([expect.stringMatching(/^Not in the bending check: wire,/)]);
  });

  test('the reply says what is left out, cites no standard and carries an empty review block', () => {
    const reply = envelope(EX);
    expect(reply.validity_range.join(' ')).toMatch(/Not covered: the extra force and contact where a stiff product is bent.*ovalisation.*vessel motion/);
    expect(reply.validity_range.join(' ')).toMatch(/No verdict is given on the pull force/);
    expect(reply.method).not.toHaveProperty('edition_basis');
    expect(reply.method.references.join(' ')).toMatch(/No standard or clause is cited/);
    expect(reply.review).toMatchObject({ status: 'provisional', reviewer: null, date: null, decision: null, change: null });
  });
});

describe('units', () => {
  test('mirrored bends both steepen from 30 to 40 degrees', () => {
    for (const arc of [bend(10, 150, 40), bend(10, 30, 140)]) {
      const r = result({ ...EX, path: [arc], line: product({ length_m: 20 }), friction_coefficient: 0.2, back_tension_kn: 10 });
      expect(r.peak_bending_stress_mpa).toBeCloseTo(36.8005, 4);
      expect(r.bending_pass_fail).toBe('PASS');
    }
  });

  test.each([
    ['inclinations in radians', { path: [straight(10, 0.5236), bend(5, 0.5236, 1.5708), straight(20, 1.5708)] }, 'path inclinations'],
    ['radius in km', { path: [bend(0.5, 0, 90)], radial_clearance_m: 0.01 }, 'path.radius_m'],
    ['lengths in km', { path: [straight(0.1, 90), bend(5, 90, 30)] }, 'path.length_m'],
    ['weight in kg/m', { line: product({ submerged_weight_kn_m: 10 }) }, 'line.submerged_weight_kn_m'],
    ['EI in N m2', { line: product({ bending_stiffness_kn_m2: 500000 }) }, 'line.bending_stiffness_kn_m2'],
    ['diameter in inches', { line: product({ outer_diameter_m: 2, inner_diameter_m: 1.8 }) }, 'line.outer_diameter_m'],
    ['back tension in N', { back_tension_kn: 20000 }, 'back_tension_kn'],
    ['friction in percent of a percent', { friction_coefficient: 0.0025 }, 'friction_coefficient'],
    ['clearance in metres that were inches', { radial_clearance_m: 4 }, 'radial_clearance_m'],
    ['allowable in psi', { allowable_bending_stress_mpa: 4800 }, 'allowable_bending_stress_mpa'],
  ])('%s gives a unit warning and no pass', (_label, change, field) => {
    const reply = envelope({ ...EX, ...change });
    expect(unitWarnings(reply)[0]).toContain(field);
    expect(unitWarnings(reply)[0]).toContain('ordinary range');
    expect(reply.result.bending_pass_fail).not.toBe('PASS');
  });

  // Ordinary pulls: a light cable, an umbilical with pull head and wire, and a rigid riser.
  test.each([
    ['cable', { path: [straight(3, 0), bend(3, 0, 90), straight(25, 90)], line: product({ length_m: 60, submerged_weight_kn_m: 0.25, outer_diameter_m: 0.14, inner_diameter_m: 0,
      bending_stiffness_kn_m2: 12 }), friction_coefficient: 0.4, back_tension_kn: 2, radial_clearance_m: 0.1, allowable_bending_stress_mpa: 50 }],
    ['umbilical', { path: [bend(8, 10, 90), straight(120, 90)], line: [{ ...PRODUCT, name: 'umbilical', length_m: 60, submerged_weight_kn_m: 0.5, outer_diameter_m: 0.18, inner_diameter_m: 0.02,
      bending_stiffness_kn_m2: 25 }, { name: 'pull head', length_m: 2, submerged_weight_kn_m: 3 }, { name: 'wire', length_m: 100, submerged_weight_kn_m: 0.05 }],
      friction_coefficient: 0.3, back_tension_kn: 30, radial_clearance_m: 0.15, allowable_bending_stress_mpa: 60 }],
    ['rigid riser', { path: [straight(20, 5), bend(120, 5, 90), straight(90, 90)], line: product({ name: 'riser', length_m: 400, submerged_weight_kn_m: 0.6, outer_diameter_m: 0.2191,
      inner_diameter_m: 0.1937, bending_stiffness_kn_m2: 9100 }), friction_coefficient: 0.3, back_tension_kn: 150, radial_clearance_m: 0.1, allowable_bending_stress_mpa: 358 }],
  ])('%s: no unit warning and a verdict', (_label, args) => {
    const reply = envelope({ ...EX, ...args });
    expect(unitWarnings(reply)).toEqual([]);
    expect(['PASS', 'FAIL']).toContain(reply.result.bending_pass_fail);
  });

  test('the modulus that EI and diameters imply is stated', () => {
    expect(envelope(EX).assumptions.join(' ')).toMatch(/average modulus of 2\.429 GPa for product\. Steel is about 207 GPa/);
  });
});
