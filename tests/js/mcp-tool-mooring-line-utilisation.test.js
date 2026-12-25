/**
 * mooring_line_utilisation: tests specific to this tool. Shared checks run in mcp-server.test.js.
 *
 * Hand check, independent of the tool and the engine. A touchdown catenary of horizontal tension H
 * and submerged weight w (kN/m) that rises z to the fairlead has suspended arc s = sqrt(z (z + 2 H / w)),
 * reach x = (H / w) acosh(1 + z w / H) and fairlead tension T = H + w z (T² = H² + (w s)²).
 * With H = 500 kN, w = 100 kg/m x 9.81 / 1000 = 0.981 kN/m and z = 90 m: T = 500 + 88.29 = 588.29 kN,
 * s = 315.97962 m, x = 298.60252 m, so an 800 m line reaches 800 - s + x = 782.62290 m from the anchor
 * to the fairlead. Four such lines at 90° spacing are placed with the anchors that far out.
 * MBS 6,000 kN: intact, quasi-static (factor 1.0) the safety factor is 6000 / 588.29 = 10.199 against the
 * required 2.00 (ABS Position Mooring 2022, Section 3/7.7, Table 3). Damaged, one line removed, the engine
 * raises the other three by 4 / 3: 784.387 kN, safety factor 7.649 against the required 1.43.
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');

const W = 100 * 9.81 / 1000;
const H = 500;
const Z = 90;
const LENGTH = 800;
const ARC = Math.sqrt(Z * (Z + 2 * H / W));
const REACH = LENGTH - ARC + (H / W) * Math.acosh(1 + Z * W / H);
const FAIRLEAD_RADIUS = 40;

function spread() {
  const lines = [[1, 0], [0, 1], [-1, 0], [0, -1]].map(([cx, cy]) => ({
    fairlead_m: [FAIRLEAD_RADIUS * cx, FAIRLEAD_RADIUS * cy, -10],
    anchor_m: [(FAIRLEAD_RADIUS + REACH) * cx, (FAIRLEAD_RADIUS + REACH) * cy],
    length_m: LENGTH,
    submerged_kg_per_m: 100,
    mbs_kn: 6000,
  }));
  return { water_depth_m: 100, lines, condition: 'intact', dynamic_factor: 1 };
}

describe('mooring_line_utilisation', () => {
  const tool = TOOLS.find(t => t.name === 'mooring_line_utilisation');
  const { call } = server();
  const run = args => call('mooring_line_utilisation', args);
  const ok = args => run(args).structuredContent;
  const rel = (actual, expected, tol) => expect(Math.abs(actual - expected)).toBeLessThanOrEqual(tol * Math.abs(expected));

  test('the tool is listed', () => {
    expect(tool).toBeDefined();
  });

  test('the symmetric spread at zero offset agrees with the hand check', () => {
    const { result } = ok(spread());
    expect(result.lines).toHaveLength(4);
    for (const line of result.lines) {
      rel(line.pretension_kn, 588.29, 1e-9);
      rel(line.max_tension_kn, 588.29, 1e-9);
      rel(line.safety_factor, 6000 / 588.29, 1e-9);
      rel(line.utilisation_of_mbs, 588.29 / 6000, 1e-9);
      expect(line.required_safety_factor).toBe(2);
      expect(line.passes).toBe(true);
    }
    expect(result.analysis_method).toBe('quasi_static');
    rel(result.governing_utilisation, 588.29 * 2 / 6000, 1e-9);
  });

  test('one line lost raises the other three by 4/3 and applies the damaged factor', () => {
    const { result } = ok({ ...spread(), condition: 'damaged', damaged_line: 1 });
    expect(result.lines.map(l => l.line_number)).toEqual([2, 3, 4]);
    expect(result.load_increase_factor).toBeCloseTo(4 / 3, 12);
    for (const line of result.lines) {
      rel(line.max_tension_kn, 588.29 * 4 / 3, 1e-9);
      expect(line.required_safety_factor).toBe(1.43);
    }
  });

  test('a surge offset loads the line it moves away from and names it as governing', () => {
    // An offset of -5 m moves the fairlead of line 1 from x = 40 to x = 35, away from its anchor at x = +822.6.
    const { result } = ok({ ...spread(), offset_m: -5 });
    expect(result.governing_line).toBe(1);
    const [one, two, three, four] = result.lines;
    expect(one.max_tension_kn).toBeGreaterThan(588.29);
    expect(three.max_tension_kn).toBeLessThan(588.29);
    expect(two.max_tension_kn).toBeCloseTo(four.max_tension_kn, 9);
  });

  test('a dynamic factor above 1 selects the dynamic factor of the table', () => {
    const { result } = ok({ ...spread(), dynamic_factor: 1.5 });
    expect(result.analysis_method).toBe('dynamic');
    expect(result.lines[0].required_safety_factor).toBe(1.67);
    rel(result.lines[0].max_tension_kn, 588.29 * 1.5, 1e-9);
  });

  test.each([
    ['a damaged case without the lost line', { condition: 'damaged' }, /damaged_line must be specified/],
    ['a damaged line that is not in the list', { condition: 'damaged', damaged_line: 9 }, /must match exactly one line/],
    ['an offset that lifts a line off its anchor', { offset_m: -15 }, /outside the grounded catenary range/],
    ['a line too short for its rise', { lines: spread().lines.map(l => ({ ...l, length_m: 80 })) }, /rise below its length|grounded catenary range/],
  ])('%s is refused', (_, change, message) => {
    const reply = run({ ...spread(), ...change });
    expect(reply.isError).toBe(true);
    expect(reply.content[0].text).toMatch(message);
  });

  test('the result states that it is a screen and names the factor basis', () => {
    const envelope = ok(spread());
    expect(envelope.validity_range.join(' ')).toMatch(/not a mooring analysis/);
    expect(envelope.method.references.join(' ')).toMatch(/Table 3/);
  });
});
