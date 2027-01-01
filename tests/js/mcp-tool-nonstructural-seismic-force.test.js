/**
 * nonstructural_seismic_force: tests specific to this tool. Shared checks run in mcp-server.test.js.
 *
 * Comparators are ASCE 7-16 Eq. 13.3-1 to 13.3-3 written by hand, as in
 * tests/structural/test_equipment_support_8061.py of digitalmodel:
 * Fp = 0.4 ap SDS Wp / (Rp / Ip) (1 + 2 z / h), between 0.3 SDS Ip Wp and 1.6 SDS Ip Wp; vertical magnitude = 0.2 SDS Wp (13.3.1.2).
 * No expected value is read from the tool or the digitalmodel port.
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');

const CASE = { wp_kn: 100, sds: 1.0, ap: 2.5, rp: 6.0, ip: 1.5, z_m: 5, h_m: 10 };

describe('nonstructural_seismic_force', () => {
  const tool = TOOLS.find(t => t.name === 'nonstructural_seismic_force');
  const { call } = server();
  const ok = args => call('nonstructural_seismic_force', args).structuredContent;

  test('the tool is listed, ports the digitalmodel function and its example is the mid-height case', () => {
    expect(tool).toBeDefined();
    expect(tool.example).toEqual(CASE);
    expect(tool.portedFrom).toEqual(['digitalmodel.structural.equipment_support.nonstructural_seismic_force']);
  });

  test('Eq. 13.3-1 governs between the bounds: 0.4 x 2.5 x 100 / 4 x 2 = 50 kN', () => {
    const r = ok(CASE).result;
    expect(r.fp_equation_kn).toBeCloseTo(50, 12);
    expect(r.fp_min_kn).toBeCloseTo(45, 12);
    expect(r.fp_max_kn).toBeCloseTo(240, 12);
    expect(r.fp_kn).toBeCloseTo(50, 12);
    expect(r.governing).toBe('Eq. 13.3-1');
    expect(r.fv_kn).toBeCloseTo(20, 12);
  });

  test('direct calls require all seven finite numeric inputs within their schema bounds', () => {
    for (const field of tool.inputSchema.required) {
      const { [field]: omitted, ...rest } = CASE;
      expect(() => tool.compute(rest)).toThrow(field);
      for (const value of [true, false, null, NaN, Infinity, new Date(0), '2026-12-26', 'P1D', '1+2j', '1 kN', [], {}]) {
        expect(() => tool.compute({ ...CASE, [field]: value })).toThrow(field);
      }
    }
    expect(() => tool.compute({ ...CASE, ap: 0.5 })).toThrow('ap');
  });

  test('at roof level the minimum ap gives 48 kN and smaller factors are refused', () => {
    const roof = { ...CASE, rp: 2.5, ip: 1, z_m: 10 };
    expect(ok({ ...roof, ap: 1 }).result.fp_kn).toBe(48);
    const reply = call(tool.name, { ...roof, ap: 0.5 });
    expect(reply.isError).toBe(true);
    expect(reply.content[0].text).toContain('ap: must be at least 1');
  });

  test('fv_kn gives the magnitude of the concurrent component force under 13.3.1.2', () => {
    const { method, result } = ok(CASE);
    expect(result.fv_kn).toBe(20);
    expect(method.description).toContain('13.3.1.2');
    expect(method.references.join(' ')).toMatch(/13\.3\.1\.2.*±0\.2 SDS Wp/);
    expect(method.citations[0].section).toContain('13.3.1.2');
  });

  test('the vertical component force is a magnitude for both directions under 13.3.1.2', () => {
    const { result, method } = ok({ ...CASE, rp: 2.5, ip: 1, z_m: 10 });
    expect(result.fv_kn).toBe(20);
    expect(method.citations[0].section).toContain('13.3.1.2');
    expect(method.references).toContainEqual(expect.stringMatching(/13\.3\.1\.2.*±0\.2 SDS Wp/));
    expect(method.description).toMatch(/fv_kn.*magnitude.*upward.*downward/);
  });

  test('at grade a rigid component takes the lower bound 0.3 SDS Ip Wp', () => {
    const r = ok({ ...CASE, ap: 1.0, rp: 2.5, ip: 1.0, z_m: 0 }).result;
    expect(r.fp_equation_kn).toBeCloseTo(16, 12);
    expect(r.fp_kn).toBeCloseTo(30, 12);
    expect(r.governing).toBe('Eq. 13.3-3 (lower bound)');
  });

  test('above the roof z / h is capped at 1 and the upper bound 1.6 SDS Ip Wp governs', () => {
    const r = ok({ ...CASE, rp: 1.5, z_m: 12 }).result;
    expect(r.z_over_h).toBe(1);
    expect(r.fp_equation_kn).toBeCloseTo(300, 12);
    expect(r.fp_kn).toBeCloseTo(240, 12);
    expect(r.governing).toBe('Eq. 13.3-2 (upper bound)');
  });

  test('below the base z is taken as 0', () => {
    const r = ok({ ...CASE, ap: 1, rp: 1, ip: 1, z_m: -3 }).result;
    expect(r.z_over_h).toBe(0);
    expect(r.fp_equation_kn).toBeCloseTo(40, 12);
  });
});
