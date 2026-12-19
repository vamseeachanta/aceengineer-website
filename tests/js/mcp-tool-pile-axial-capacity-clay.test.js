/**
 * pile_axial_capacity_clay: tests specific to this tool. Shared checks run in mcp-server.test.js.
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');

describe('pile_axial_capacity_clay', () => {
  test('pile_axial_capacity_clay is continuous at a strength ratio of 1 and caps alpha at 1', () => {
    const at = (su, sv) => server().call('pile_axial_capacity_clay', {
      outside_diameter_m: 1, embedded_length_m: 30, undrained_shear_strength_kpa: su, effective_overburden_kpa: sv,
    }).structuredContent;
    expect(at(100, 100).result.alpha).toBe(0.5);
    expect(at(100, 99.999999).result.alpha).toBeCloseTo(0.5, 7);
    expect(at(50, 200).result.alpha).toBe(1);
    expect(at(50, 200).warnings).toEqual([]);
    expect(at(40, 200).result.alpha).toBe(1);
    expect(at(40, 200).warnings.join(' ')).toMatch(/capped at 1\.0/);
    expect(at(120, 30).warnings.join(' ')).toMatch(/above 3/);
  });

  test('pile_axial_capacity_clay states the plugged tip basis and refuses non-finite arithmetic', () => {
    const tool = TOOLS.find(t => t.name === 'pile_axial_capacity_clay');
    const envelope = server().call(tool.name, tool.example).structuredContent;
    expect(envelope.method.citations[0]).toMatchObject({ code_id: 'api-rp-2geo', section: '8.1.3', revision: null });
    expect(envelope.assumptions.join(' ')).toMatch(/gross tip area.*fully plugged/);
    expect(() => tool.compute({ ...tool.example, embedded_length_m: NaN })).toThrow(/numeric range/);
  });
});
