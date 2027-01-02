/**
 * riser_viv_screen: tests specific to this tool. Shared checks run in mcp-server.test.js.
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');
const { CANTILEVER } = require('./mcp-tools/riser_viv_screen');

describe('riser_viv_screen', () => {
  const tool = TOOLS.find(t => t.name === 'riser_viv_screen');
  const { call } = server();
  const run = args => call(tool.name, args).structuredContent;
  const EI = (od, id) => 207e9 * Math.PI / 64 * (od ** 4 - id ** 4);

  test('the digitalmodel long-riser test: T6 escalates, no T1 to T3, dominant mode 3 within 10 % of the allowable', () => {
    // tests/riser_capability/test_viv_long_riser_4868.py::test_router_replaces_t1_t2_t3_and_keeps_t6, with its 60 modes.
    const r = run({ ...tool.example, n_modes: 60 }).result;
    expect(r.screening_pass_fail).toBe('escalate');
    expect(r.escalation_rules).toEqual(['T6']);
    expect(r.long_riser_pass_fail).toBe('pass');
    expect(r.long_riser.dominant_mode).toBe(3);
    expect(r.long_riser.damage_share_of_allowable).toBeLessThan(0.10);
    expect(r.long_riser.counted_modes).toEqual([1, 2, 3, 4, 5]);
  });

  test('hand check of mode 3 of the long riser: pinned beam with tension and its unit modal stress', () => {
    const r = run(tool.example).result;
    const ei = EI(0.5334, 0.4826);
    const f3 = (3 * Math.PI) ** 2 / (2 * Math.PI * 1000 ** 2) * Math.sqrt(ei / 900) * Math.sqrt(1 + 4e6 * 1000 ** 2 / (9 * Math.PI ** 2 * ei));
    expect(r.modes[2].natural_frequency_hz).toBeCloseTo(f3, 12);
    expect(f3).toBeCloseTo(0.100301, 6);
    // E (OD/2) D (n pi / L)^2 = 207e9 x 0.2667 x 1.3 x (3 pi / 1000)^2 = 6.37498 MPa (the digitalmodel test gives mode 10 as 70.83313 MPa).
    expect(r.long_riser.unit_modal_stress_mpa).toBeCloseTo(207e9 * 0.2667 * 1.3 * (3 * Math.PI / 1000) ** 2 / 1e6, 9);
    expect(r.long_riser.stress_range_mpa).toBeCloseTo(2 * r.long_riser.unit_modal_stress_mpa * r.long_riser.a_over_d, 12);
  });

  test('hand check of the cantilever: Vr 6, A/D = exp(-0.15 Ks), curve D with CP below its knee, life 4,306 years: pass', () => {
    const r = run(CANTILEVER).result;
    const f1 = 1.8751040687 ** 2 / (2 * Math.PI * 30 ** 2) * Math.sqrt(EI(0.3239, 0.2985) / 200);
    expect(r.modes[0].natural_frequency_hz).toBeCloseTo(f1, 9);
    const ks = Math.PI ** 2 * 1.5 * 0.15;
    const vr = 0.477 / (f1 * 0.3239);
    const ad = Math.exp(-0.15 * ks) * (1 - ((vr - 6) / 2) ** 2);
    const sd = 10 ** ((11.764 - 6) / 3);
    const knee = 10 ** (15.606 - 5 * Math.log10(sd)); // below 1e6: the knee moves to the tabulated log a2 (digitalmodel #5433)
    const s = 2 * 10 * ad;
    const life = 1 / (f1 * 0.2 * 31557600 / (knee * (s / sd) ** -5));
    expect(r.modes[0].a_over_d).toBeCloseTo(ad, 12);
    expect(r.life_years).toBeCloseTo(life, 6);
    expect(r.life_years).toBeCloseTo(4306.07, 2);
    expect(r.modes[1].vr_high).toBeLessThan(1);
    expect(r.screening_pass_fail).toBe('pass');
    expect(r.dff_margin).toBeCloseTo(life / 250, 9);
  });

  test('the assumed power-in cut-off is stated and its effect at 5 % and 20 % is returned', () => {
    const args = { ...tool.example, hydro_diameter_m: undefined, length_m: 2000, tension_kn: 8000, n_modes: 120, power_in: 0.3,
      current_profile: [{ depth_m: 0, speed_m_s: 1.4 }, { depth_m: 400, speed_m_s: 0.6 }, { depth_m: 2000, speed_m_s: 0.2 }] };
    const reply = run(JSON.parse(JSON.stringify(args)));
    const r = reply.result;
    expect([r.long_riser_pass_fail, r.long_riser_pass_fail_at_5_percent, r.long_riser_pass_fail_at_20_percent]).toEqual(['pass', 'fail', 'escalate']);
    expect(r.power_in_sensitivity.map(e => e.power_in_fraction)).toEqual([0.05, 0.2]);
    expect(reply.warnings.join(' ')).toMatch(/changes with the assumed power-in cut-off/);
    expect(reply.assumptions.join(' ')).toMatch(/The power-in cut-off 0\.3 is an assumed input/);
  });

  test('a riser outside the screen reads escalate, never pass, and the result says a screen is not a fatigue analysis', () => {
    for (const args of [{ ...CANTILEVER, n_modes: 1 }, { ...CANTILEVER, modal_stress_mpa: undefined }, { ...tool.example, exposure: 0.5, design_life_years: 50 }]) {
      const reply = run(JSON.parse(JSON.stringify(args)));
      expect(reply.result.screening_pass_fail).toBe('escalate');
      expect(reply.result.recommended_tool).toMatch(/SHEAR7\/VIVANA/);
    }
    const reply = run(tool.example);
    expect(reply.validity_range.join(' ')).toMatch(/does not replace a fatigue analysis/);
  });

  test('T10: more than 10 % of the allowable damage caps the long-riser verdict at escalate', () => {
    const r = run({ ...tool.example, exposure: 0.5, design_life_years: 50 }).result;
    expect(r.escalation_rules).toEqual(['T10']);
    expect(r.escalation_reason).toBe('T10: long-riser dominant mode 3 uses 0.373 of the allowable damage, more than 0.1; the multi-mode response is not modelled');
    expect(r.long_riser.damage_share_of_allowable).toBeCloseTo(0.373, 3);
  });

  test('a damping in percent withholds the passing long-riser verdicts', () => {
    const reply = run({ ...tool.example, damping: 1 });
    expect(reply.warnings[0]).toMatch(/^Check the unit of damping/);
    expect(reply.result.long_riser_pass_fail).toBe('CHECK_UNITS');
    expect(reply.result.long_riser_pass_fail_at_5_percent).toBe('CHECK_UNITS');
  });
});

// NUMBERS CHANGE, 31 Dec 2026: the in-line band is that of digitalmodel main, DNV-RP-C205 (October 2010) Sec. 9.6.3.2,
// Vr 1.0 to 4.5 for Ks <= 1.8 (viv_lock_in_bands, #5718). The tool had 1.0 to 3.5 with no Ks limit, which missed it.
describe('riser_viv_screen in-line lock-in band', () => {
  const run = args => server().call('riser_viv_screen', args).structuredContent.result;
  // Mode 1 of the cantilever at Vr 4.2: U = 0.477 x 4.2 / 6.00007 = 0.3339 m/s (Vr 6.00007 at 0.477 m/s, hand check).
  const atVr42 = { ...CANTILEVER, current_speed_m_s: 0.3339 };

  test('a mode at Vr 4.2 with Ks 1.78 is in-line locked in and escalates by T6; the 1 to 3.5 band passed it', () => {
    const r = run({ ...atVr42, damping: 0.12 });
    expect(r.stability_parameter_ks).toBeCloseTo(Math.PI ** 2 * 1.5 * 0.12, 12);
    expect(r.modes[0].vr_high).toBeGreaterThan(3.5);
    expect(r.modes[0].vr_high).toBeLessThan(4.5);
    expect(r.modes[0].il_lock_in).toBe(true);
    expect(r.il_lock_in_count).toBe(1);
    expect(r.screening_pass_fail).toBe('escalate');
    expect(r.escalation_rules).toEqual(['T6']);
  });

  test('above Ks 1.8 the steady-current in-line band does not apply', () => {
    const r = run(atVr42); // damping 0.15: Ks = 2.22
    expect(r.stability_parameter_ks).toBeGreaterThan(1.8);
    expect(r.modes[0].il_lock_in).toBe(false);
    expect(r.screening_pass_fail).toBe('pass');
  });
});
