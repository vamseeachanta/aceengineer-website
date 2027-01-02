/**
 * pile_axial_capacity_clay: tests specific to this tool. Shared checks run in mcp-server.test.js.
 */
const { golden, server, TOOLS } = require('./mcp-tools/_helpers');

describe('pile_axial_capacity_clay', () => {
  test('tool_details checks the depth-averaged capacity of the golden example', () => {
    const tool = TOOLS.find(t => t.name === 'pile_axial_capacity_clay');
    const example = golden.cases.find(c => c.tool === tool.name && c.outcome);
    const { result } = example.outcome;
    const { entry, worked_example } = server().call('tool_details', { tool: tool.name }).structuredContent.result;
    expect(worked_example.arguments).toEqual(example.arguments);
    expect(worked_example.result.total_capacity_kn).toBeCloseTo(result.total_capacity_kn, 8);
    const { comparator } = entry.checked_against;
    expect(comparator).toContain(`total is ${result.total_capacity_kn.toFixed(3)} kN`);
    expect(comparator).toContain('alpha_method_capacity_multilayer');
    expect(comparator).toContain(result.alpha.toFixed(6));
    expect(comparator).toContain(`${result.shaft_friction_kn.toFixed(3)} kN`);
    expect(comparator).toContain(`${result.end_bearing_kn.toFixed(3)} kN`);
    const ratio = 1 - 2 * example.arguments.wall_thickness_m / example.arguments.outside_diameter_m;
    const unplugged = result.end_bearing_kn * (1 - ratio ** 2) + result.shaft_friction_kn * ratio;
    expect(comparator).toContain(`${unplugged.toFixed(3)} kN`);
    expect(entry.checked_against).toEqual(tool.evidence.checked_against);
  });

  test('uniform clay with no surcharge integrates local adhesion down the shaft', () => {
    const out = server().call('pile_axial_capacity_clay', {
      outside_diameter_m: 1, embedded_length_m: 20, undrained_shear_strength_kpa: 200,
      effective_overburden_kpa: 100, bearing_capacity_factor: 9, tip_condition: 'closed',
    }).structuredContent;
    // Integral of 0.5 (z/20)^0.25 over the embedment divided by 20.
    expect(out.result.alpha).toBeCloseTo(0.4, 12);
    expect(out.result.shaft_friction_kn).toBeCloseTo(1600 * Math.PI, 8);
    expect(out.result.end_bearing_kn).toBeCloseTo(450 * Math.PI, 8);
    expect(out.result.total_capacity_kn).toBeCloseTo(2050 * Math.PI, 8);
    expect(out.assumptions.join(' ')).toMatch(/zero surface surcharge/i);
  });

  test('the depth average is continuous at the branch and the cap only applies locally', () => {
    const at = (su, sv) => server().call('pile_axial_capacity_clay', {
      outside_diameter_m: 1, embedded_length_m: 30, undrained_shear_strength_kpa: su, effective_overburden_kpa: sv, tip_condition: 'plugged',
    }).structuredContent;
    expect(at(100, 50).result.alpha).toBeCloseTo(0.4, 12);
    expect(at(100, 50.000001).result.alpha).toBeCloseTo(0.4, 7);
    // Integral through the first two branches = 2/5 + 7/3 = 41/15.
    expect(at(100, 200).result.alpha).toBeCloseTo(41 / 60, 12);
    expect(at(100, 200).warnings).toEqual([]);
    expect(at(40, 200).result.alpha).toBeCloseTo((41 / 15 + 6) / 10, 12);
    expect(at(40, 200).warnings.join(' ')).toMatch(/capped at 1\.0/);
    expect(at(120, 30).warnings.join(' ')).toMatch(/above 3/);
  });

  test('pile_axial_capacity_clay states the tip basis and refuses non-finite arithmetic', () => {
    const tool = TOOLS.find(t => t.name === 'pile_axial_capacity_clay');
    const envelope = server().call(tool.name, tool.example).structuredContent;
    expect(envelope.method.citations[0]).toMatchObject({ code_id: 'api-rp-2geo', section: '8.1.3', revision: null });
    expect(envelope.method.citations[1].section).toBe('8.1.2');
    expect(envelope.assumptions.join(' ')).toMatch(/lesser of.*plugged.*unplugged/);
    expect(() => tool.compute({ ...tool.example, embedded_length_m: NaN })).toThrow(/numeric range/);
  });

  test('pile_axial_capacity_clay never takes an open-ended pile as plugged by default', () => {
    const base = {
      outside_diameter_m: 3, embedded_length_m: 10, undrained_shear_strength_kpa: 100, effective_overburden_kpa: 100,
    };
    const { call } = server();
    const tip = extra => call('pile_axial_capacity_clay', { ...base, ...extra }).structuredContent.result;
    expect(call('pile_axial_capacity_clay', base).isError).toBe(true);
    const tool = TOOLS.find(t => t.name === 'pile_axial_capacity_clay');
    expect(() => tool.compute(base)).toThrow(/not taken as plugged/);

    // Integrate to x = 2, then use the shaft resistance for internal friction too.
    const mean = (0.4 + (2 * Math.SQRT2 - 1) / 3) / 2;
    const shaft = mean * 3000 * Math.PI;
    expect(tip({ tip_condition: 'plugged' }).end_bearing_kn).toBeCloseTo(2025 * Math.PI, 6);
    expect(tip({ tip_condition: 'closed' }).end_bearing_kn).toBeCloseTo(2025 * Math.PI, 6);
    expect(tip({ wall_thickness_m: 0.15 })).toMatchObject({ tip_condition: 'unplugged' });
    expect(tip({ wall_thickness_m: 0.15 }).end_bearing_kn).toBeCloseTo(2025 * Math.PI * 0.19 + 0.9 * shaft, 6);
    const bound = tip({ tip_condition: 'open_lower_bound' }).end_bearing_kn;
    expect(bound).toBeCloseTo(shaft, 6);
    for (const wall of [0.001, 0.01, 0.04, 0.1, 0.25]) {
      expect(tip({ wall_thickness_m: wall }).end_bearing_kn).toBeGreaterThanOrEqual(bound);
    }
  });
});
