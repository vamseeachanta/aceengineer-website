/**
 * pipe_bending_external_pressure: tests specific to this tool. Shared checks run in mcp-server.test.js.
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');

describe('pipe_bending_external_pressure', () => {
  test('pipe_bending_external_pressure reaches its limit at the Annex D limit strains', () => {
    const tool = TOOLS.find(t => t.name === 'pipe_bending_external_pressure');
    const psi = 0.006894757;
    // API RP 1111 (2009) Table D.4, line 2: OD, wall [in], SMYS, net pressure [psi], limit strain.
    for (const [od, wall, smys, net, strain] of [[8.625, 0.875, 70000, 1778, 0.0368], [8.625, 1.0, 65000, 1333, 0.0453]]) {
      const { result } = server().call(tool.name, {
        ...tool.example, outside_diameter_m: od * 0.0254, wall_thickness_m: wall * 0.0254, smys_mpa: smys * psi,
        external_pressure_mpa: net * psi, load_condition: 'in_place', bending_strain_percent: strain * 100 / 2,
      }).structuredContent;
      expect(Math.abs(result.utilisation - 1)).toBeLessThan(0.003);
    }
  });

  test('pipe_bending_external_pressure states its factors, the errata and the ovality warning', () => {
    const tool = TOOLS.find(t => t.name === 'pipe_bending_external_pressure');
    const at = changes => server().call(tool.name, { ...tool.example, ...changes }).structuredContent;
    const base = at({});
    expect(base.result.bending_safety_factor).toBe(3.33);
    expect(at({ load_condition: 'in_place' }).result.bending_safety_factor).toBe(2);
    expect(at({ manufacturing: 'dsaw' }).result.pressure_ratio).toBeCloseTo(base.result.pressure_ratio * 0.7 / 0.6, 12);
    expect(base.method.citations[0]).toMatchObject({ code_id: 'api-rp-1111-4t', revision: '2009', section: '4.3.2.2, equation (13)' });
    expect(base.assumptions.join(' ')).toMatch(/May 2011 errata/);
    expect(base.warnings).toEqual([]);
    expect(at({ ovality_percent: 0 }).warnings.join(' ')).toMatch(/Ovality is zero/);
    expect(() => tool.compute({ ...tool.example, smys_mpa: NaN })).toThrow(/numeric range/);
  });
});
