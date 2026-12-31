/**
 * tug_rom31_bollard_pull: tests specific to this tool. Shared checks run in mcp-server.test.js.
 *
 * Comparators are the ROM 3.1-99 5.4.4 form and printed K_PF rows themselves (Puertos del Estado, Spanish edition,
 * p. 159, values and locators only), as in tests/tug/test_rom31_bollard_pull_7718.py of digitalmodel:
 * T_PF = K_PF W_R / 1000 [t], W_R in CV, 1 CV = 75 kgf m/s = 735.49875 W, and the toolkit factors of
 * digitalmodel tug.constants.BP_FACTOR_T_PER_KW. Each expected value below is written from those by hand, not read
 * from the tool or the digitalmodel port.
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');
const { answer } = require('../../scripts/mcp/report-answer');

const KW_PER_CV = 0.73549875;
const kw = cv => cv * KW_PER_CV;

describe('tug_rom31_bollard_pull', () => {
  const tool = TOOLS.find(t => t.name === 'tug_rom31_bollard_pull');
  const { call } = server();
  const run = args => call('tug_rom31_bollard_pull', args);
  const ok = args => run(args).structuredContent;

  test('the tool is listed and its example is the 1500 CV fixed-pitch tug', () => {
    expect(tool).toBeDefined();
    expect(tool.example).toEqual({ brake_power_kw: 1103.248125, propeller: 'fixed_pitch' });
    expect(kw(1500)).toBeCloseTo(1103.248125, 9);
    expect(tool.portedFrom).toEqual(['digitalmodel.tug.rom31_bollard_pull.bollard_pull_from_brake_power']);
  });

  test('1500 CV fixed pitch: K_PF 10 to 11, pull 15.0 to 16.5 t; toolkit 0.011 t/kW is below the row', () => {
    const { result: r } = ok({ brake_power_kw: kw(1500), propeller: 'fixed_pitch' });
    expect(r.brake_power_cv).toBeCloseTo(1500, 9);
    expect(r.band_cv).toBe('500-2000');
    expect(r.status).toBe('cited');
    expect([r.kpf_min, r.kpf_mid, r.kpf_max]).toEqual([10, 10.5, 11]);
    expect(r.bollard_pull_t_min).toBeCloseTo(15.0, 12);
    expect(r.bollard_pull_t_mid).toBeCloseTo(15.75, 12);
    expect(r.bollard_pull_t_max).toBeCloseTo(16.5, 12);
    expect(r.kpf_t_per_kw_min).toBeCloseTo(10 / (1000 * KW_PER_CV), 15);
    expect(r.toolkit_propulsion).toBe('conventional');
    expect(r.toolkit_bollard_pull_t).toBeCloseTo(0.011 * kw(1500), 12);
    expect(r.toolkit_ratio_to_rom_mid).toBeCloseTo((0.011 * kw(1500)) / 15.75, 12);
    expect(r.toolkit_inside_rom_range).toBe(false);
  });

  test('3000 CV: Schottel 24.0 to 27.0 t against ASD 31.994 t; Voith-Schneider 25.5 to 27.0 t holds the tractor factor', () => {
    const s = ok({ brake_power_kw: kw(3000), propeller: 'schottel' }).result;
    expect(s.band_cv).toBe('2000-4000');
    expect([s.bollard_pull_t_min, s.bollard_pull_t_max].map(x => +x.toFixed(9))).toEqual([24, 27]);
    expect(s.toolkit_propulsion).toBe('asd');
    expect(s.toolkit_bollard_pull_t).toBeCloseTo(31.994, 3);
    expect(s.toolkit_inside_rom_range).toBe(false);
    const v = ok({ brake_power_kw: kw(3000), propeller: 'voith_schneider' }).result;
    expect(v.bollard_pull_t_min).toBeCloseTo(25.5, 9);
    expect(v.toolkit_bollard_pull_t).toBeCloseTo(26.478, 3);
    expect(v.toolkit_inside_rom_range).toBe(true);
  });

  test('every printed K_PF row, both bands', () => {
    const rows = {
      fixed_pitch: [[10.0, 11.0], [9.0, 10.0]],
      fixed_pitch_nozzle: [[11.5, 13.0], [10.5, 12.0]],
      controllable_pitch: [[10.5, 11.5], [9.5, 10.5]],
      controllable_pitch_nozzle: [[12.5, 13.5], [11.5, 12.5]],
      schottel: [[9.0, 10.0], [8.0, 9.0]],
      voith_schneider: [[9.0, 9.5], [8.5, 9.0]],
    };
    for (const [propeller, [low, high]] of Object.entries(rows)) {
      const a = ok({ brake_power_kw: kw(1000), propeller }).result;
      expect([a.kpf_min, a.kpf_max]).toEqual(low);
      const b = ok({ brake_power_kw: kw(3000), propeller }).result;
      expect([b.kpf_min, b.kpf_max]).toEqual(high);
    }
  });

  test('2000 CV uses the 500-2000 CV row and names the other; controllable pitch has no toolkit match', () => {
    const edge = ok({ brake_power_kw: kw(2000), propeller: 'voith_schneider' });
    expect(edge.result.band_cv).toBe('500-2000');
    expect(edge.result.bollard_pull_t_min).toBeCloseTo(18.0, 9);
    expect(edge.result.bollard_pull_t_max).toBeCloseTo(19.0, 9);
    expect(edge.warnings.join(' ')).toMatch(/2000-4000 CV row gives K_PF 8.5 to 9/);
    const cp = ok({ brake_power_kw: kw(1000), propeller: 'controllable_pitch' });
    expect(cp.result.bollard_pull_t_min).toBeCloseTo(10.5, 9);
    expect(cp.result.toolkit_propulsion).toBeNull();
    expect(cp.result.toolkit_ratio_to_rom_mid).toBeNull();
    expect(cp.warnings.join(' ')).toMatch(/controllable pitch/);
  });

  test.each([
    [500 * (1 - 1e-10), '500-2000', 4.5, 4.75],
    [2000, '500-2000', 18, 19],
    [4000, '2000-4000', 34, 36],
  ])('%s CV converted through MW keeps the inclusive band', (cv, band, low, high) => {
    const { result: r, warnings } = ok({ brake_power_kw: cv * 0.00073549875 * 1000, propeller: 'voith_schneider' });
    expect(r.band_cv).toBe(band);
    expect(r.bollard_pull_t_min).toBeCloseTo(low, 8);
    expect(r.bollard_pull_t_mid).toBeCloseTo((low + high) / 2, 8);
    expect(r.bollard_pull_t_max).toBeCloseTo(high, 8);
    expect(r.toolkit_inside_rom_range).toBe(band === '2000-4000');
    expect(warnings.some(w => w.includes('edge of both bands'))).toBe(cv === 2000);
  });

  test('2942 kW stays outside the table without rounding the displayed power to 4000 CV', () => {
    const envelope = ok({ brake_power_kw: 2942, propeller: 'voith_schneider' });
    expect(envelope.result.status).toBe('not established');
    expect(envelope.warnings.join(' ')).toMatch(/4000\.006\d+ CV is outside/);
    expect(envelope.assumptions.join(' ')).toMatch(/4000\.006\d+ CV/);
    expect(envelope.validity_range.join(' ')).toContain('367.749375 to 2941.995 kW');
    expect(answer(envelope)).toMatch(/4000\.006\d+ CV/);
  });

  test('outside 500 to 4000 CV the pull is not established, not extrapolated', () => {
    for (const cv of [499, 4001]) {
      const r = ok({ brake_power_kw: kw(cv), propeller: 'schottel' });
      expect(r.result.status).toBe('not established');
      expect(r.result.bollard_pull_t_mid).toBeNull();
      expect(r.result.band_cv).toBeNull();
      expect(r.warnings.join(' ')).toMatch(/outside 500 to 4000 CV/);
    }
  });

  test('the speed and direction gaps reach the caller, and ROM 3.1-99 5.4.4 is cited', () => {
    const envelope = ok({ brake_power_kw: kw(1500), propeller: 'fixed_pitch' });
    expect(envelope.warnings.join(' ')).toMatch(/figure 5.5 curves.*not established/);
    expect(envelope.method.references.join(' ')).toMatch(/ROM 3\.1-99.*5\.4\.4, p\. 159/);
  });

  test('a non-positive power and an unknown propeller are refused', () => {
    expect(run({ brake_power_kw: 0, propeller: 'schottel' }).isError).toBe(true);
    expect(run({ brake_power_kw: -1, propeller: 'schottel' }).isError).toBe(true);
    expect(run({ brake_power_kw: 1000, propeller: 'rotor' }).isError).toBe(true);
  });
});
