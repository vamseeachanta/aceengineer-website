/**
 * fatigue_margin_screen: tests specific to this tool. Shared checks run in mcp-server.test.js.
 *
 * Comparators are the Shigley Ch. 6 stress-life closed forms, written by hand as in
 * tests/fatigue/test_fatigue_margin_8062.py of digitalmodel: modified Goodman 1 / n = sa / Se + sm / Sut;
 * Soderberg 1 / n = sa / Se + sm / Sy; Gerber n = (1/2) (Sut / sm)^2 (sa / Se) (-1 + sqrt(1 + (2 sm Se / (Sut sa))^2));
 * the S-N line through (1e3, f Sut) and (1e6, Se), so N = 10^(3 + 3 log10(f Sut / S) / log10(f Sut / Se)).
 * No expected value is read from the tool or from the digitalmodel port.
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');
const { answer } = require('../../scripts/mcp/report-answer');

// Synthetic steel part chosen for hand arithmetic: Sut 450 MPa (f = 0.9 holds below about 490 MPa), Se' 225 MPa, ka 0.8.
const CASE = {
  stress_amplitude_mpa: 200,
  mean_stress_mpa: 50,
  ultimate_strength_mpa: 450,
  yield_strength_mpa: 300,
  endurance_limit_mpa: 225,
  surface_and_size_factors: { ka: 0.8 },
  cycles: 100000,
};
const SE = 180; // 0.8 x 225

describe('fatigue_margin_screen', () => {
  const tool = TOOLS.find(t => t.name === 'fatigue_margin_screen');
  const { call } = server();
  const ok = args => call('fatigue_margin_screen', args).structuredContent;

  test('the tool is listed, ports the digitalmodel screen and its example is the hand-check part', () => {
    expect(tool).toBeDefined();
    expect(tool.example).toEqual(CASE);
    expect(tool.portedFrom).toEqual(['digitalmodel.fatigue.fatigue_margin.fatigue_margin_screen']);
  });

  test('Goodman, Gerber and Soderberg factors and first-cycle yield', () => {
    const r = ok(CASE).result;
    expect(r.corrected_endurance_limit_mpa).toBeCloseTo(SE, 12);
    expect(r.factor_of_safety.goodman).toBeCloseTo(1 / (200 / SE + 50 / 450), 12);
    expect(r.factor_of_safety.soderberg).toBeCloseTo(1 / (200 / SE + 50 / 300), 12);
    const g = 0.5 * (450 / 50) ** 2 * (200 / SE) * (-1 + Math.sqrt(1 + ((2 * 50 * SE) / (450 * 200)) ** 2));
    expect(r.factor_of_safety.gerber).toBeCloseTo(g, 12);
    expect(r.governing_criterion).toBe('soderberg');
    expect(r.first_cycle_yield_factor_of_safety).toBeCloseTo(300 / 250, 12);
  });

  test('Basquin life from the Goodman equivalent reversed stress, and the margin at 1e5 cycles', () => {
    const r = ok(CASE).result;
    const sRev = 200 / (1 - 50 / 450); // 225 MPa
    expect(r.equivalent_reversed_stress_mpa).toBeCloseTo(sRev, 12);
    expect(r.infinite_life).toBe(false);
    const logN = 3 + 3 * Math.log10(405 / sRev) / Math.log10(405 / SE);
    expect(Math.log10(r.life_cycles)).toBeCloseTo(logN, 10);
    // Sf(1e5) on the same line: log10 Sf = log10(405) - (2/3) log10(405 / 180)
    const sf = 10 ** (Math.log10(405) - (2 / 3) * Math.log10(405 / SE));
    expect(r.fatigue_strength_at_cycles_mpa).toBeCloseTo(sf, 9);
    expect(r.margin_of_safety).toBeCloseTo(sf / sRev - 1, 10);
  });

  test('Kt with notch sensitivity scales both stresses by Kf = 1 + q (Kt - 1)', () => {
    const r = ok({ ...CASE, stress_amplitude_mpa: 50, mean_stress_mpa: 20, kt: 2, notch_sensitivity: 0.5 }).result;
    expect(r.fatigue_stress_concentration_kf).toBeCloseTo(1.5, 15);
    expect(r.local_stress_amplitude_mpa).toBeCloseTo(75, 12);
    expect(r.local_mean_stress_mpa).toBeCloseTo(30, 12);
  });

  test.each([
    [40, 120, 2, 0.8, 240, 320],
    [60, 50, 3, 1, 220, 330],
  ])('a %i MPa amplitude can pass the Kf check and still yield locally', (sa, sm, kt, ka, fatiguePeak, peak) => {
    const out = ok({ ...CASE, stress_amplitude_mpa: sa, mean_stress_mpa: sm, kt, notch_sensitivity: 0.5,
      surface_and_size_factors: { ka } });
    expect(out.result.first_cycle_yield_factor_of_safety).toBeCloseTo(300 / fatiguePeak, 12);
    expect(out.result.elastic_peak_stress_mpa).toBe(peak);
    expect(out.result.elastic_peak_yield_factor_of_safety).toBeCloseTo(300 / peak, 12);
    expect(out.warnings.join(' ')).toMatch(/elastic peak.*local yielding/i);
    expect(out.method.description).toContain('lowest fatigue factor');
  });

  test('a compressive extreme can yield even though the maximum stress is -230 MPa', () => {
    const out = ok({ ...CASE, stress_amplitude_mpa: 50, mean_stress_mpa: -280 });
    expect(out.warnings.join(' ')).not.toMatch(/sigma_max/);
    expect(out.warnings.join(' ')).toMatch(/absolute peak/i);
    expect(out.result.elastic_peak_yield_factor_of_safety).toBeCloseTo(300 / 330, 12);
  });

  test.each([250, 260])('refuse a nominal tensile peak at or above Sut without Sy (mean %i MPa)', mean => {
    const reply = call(tool.name, { stress_amplitude_mpa: 200, mean_stress_mpa: mean,
      ultimate_strength_mpa: 450, endurance_limit_mpa: 225 });
    expect(reply.isError).toBe(true);
    expect(reply.content[0].text).toMatch(/nominal tensile peak.*Sut/);
  });

  test.each([[116, 160], [160, 50]])('%i MPa on %i MPa is exactly at Se', (sa, sm) => {
    const out = ok({ ...CASE, stress_amplitude_mpa: sa, mean_stress_mpa: sm, cycles: 1e7 });
    expect(out.result.infinite_life).toBe(true);
    expect(out.result.life_cycles).toBeNull();
    expect(out.result.margin_of_safety).toBe(0);
    expect(answer(out)).toContain('at or below the corrected endurance limit');
    expect(ok({ ...CASE, stress_amplitude_mpa: sa + 1e-8, mean_stress_mpa: sm }).result.infinite_life).toBe(false);
  });

  test('the 405 MPa endpoint is on the high-cycle line', () => {
    const inputs = { stress_amplitude_mpa: 405, mean_stress_mpa: 0, ultimate_strength_mpa: 450,
      yield_strength_mpa: 420, endurance_limit_mpa: 225 };
    const out = ok(inputs);
    expect(out.warnings.join(' ')).not.toMatch(/low-cycle/);
    expect(out.result.life_cycles).toBe(1000);
    expect(ok({ ...inputs, stress_amplitude_mpa: 405.001 }).warnings.join(' ')).toMatch(/low-cycle/);
  });

  test('below Se the life is infinite and life_cycles is null', () => {
    const r = ok({ ...CASE, stress_amplitude_mpa: 100 }).result;
    expect(r.infinite_life).toBe(true);
    expect(r.life_cycles).toBeNull();
  });

  test('without Sy the Soderberg factor is not established and the gap reaches the caller', () => {
    const { yield_strength_mpa: _drop, ...noSy } = CASE;
    const out = ok(noSy);
    expect(out.result.factor_of_safety.soderberg).toBeNull();
    expect(out.result.first_cycle_yield_factor_of_safety).toBeNull();
    expect(out.result.elastic_peak_yield_factor_of_safety).toBeNull();
    expect(out.result.governing_criterion).toBe('goodman');
    expect(out.result.not_established.join(' ')).toMatch(/Soderberg factor and first-cycle yield/);
  });

  test('a compressive mean takes no benefit: n = Se / sa', () => {
    const out = ok({ ...CASE, mean_stress_mpa: -50 });
    expect(out.result.factor_of_safety.goodman).toBeCloseTo(SE / 200, 12);
    expect(out.warnings.join(' ')).toMatch(/compressive mean stress/);
  });
});
