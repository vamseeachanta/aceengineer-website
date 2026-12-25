/**
 * berthing_energy: tests specific to this tool. Shared checks run in mcp-server.test.js.
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');

describe('berthing_energy', () => {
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
