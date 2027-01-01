/**
 * berthing_energy: tests specific to this tool. Shared checks run in mcp-server.test.js.
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');

describe('berthing_energy', () => {
  test('one fender takes the energy remaining after the hull softness allowance', () => {
    const { call } = server();
    const args = { displacement_t: 10000, approach_speed_m_s: 0.2, fender_rated_energy_kj: 190,
      mass_coefficient: 1.5, eccentricity_coefficient: 0.7 };
    const soft = call('berthing_energy', { ...args, softness_coefficient: 0.9 }).structuredContent;
    const rigid = call('berthing_energy', { ...args, softness_coefficient: 1 }).structuredContent;
    expect(soft.result.berthing_energy_kj).toBeCloseTo(189, 10);
    expect(soft.result.adequate).toBe(true);
    expect(rigid.result.berthing_energy_kj).toBeCloseTo(210, 10);
    expect(rigid.result.adequate).toBe(false);
    expect(soft.assumptions.join(' ')).toMatch(/one fender .*after .*hull deformation/i);
    expect(rigid.assumptions.join(' ')).toMatch(/no hull deformation/i);
  });

  test('the large fender warning qualifies the speed example when Ce is 1', () => {
    const { result, warnings } = server().call('berthing_energy', {
      displacement_t: 650000, approach_speed_m_s: 0.17, fender_rated_energy_kj: 11000,
      mass_coefficient: 1.5, eccentricity_coefficient: 1, softness_coefficient: 1,
    }).structuredContent;
    expect(result.berthing_energy_kj).toBeCloseTo(14088.75, 8);
    expect(result.adequate).toBe(false);
    expect(warnings.join(' ')).toMatch(/default coefficients.*0\.17 m\/s/);
  });

  test('berthing_energy names each default coefficient it used', () => {
    const { call } = server();
    const base = { displacement_t: 50000, approach_speed_m_s: 0.15, fender_rated_energy_kj: 700 };
    const all = call('berthing_energy', base).structuredContent.warnings.join(' ');
    expect(all).toMatch(/mass_coefficient, eccentricity_coefficient, softness_coefficient/);
    const one = call('berthing_energy', { ...base, mass_coefficient: 1.7, softness_coefficient: 1 }).structuredContent.warnings.join(' ');
    expect(one).toMatch(/used for eccentricity_coefficient\./);
    const none = call('berthing_energy', { ...base, mass_coefficient: 1.7, eccentricity_coefficient: 0.5, softness_coefficient: 1 });
    expect(none.structuredContent.warnings).toEqual([]);
  });

  test('berthing_energy states the scope of PIANC WG33 and refuses non-finite arithmetic', () => {
    const tool = TOOLS.find(t => t.name === 'berthing_energy');
    const envelope = server().call(tool.name, tool.example).structuredContent;
    expect(envelope.method.citations[0]).toMatchObject({ code_id: 'pianc-wg33', section: '4.2.1' });
    expect(envelope.assumptions.join(' ')).toMatch(/No factor for abnormal impact/);
    expect(() => tool.compute({ ...tool.example, displacement_t: NaN })).toThrow(/numeric range/);
  });
});
