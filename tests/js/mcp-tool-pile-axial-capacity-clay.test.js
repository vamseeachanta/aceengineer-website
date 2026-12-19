/**
 * pile_axial_capacity_clay: tests specific to this tool. Shared checks run in mcp-server.test.js.
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');

describe('pile_axial_capacity_clay', () => {
  test('pile_axial_capacity_clay is continuous at a strength ratio of 1 and caps alpha at 1', () => {
    const at = (su, sv) => server().call('pile_axial_capacity_clay', {
      outside_diameter_m: 1, embedded_length_m: 30, undrained_shear_strength_kpa: su, effective_overburden_kpa: sv, tip_condition: 'plugged',
    }).structuredContent;
    expect(at(100, 100).result.alpha).toBe(0.5);
    expect(at(100, 99.999999).result.alpha).toBeCloseTo(0.5, 7);
    expect(at(50, 200).result.alpha).toBe(1);
    expect(at(50, 200).warnings).toEqual([]);
    expect(at(40, 200).result.alpha).toBe(1);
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

    // Hand calculation: shaft 50 x 3 pi x 10 = 1500 pi; plugged 900 x 2.25 pi = 2025 pi;
    // t = 0.15 m gives r = 0.9 and 2025 pi x 0.19 + 1500 pi x 0.9 = 1734.75 pi kN.
    expect(tip({ tip_condition: 'plugged' }).end_bearing_kn).toBeCloseTo(2025 * Math.PI, 6);
    expect(tip({ tip_condition: 'closed' }).end_bearing_kn).toBeCloseTo(2025 * Math.PI, 6);
    expect(tip({ wall_thickness_m: 0.15 })).toMatchObject({ tip_condition: 'unplugged' });
    expect(tip({ wall_thickness_m: 0.15 }).end_bearing_kn).toBeCloseTo(1734.75 * Math.PI, 6);
    const bound = tip({ tip_condition: 'open_lower_bound' }).end_bearing_kn;
    expect(bound).toBeCloseTo(1500 * Math.PI, 6);
    for (const wall of [0.001, 0.01, 0.04, 0.1, 0.25]) {
      expect(tip({ wall_thickness_m: wall }).end_bearing_kn).toBeGreaterThanOrEqual(bound);
    }
  });
});
