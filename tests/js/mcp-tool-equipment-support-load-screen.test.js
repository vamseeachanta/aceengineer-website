/**
 * equipment_support_load_screen: tests specific to this tool. Shared checks run in mcp-server.test.js.
 *
 * Comparators are written by hand from beam statics, ASCE 7-16 Eq. 13.3-1 to 13.3-3, the ASD combinations of
 * 2.4.1 and 2.4.5, Eq. 26.10-1 and 29.4-1, and AISC 360-16 F2.1 with Omega_b = 1.67 and Table B4.1b limits.
 * No expected value is read from the tool or the digitalmodel port.
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');

const IN3 = 0.0254 ** 3;
const KSI = 6.894757293168361e6;
const PSF = 0.45359237 * 9.80665 / 0.3048 ** 2 / 1000;
const CASE = {
  equipment_weight_kn: 100, footprint_length_m: 2, beam_spacing_m: 1.5, span_m: 4, sds: 1.0, importance_factor: 1.0,
  wind_speed_ms: 0, attachment_height_ratio: 0, ap: 1.0, rp: 2.5, cg_height_m: 1.0,
};

describe('equipment_support_load_screen', () => {
  const tool = TOOLS.find(t => t.name === 'equipment_support_load_screen');
  const { call } = server();
  const ok = args => call('equipment_support_load_screen', args).structuredContent;

  test('the tool is listed, ports the digitalmodel function and its example is the 100 kN skid', () => {
    expect(tool).toBeDefined();
    expect(tool.example).toEqual(CASE);
    expect(tool.portedFrom).toEqual(['digitalmodel.structural.equipment_support.equipment_support_load_screen']);
  });

  test('seismic example: Fp 30 kN (Eq. 13.3-3), combination 2.4.5 (8) governs at M = 71 x 6 / 8', () => {
    const { result: r, method } = ok(CASE);
    expect(method.references.join(' ')).toContain('2.4.5 (8) and (10)');
    expect(method.citations[0].section).toContain('2.4.5 combinations 8 and 10');
    expect(tool.catalog.page.basis).toContain('2.4.5');
    expect(r.seismic_fp_kn).toBeCloseTo(30, 12); // max(0.4 x 100 / 2.5, 0.3 x 100)
    expect(r.seismic_fp_governing).toBe('Eq. 13.3-3 (lower bound)');
    expect(r.governing_combination).toMatch(/^ASCE 7-16 2\.4\.5 \(8\)/);
    expect(r.governing_beam_load_kn).toBeCloseTo(1.14 * 50 + 0.7 * 30 / 1.5, 10); // 57 + 14
    expect(r.governing_beam_moment_knm).toBeCloseTo(71 * (2 * 4 - 2) / 8, 10);
    expect(r.governing_max_reaction_kn).toBeCloseTo(35.5, 10);
    expect(r.required_zx_in3).toBeCloseTo(1.67 * 53.25e3 / (50 * KSI) / IN3, 9);
    expect(r.combinations.map(c => c.combination.split(':')[0])).toEqual([
      'ASCE 7-16 2.4.1 (1)', 'ASCE 7-16 2.4.5 (8)', 'ASCE 7-16 2.4.5 (10)',
    ]);
    expect(r.uplift).toBe(false); // light beam (0.6 - 0.14) x 50 - 14 = 9 kN
  });

  test('the 16 psf minimum governs both wind rows and lifts the light support', () => {
    const out = ok({ ...CASE, equipment_weight_kn: 14, footprint_length_m: 4, beam_spacing_m: 2, span_m: 5,
      cg_height_m: 2, sds: 0, wind_speed_ms: 45, kz: 0.57, kd: 0.85, cf: 1.3, projected_area_m2: 10 });
    const wind = 16 * PSF * 10;
    const r = out.result;
    expect(r.wind_force_kn).toBeCloseTo(wind, 10);
    expect(r.combinations[1].beam_load_kn).toBeCloseTo(7 + 0.6 * wind, 10);
    expect(r.combinations[2].min_reaction_kn).toBeCloseTo((4.2 - 0.6 * wind) / 2, 10);
    expect(r.uplift).toBe(true);
    expect(out.warnings.join(' ')).toMatch(/uplift/);
    expect(out.method.references.join(' ')).toContain('29.7');
  });

  test('the beam equation uses equipment weight D and the factored lateral force H', () => {
    const { method } = ok(CASE);
    expect(method.description).toContain('equipment weight D');
    expect(method.description).toContain('P = kD D / 2 + H h / B');
  });

  test('85 ksi prompts a unit check without claiming a 65 ksi grade limit', () => {
    const warnings = ok({ ...CASE, fy_ksi: 85 }).warnings.join(' ');
    expect(warnings).toMatch(/fy_ksi.*MPa/);
    expect(warnings).not.toContain('65 ksi');
  });

  test('shortlist: compact shapes only, lightest first; flange limit 0.38 sqrt(29000 / 50)', () => {
    const r = ok(CASE).result;
    expect(r.flange_limit).toBeCloseTo(0.38 * Math.sqrt(580), 12);
    expect(r.web_limit).toBeCloseTo(3.76 * Math.sqrt(580), 12);
    expect(r.shortlist.map(s => s.designation)).toEqual(['W14x22', 'W21x44', 'W14x48']);
    // W14x90: 14.52 / (2 x 0.71) = 10.2 > 9.15; W8x31: 8 / 0.87 = 9.2 > 9.15
    expect(r.noncompact_excluded).toEqual(expect.arrayContaining(['W14x90', 'W12x65', 'W8x31']));
    expect(r.shortlist[0].utilisation).toBeCloseTo(r.required_zx_in3 / 33.2, 12);
  });

  test('a high centre of gravity lifts the light beam: 23 - 0.7 x 30 x 5 / 1.5 = -47 kN', () => {
    const out = ok({ ...CASE, cg_height_m: 5 });
    const stab = out.result.combinations.find(c => c.combination.startsWith('ASCE 7-16 2.4.5 (10)'));
    expect(stab.light_beam_load_kn).toBeCloseTo(-47, 10);
    expect(stab.min_reaction_kn).toBeCloseTo(-23.5, 10);
    expect(out.result.uplift).toBe(true);
    expect(out.warnings.join(' ')).toMatch(/uplift/);
  });

  test('wind only: qz = 0.00256 Kz Kd V^2 in psf and mph, F = qz G Cf Af', () => {
    const r = ok({ ...CASE, sds: 0, wind_speed_ms: 40, kz: 1.0, kd: 0.9, cf: 1.3, projected_area_m2: 3 }).result;
    const q = 0.00256 * 0.9 * (40 / 0.44704) ** 2 * PSF;
    expect(r.wind_qz_kpa).toBeCloseTo(q, 12);
    expect(r.wind_force_kn).toBeCloseTo(q * 0.85 * 1.3 * 3, 12);
    expect(r.seismic_fp_kn).toBeNull();
    expect(r.combinations.map(c => c.combination)).toEqual([
      'ASCE 7-16 2.4.1 (1): D', 'ASCE 7-16 2.4.1 (5): D + 0.6 W', 'ASCE 7-16 2.4.1 (7): 0.6 D + 0.6 W',
    ]);
  });

  test('a moment beyond the largest compact shape leaves the shortlist empty and says so', () => {
    const out = ok({ ...CASE, equipment_weight_kn: 5000, span_m: 12 });
    expect(out.result.shortlist).toEqual([]);
    expect(out.result.not_established).toContain('no compact shape in the catalogue carries the moment');
  });
});
