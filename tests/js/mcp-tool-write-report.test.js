/**
 * write_report: tests specific to this tool. Shared checks run in mcp-server.test.js.
 * The step results come from live calls of other Deckhand tools in the same server, never from this tool.
 */
const { server, TOOLS, NOTICE, golden } = require('./mcp-tools/_helpers');
const { resultDigest } = require('../../mcp-server/digest');

const toolNamed = name => TOOLS.find(t => t.name === name);

describe('write_report', () => {
  const { call } = server();
  const envelopeOf = (name, changes = {}) => {
    const reply = server().call(name, { ...toolNamed(name).example, ...changes });
    expect(reply.isError).toBe(false);
    return reply.structuredContent;
  };
  const report = args => call('write_report', args);

  test('direct report calls enforce the same step and option types as tools/call', () => {
    const { compute } = toolNamed('write_report');
    const results = [envelopeOf('slack_tank_free_surface')];
    for (const args of [
      { results: [] }, { results: [null] }, { results: [{}] }, { results, include_html: 'yes' },
      { results, title: NaN }, { results, project: false }, { results, include_html: null },
    ]) {
      expect(() => compute(args)).toThrow(/Input refused/);
    }
    expect(compute({ results }).result).toEqual(report({ results }).structuredContent.result);
  });

  const answers = results => {
    const { markdown, html } = report({ results, include_html: true }).structuredContent.result;
    return [markdown.split('## Answer')[1].split('## Inputs')[0], html.split('<h2>Answer</h2>')[1].split('<h2>Inputs</h2>')[0]];
  };

  test('a failed download check overrides a water utilisation of 0.5', () => {
    const cover = envelopeOf('buried_pipe_cover_screen', { required_download_n_per_m: 10000 });
    expect(cover.result.download.margin_n_per_m).toBeCloseTo(-540.173, 3);
    for (const answer of answers([cover])) {
      expect(answer).toContain('download.status = fail');
      expect(answer).toContain('sinking.status = not established');
      expect(answer).not.toContain('demand within capacity');
    }
  });

  test('both buckle limits fail even without a numeric utilisation', () => {
    const buckle = envelopeOf('propagating_buckle');
    for (const answer of answers([buckle])) {
      expect(answer).toContain('depth_exceeds_arrestor_limit = true');
      expect(answer).toContain('depth_exceeds_transition = true');
      expect(answer).not.toContain('No step reports');
    }
    for (const answer of answers([envelopeOf('berthing_energy'), buckle])) {
      expect(answer).not.toContain('demand within capacity');
    }
  });

  test('a withheld stability verdict stays withheld below unity', () => {
    const stability = envelopeOf('stability_weight', { horizontal_peak_n_per_m: 1, lift_peak_n_per_m: 100 });
    expect(stability.result.is_stable).toBeNull();
    for (const answer of answers([stability])) {
      expect(answer).toContain('is_stable = null');
      expect(answer).toMatch(/withheld.*units/i);
      expect(answer).not.toContain('demand within capacity');
    }
  });

  test('false is a pass for the buckle exceedance flags', () => {
    const buckle = envelopeOf('propagating_buckle', { water_depth_m: 100 });
    for (const answer of answers([buckle, envelopeOf('berthing_energy')])) {
      expect(answer).toContain('depth_exceeds_arrestor_limit = false');
      expect(answer).toContain('demand within capacity');
    }
  });

  test('a passing utilisation describes only the reported ratios, even beside a step without a verdict', () => {
    for (const answer of answers([envelopeOf('berthing_energy'), envelopeOf('hole_stress_concentration')])) {
      expect(answer).toContain('demand within capacity for those comparisons only');
      expect(answer).not.toContain('Overall:');
    }
  });

  test.each([
    // Goodman stress 260 / (1 - 90/450) = 325 MPa. Margin 180/325 - 1, both yield factors 300/350.
    [{ stress_amplitude_mpa: 260, mean_stress_mpa: 90, cycles: 1e7 },
      ['margin_of_safety = -0.446154', 'first_cycle_yield_factor_of_safety = 0.857143', 'elastic_peak_yield_factor_of_safety = 0.857143']],
    // Margin 180/200 - 1. The peak is below yield.
    [{ mean_stress_mpa: 0, cycles: 1e6 }, ['margin_of_safety = -0.1']],
    // Kf = 1.5 gives 240 MPa, but Kt = 2 gives 320 MPa and 300/320 = 0.9375.
    [{ stress_amplitude_mpa: 40, mean_stress_mpa: 120, kt: 2, notch_sensitivity: 0.5 },
      ['elastic_peak_yield_factor_of_safety = 0.9375']],
  ])('fatigue margin and yield failures are independent of berthing utilisation (%#)', (changes, failures) => {
    const fatigue = envelopeOf('fatigue_margin_screen', changes);
    for (const answer of [...answers([fatigue]), ...answers([fatigue, envelopeOf('berthing_energy')])]) {
      for (const failure of failures) expect(answer).toContain(`Step 1 (fatigue_margin_screen): ${failure}`);
      expect(answer).toContain('at least one check failed or remains unresolved');
      expect(answer).not.toContain('demand within capacity');
    }
  });

  test.each([180, undefined])('zero fatigue margin with yield strength %p does not imply a failure', strength => {
    // At Se = 0.8 × 225 = 180 MPa, the margin is zero and any supplied yield factor is exactly one.
    const fatigue = envelopeOf('fatigue_margin_screen', {
      stress_amplitude_mpa: 180, mean_stress_mpa: 0, cycles: 1e6, yield_strength_mpa: strength,
    });
    expect(fatigue.result.margin_of_safety).toBe(0);
    expect(fatigue.result.elastic_peak_yield_factor_of_safety).toBe(strength === undefined ? null : 1);
    for (const answer of answers([fatigue, envelopeOf('berthing_energy')])) {
      expect(answer).not.toContain('margin_of_safety');
      expect(answer).not.toContain('yield_factor_of_safety');
      expect(answer).toContain('demand within capacity for those comparisons only');
    }
  });

  test('a requested J-tube bending check stays unresolved when the wire has no bending data', () => {
    const line = [{ name: 'wire', length_m: 60, submerged_weight_kn_m: 0.1 }];
    const wire = envelopeOf('jtube_pull_in', { line });
    expect(wire.result).not.toHaveProperty('bending_pass_fail');
    const berth = envelopeOf('berthing_energy');
    for (const answer of answers([berth, wire])) {
      expect(answer).toContain('Step 2 (jtube_pull_in): peak_bending_stress_mpa = null (bending not evaluated');
      expect(answer).toContain('at least one check failed or remains unresolved');
      expect(answer).not.toContain('demand within capacity');
    }
    const unrequested = envelopeOf('jtube_pull_in', { line, allowable_bending_stress_mpa: undefined, allowable_basis: undefined });
    for (const answer of answers([berth, unrequested])) {
      expect(answer).not.toContain('peak_bending_stress_mpa');
      expect(answer).toContain('demand within capacity for those comparisons only');
    }
  });

  test('an empty support shortlist identifies the limits of the catalogue searched', () => {
    const support = envelopeOf('equipment_support_load_screen', { equipment_weight_kn: 5000, span_m: 12 });
    // P = 1.14 × 5000/2 + 0.7 × 1500/1.5 = 3550 kN. M = P × (24 - 2)/8 = 9762.5 kN m.
    expect(support.result.required_zx_in3).toBeCloseTo(2885.94, 2);
    expect(support.result.shortlist).toEqual([]);
    for (const answer of answers([support, envelopeOf('berthing_energy')])) {
      expect(answer).toContain('Step 1 (equipment_support_load_screen): shortlist = []');
      expect(answer).toContain('no compact W-shape in the searched catalogue carries the governing moment');
      expect(answer).toContain('at least one check failed or remains unresolved');
      expect(answer).not.toContain('demand within capacity');
    }
    for (const answer of answers([envelopeOf('equipment_support_load_screen')])) {
      expect(answer).not.toContain('shortlist = []');
      expect(answer).toContain('demand within capacity');
    }
  });

  test('a single 1350 kW N+1 step fails despite normal utilisation below one', () => {
    const power = envelopeOf('critical_power_capacity_screen', {
      design_it_load_kw: 1350, topology: 'N+1', path_ratings_kw: [500, 500, 500],
      derating_factors: [{ name: 'ambient', factor: 0.95 }],
    });
    expect(power.result.utilisation).toBeCloseTo(1350 / 1425, 12);
    expect(power.result.worst_single_failure).toMatchObject({ remaining_kw: 950, shortfall_kw: 400 });
    for (const answer of answers([power])) {
      expect(answer).toContain('concurrently_maintainable = false');
      expect(answer).toContain('at least one check failed or remains unresolved');
      expect(answer).not.toContain('demand within capacity');
    }
  });

  test('a failed N+1 check is not reported as demand within capacity', () => {
    // Four 0.475 MW units, one lost: 1.425 MW against 1.7 MW, a 0.275 MW shortfall.
    const generation = envelopeOf('generation_capacity_reliability', {
      unit_ratings_mw: [0.475, 0.475, 0.475, 0.475], forced_outage_rates: [0.02, 0.02, 0.02, 0.02], load_mw: 1.7, n_plus_k: 1,
    });
    expect(generation.result.n_plus_k.capacity_after_outage_mw).toBeCloseTo(1.425, 9);
    expect(generation.result.n_plus_k.margin_mw).toBeCloseTo(-0.275, 9);
    expect(generation.result.n_plus_k.passes).toBe(false);
    // 4 x 500 kW x 0.95 = 1900 kW usable; 1700 / 1900 = 0.894737; one module lost leaves 1425 kW.
    const power = envelopeOf('critical_power_capacity_screen', { design_it_load_kw: 1700 });
    expect(power.result.utilisation).toBeCloseTo(1700 / 1900, 12);
    expect(power.result.worst_single_failure.shortfall_kw).toBeCloseTo(275, 9);
    expect(power.result.concurrently_maintainable).toBe(false);
    for (const answer of answers([generation, power])) {
      expect(answer).toContain('utilisation = 0.894737');
      expect(answer).toContain('Step 1 (generation_capacity_reliability): n_plus_k.passes = false.');
      expect(answer).toContain('Step 2 (critical_power_capacity_screen): concurrently_maintainable = false.');
      expect(answer).toContain('at least one check failed or remains unresolved');
      expect(answer).not.toContain('demand within capacity');
    }
    for (const answer of answers([generation])) {
      expect(answer).toContain('n_plus_k.passes = false');
      expect(answer).not.toContain('No step reports');
    }
  });

  test.each([
    ['fault_current_point_to_point', { equipment_rating_a: 22000 }, 'rating_satisfied = false'],
    ['fault_current_point_to_point', { equipment_rating_a: 25000 }, 'rating_satisfied = false'],
    ['semisub_stability', { weight_t: 22000 }, 'ballast.sufficient_with_one_unavailable = false'],
    ['cad_feature_feasibility_check', {}, 'feasible = false'],
    ['tolerance_stackup_1d', { upper_spec: 0.9 }, 'worst_case.within_spec = false'],
  ])('%s with %j states its failed decision', (name, changes, line) => {
    const step = envelopeOf(name, changes);
    for (const answer of [...answers([step]), ...answers([step, envelopeOf('berthing_energy')])]) {
      expect(answer).toContain(line);
      expect(answer).toContain('at least one check failed or remains unresolved');
      expect(answer).not.toContain('demand within capacity');
    }
  });

  test('a passing N+1 check still allows a favourable answer', () => {
    // Two 50 MW units, one lost: 50 MW against 40 MW, a 10 MW margin.
    const generation = envelopeOf('generation_capacity_reliability', { load_mw: 40 });
    expect(generation.result.n_plus_k.margin_mw).toBeCloseTo(10, 9);
    expect(generation.result.n_plus_k.passes).toBe(true);
    for (const answer of answers([generation, envelopeOf('berthing_energy')])) {
      expect(answer).toContain('n_plus_k.passes = true');
      expect(answer).toContain('demand within capacity');
    }
  });

  test.each([
    [0.25, -0.25, false],
    [0.5, 0, false],
    [1, 0.5, true],
  ])('a passing berthing step respects the GM sign check at solid GM %s m', (solid, effective, positive) => {
    // Free-surface loss = (1 × 12 × 10³ / 12) / (2000 × 1) = 0.5 m.
    const tank = envelopeOf('slack_tank_free_surface', {
      tanks: [{ length_m: 12, breadth_m: 10, liquid_density_t_m3: 1, fill_state: 'slack' }],
      displaced_volume_m3: 2000, water_density_t_m3: 1, solid_gm_m: solid,
    });
    expect(tank.result.effective_gm_m).toBe(effective);
    for (const answer of answers([envelopeOf('berthing_energy'), tank])) {
      expect(answer).toContain(`Step 2 (slack_tank_free_surface): gm_effective_positive = ${positive}.`);
      if (positive) {
        expect(answer).toContain('demand within capacity');
      } else {
        expect(answer).toContain('at least one check failed or remains unresolved');
        expect(answer).not.toContain('demand within capacity');
      }
    }
  });

  // 6 m x 10 m base, V = 800 kN: B - 2e = 0 at 2,400 kNm and L - 2e = 0 at 4,000 kNm (zero effective width or length).
  test.each([
    [{ moment_knm: 2400 }, 'B'], [{ moment_knm: 2880 }, 'B'],
    [{ moment_other_axis_knm: 4000 }, 'L'], [{ moment_other_axis_knm: 4800 }, 'L'], [{ moment_other_axis_knm: -4800 }, 'L'],
  ])('an overturning mudmat with %j blocks a favourable answer without resistance factors', (changes, side) => {
    const mudmat = envelopeOf('mudmat_vhm_capacity', changes);
    expect(mudmat.result.bearing_utilisation).toBeNull();
    for (const answer of answers([mudmat, envelopeOf('mudmat_vhm_capacity')])) {
      expect(answer).toContain(`Step 1 (mudmat_vhm_capacity): governing_check = overturning: ${side} - 2e `);
      expect(answer).toContain('Step 1 (mudmat_vhm_capacity): bearing_utilisation = null.');
      expect(answer).toContain('at least one check failed or remains unresolved');
      expect(answer).not.toContain('demand within capacity');
    }
  });

  test('a mudmat inside its base adds no line and keeps the favourable answer', () => {
    // 2,399 kNm leaves B' = 6 - 2 x 2.99875 = 0.0025 m.
    for (const mudmat of [envelopeOf('mudmat_vhm_capacity'), envelopeOf('mudmat_vhm_capacity', { moment_knm: 2399, horizontal_load_kn: 0 })]) {
      for (const answer of answers([mudmat])) expect(answer).not.toContain('governing_check');
    }
    for (const answer of answers([envelopeOf('mudmat_vhm_capacity')])) expect(answer).toContain('demand within capacity');
  });

  test.each([
    [[{ type: 'wall', thickness: 2, material: 'PEEK' }], 'feature 0'],
    [[{ type: 'wall', thickness: 2, material: 'ABS' }, { type: 'wall', thickness: 2, material: 'PEEK' }], 'feature 1'],
    [[{ type: 'wall', thickness: 2, material: 'PEEK' }, { type: 'wall', thickness: 2, material: 'ABS' }], 'feature 0'],
  ])('unchecked CAD features %j block a favourable answer', (features, which) => {
    const cad = envelopeOf('cad_feature_feasibility_check', { process: 'injection_moulding', features });
    expect(cad.result.feasible).toBe(true);
    for (const answer of answers([cad, envelopeOf('berthing_energy')])) {
      expect(answer).toContain('Step 1 (cad_feature_feasibility_check): feasible = true.');
      expect(answer).toContain(`Step 1 (cad_feature_feasibility_check): not_checked = ${which}: no wall range held for 'PEEK'.`);
      expect(answer).not.toContain('demand within capacity');
    }
  });

  test('fully checked CAD features add no not_checked line', () => {
    const cad = envelopeOf('cad_feature_feasibility_check', { process: 'injection_moulding', features: [{ type: 'wall', thickness: 2, material: 'ABS' }] });
    expect(cad.result.not_checked).toEqual([]);
    for (const answer of answers([cad, envelopeOf('berthing_energy')])) {
      expect(answer).not.toContain('not_checked');
      expect(answer).toContain(cad.result.feasible ? 'demand within capacity' : 'at least one check failed');
    }
  });

  test.each([
    // KM = 310/13 m. Loaded KG = 24.018782 m, free-surface losses 0.474003 and 1.002849 m.
    [{ kg_m: 31 }, ['gm_trans_m = -0.646631', 'gm_long_m = -1.17548']],
    // Lowering the unballasted KG by 1 m adds 23000/30700.8 m to both heights.
    [{ kg_m: 30 }, ['gm_long_m = -0.426311']],
    // No ballast or free surfaces. KG = KB + BM = 82/13 + 228/13 m.
    [{ kg_m: 310 / 13, weight_t: 30700.8, tanks: [] }, ['gm_trans_m = 0', 'gm_long_m = 0']],
  ])('non-positive intact semisub GM overrides passing ballast and mudmat checks (%#)', (changes, heights) => {
    const semisub = envelopeOf('semisub_stability', { ...changes, compartments: [] });
    for (const answer of answers([semisub, envelopeOf('mudmat_vhm_capacity')])) {
      expect(answer).toContain('ballast.sufficient_with_one_unavailable = true');
      for (const height of heights) expect(answer).toContain(`Step 1 (semisub_stability): intact.${height}`);
      if (heights.length === 1) expect(answer).not.toContain('intact.gm_trans_m');
      expect(answer).toContain('at least one check failed or remains unresolved');
      expect(answer).not.toContain('demand within capacity');
    }
  });

  const UNRESOLVED = { box_m: [-36, -24, 24, 36, 8, 24], permeability: 0.95 };
  const SOLVED = toolNamed('semisub_stability').example.compartments[0];
  test.each([
    [[UNRESOLVED], 0], [[UNRESOLVED, SOLVED], 0], [[SOLVED, UNRESOLVED], 1],
  ])('a flooded case without equilibrium blocks a passing ballast decision (%#)', (compartments, at) => {
    const semisub = envelopeOf('semisub_stability', { compartments });
    // Usable with tank 1 out 8,662.808 t against 30,700.8 - 23,000 = 7,700.8 t required: margin 962.008 t.
    expect(semisub.result.ballast.margin_with_one_unavailable_t).toBeCloseTo(962.008, 6);
    expect(semisub.result.ballast.sufficient_with_one_unavailable).toBe(true);
    expect(semisub.result.flooded[at].gm_damaged_m).toBeCloseTo(-0.416923, 6);
    for (const answer of answers([semisub, envelopeOf('berthing_energy')])) {
      expect(answer).toContain('ballast.sufficient_with_one_unavailable = true.');
      expect(answer).toContain(`Step 1 (semisub_stability): flooded[${at}].equilibrium_heel_deg = null.`);
      expect(answer).not.toContain(`flooded[${1 - at}].equilibrium_heel_deg`);
      expect(answer).not.toContain('demand within capacity');
    }
  });

  test.each([
    // GM loss = (0.85 × 20 × 16³ / 12) / (20000 × 1.025) < 1 m.
    ['slack_tank_free_surface', {}, 'gm_effective_positive', true, { solid_gm_m: 0 }],
    // Peak = (6.05 × 15 + 3 × 80 × 3 / 12) × 36π kN, between 10,000 and 30,000 kN.
    ['spudcan_clay_crust_punch_through', { preload_kn: 10000 }, 'punch_through_flag', false, {}],
  ])('%s reports a warning condition but cannot establish a pass alone', (name, safe, field, value, adverse) => {
    const step = envelopeOf(name, safe);
    const { result } = report({ results: [step] }).structuredContent;
    expect(result.verdict).toBe('none');
    expect(result.failed_flags).toEqual([]);
    expect(result.not_established).toEqual([]);
    const fatigue = envelopeOf('fatigue_margin_screen', { stress_amplitude_mpa: 50 });
    for (const answer of [...answers([step]), ...answers([step, fatigue])]) {
      expect(answer).toContain(`Step 1 (${name}): ${field} = ${value}.`);
      expect(answer).not.toMatch(/every pass\/fail flag passed|demand within capacity/i);
    }
    const mixed = report({ results: [step, fatigue] }).structuredContent.result;
    expect(mixed.verdict).toBe('met');
    expect(mixed.markdown).toContain('Every reported factor of safety is 1.0 or more.');
    const failed = report({ results: [step, envelopeOf(name, adverse)] }).structuredContent.result;
    expect(failed.verdict).toBe('not met');
    expect(failed.failed_flags).toEqual([{ step: 2, tool: name, field, value: !value }]);
  });

  test('a clay-crust punch-through flag blocks the passing spudcan utilisation', () => {
    const crust = envelopeOf('spudcan_clay_crust_punch_through');
    const spudcan = envelopeOf('spudcan_punch_through');
    // 30,000 / 17,049.423331 = 1.759590; margin 17,049.423331 - 30,000 = -12,950.576669 kN.
    expect(crust.result.preload_to_peak_ratio).toBeCloseTo(1.75959, 5);
    expect(crust.result.punch_through_margin_kn).toBeCloseTo(-12950.576669, 5);
    expect(spudcan.result.preload_utilisation_of_peak).toBeCloseTo(0.766242, 6);
    for (const answer of answers([crust, spudcan])) {
      expect(answer).toContain('Step 1 (spudcan_clay_crust_punch_through): punch_through_flag = true.');
      expect(answer).toContain('Step 2 (spudcan_punch_through): punch_through_flag = false.');
      expect(answer).not.toContain('demand within capacity');
    }
    for (const answer of answers([spudcan])) expect(answer).toContain('demand within capacity');
  });

  test.each([NaN, true, null, '4800', '4.8e3x', { value: 4800 }, [4800], Infinity])(
    'a mudmat result whose moment is edited to %p is refused', bad => {
      const { sha256Of } = require('../../mcp-server/digest');
      const edited = JSON.parse(JSON.stringify(envelopeOf('mudmat_vhm_capacity')));
      edited.inputs.moment_other_axis_knm = bad;
      try { edited.input_hash = sha256Of([edited.tool, edited.inputs]); } catch { /* not hashable: refused below anyway */ }
      const reply = report({ results: [edited] });
      expect(reply.isError).toBe(true);
    });

  test('an N+k decision edited to pass is refused', () => {
    // The example plant: two 50 MW units, one lost, 50 MW against 60 MW.
    const generation = envelopeOf('generation_capacity_reliability');
    expect(generation.result.n_plus_k.passes).toBe(false);
    const edited = JSON.parse(JSON.stringify(generation));
    edited.result.n_plus_k.passes = true;
    if (edited.review) edited.review.digest = resultDigest(edited);
    const reply = report({ results: [edited] });
    expect(reply.isError).toBe(true);
    expect(reply.content[0].text).toMatch(/results\.0: the result of generation_capacity_reliability does not match a recomputation/);
  });

  // Booleans in tool examples that are not pass/fail decisions: validity ranges, hazard and state flags, topology
  // properties, alternatives compared and catalogue fields. Every other Boolean must reach the answer.
  const NOT_DECISIONS = new Set([
    'weather_window windows_truncated', 'decline_and_eur economic_limit_reached',
    'semisub_stability flooded[i].small_angle_differs_more_than_5pct', 'asset_class_value_anchor price_reverts_to_anchor',
    'arc_flash_incident_energy_lee in_ieee_1584_voltage_range', 'casing_kick_tolerance no_tolerance',
    'cooling_redundancy_screen subsystems[i].concurrently_maintainable',
    'cooling_redundancy_screen subsystems[i].comparison[i].concurrently_maintainable',
    'critical_power_capacity_screen fault_tolerant',
    // Always true: the tool refuses every case the GM-only bound does not cover.
    'damaged_ship_roll_screen linear_valid', 'equipment_support_load_screen uplift',
    'fatigue_margin_screen infinite_life', 'find_tool matches[i].inputs[i].required',
    'jtube_pull_in segments[i].intrados_contact', 'jtube_pull_in segments[i].extrados_contact',
    'pipe_wall_thickness codes[i].mill_undertolerance_applied', 'riser_viv_screen escalation_required',
    'riser_viv_screen il_lock_in_unassessed', 'riser_viv_screen modes[i].cf_lock_in', 'riser_viv_screen modes[i].il_lock_in',
    'spudcan_clay_crust_punch_through capacity_drop',
    'spudcan_punch_through capacity_drop', 'spudcan_punch_through preload_reaches_peak',
    // Whether the chart applies (Qmin <= Qmax); when false the zone is null and the answer says so.
    'spudcan_punch_through_risk_zone strong_over_weak',
    'spudcan_stiff_over_soft_zheng_2016 peak_in_crust', 'spudcan_stiff_over_soft_zheng_2016 in_calibration_range',
    // Recorded in the answer only when the shoe is broken down (tested below); the mud column flag is a well state.
    'surface_pressure_masp mud_column_holds_well', 'surface_pressure_masp shoe_broken_down',
    'tool_details entry.inputs[i].required', 'ttr_static_screen small_angle_exceeded',
    'tug_rom31_bollard_pull toolkit_inside_rom_range', 'weld_preheat in_method_range',
    // Whether the most-thrust row is also the worst-heel row: a property of the table, not a decision.
    'wind_assist_thrust_and_heel same_setting',
  ]);
  const booleans = (value, prefix = '') => {
    if (Array.isArray(value)) return value.flatMap((v, i) => booleans(v, `${prefix}[${i}]`));
    if (value && typeof value === 'object') return Object.entries(value).flatMap(([k, v]) => booleans(v, prefix ? `${prefix}.${k}` : k));
    return typeof value === 'boolean' ? [[prefix, value]] : [];
  };

  test('every Boolean decision in a tool example reaches the answer', () => {
    const missed = [];
    for (const tool of TOOLS.filter(t => t.name !== 'write_report')) {
      const reply = server().call(tool.name, tool.example);
      if (reply.isError) continue;
      const decisions = booleans(reply.structuredContent.result)
        .filter(([key]) => !NOT_DECISIONS.has(`${tool.name} ${key.replace(/\[\d+\]/g, '[i]')}`));
      if (!decisions.length) continue;
      const [answer] = answers([reply.structuredContent]);
      for (const [key, value] of decisions) {
        if (!answer.includes(`): ${key} = ${value}.`)) missed.push(`${tool.name} ${key}`);
      }
    }
    expect(missed).toEqual([]);
  });

  test('a pass on flags or factors of safety alone states no demand within capacity', () => {
    // sn_fatigue_life and weather_window give PASS with no utilisation; an amplitude of 50 MPa gives fatigue_margin_screen
    // infinite life, whose only flags are factors of safety of 1.0 or more.
    const fatigue = envelopeOf('fatigue_margin_screen', { stress_amplitude_mpa: 50 });
    const cases = [
      [envelopeOf('sn_fatigue_life'), 'Every pass/fail flag passed.'],
      [envelopeOf('weather_window'), 'Every pass/fail flag passed.'],
      [fatigue, 'Every reported factor of safety is 1.0 or more.'],
    ];
    for (const [envelope, line] of cases) {
      const { result } = report({ results: [envelope] }).structuredContent;
      expect([envelope.tool, result.verdict, result.governing]).toEqual([envelope.tool, 'met', null]);
      for (const answer of answers([envelope])) {
        expect(answer).toContain(line);
        expect(answer).not.toContain('demand within capacity');
      }
    }
  });

  test('a shoe broken down by the mud reaches the answer, and an unbroken shoe accepts nothing', () => {
    const tool = TOOLS.find(t => t.name === 'surface_pressure_masp');
    const run = args => server().call(tool.name, args).structuredContent;
    const intact = run(tool.example);
    expect(intact.result.shoe_broken_down).toBe(false);
    expect(report({ results: [intact] }).structuredContent.method.description).toContain('shoe_broken_down');
    for (const answer of answers([intact])) {
      expect(answer).not.toContain('shoe_broken_down');
      expect(answer).not.toContain('demand within capacity');
    }
    const broken = run({ ...tool.example, mud_ppg: tool.example.shoe_fg_ppg + 1 });
    expect(broken.result.shoe_broken_down).toBe(true);
    for (const answer of answers([broken])) {
      expect(answer).toContain('Step 1 (surface_pressure_masp): shoe_broken_down = true');
      expect(answer).not.toContain('demand within capacity');
    }
  });

  test('a string verdict awaiting unit confirmation blocks a favourable answer', () => {
    const pipe = envelopeOf('pipe_combined_loading', { internal_pressure_mpa: 60, external_pressure_mpa: 50 });
    for (const answer of answers([pipe])) {
      expect(answer).toContain('pass_fail = CHECK_UNITS');
      expect(answer).not.toContain('demand within capacity');
    }
  });

  test('a failed verdict with supplied factors survives a pass with the default factors', () => {
    const tool = toolNamed('pipe_pressure_containment_dnv');
    const ours = tool.codeValues.ours(tool.example);
    const values = tool.codeValues.fields.filter(f => !f.when || f.when(tool.example))
      .map(({ field, unit }) => ({ field, unit, value: field === 'gamma_m' ? 1.2 : ours[field] }));
    const pipe = envelopeOf(tool.name, { design_pressure_mpa: 30, code_values: { standard: 'Example', edition: '2030', clause: '1.2', values } });
    for (const answer of answers([pipe, envelopeOf('berthing_energy')])) {
      expect(answer).toContain('with_supplied_values.design_pressure_within_maop = false');
      expect(answer).toContain('with_our_values.design_pressure_within_maop = true');
      expect(answer).not.toContain('demand within capacity');
    }
  });

  test.each([
    ['spudcan_clay_crust_punch_through', {}, 'Peak loads for N = 6.34 and N = 6.05', 'spread_ratio: 1.02886'],
    ['spudcan_clay_crust_punch_through', { soft_gradient_kpa_m: 1 }, 'N = 6.34 only', 'spread_ratio: 1'],
    ['line_pressure_drop', {}, 'Swamee-Jain and Colebrook-White', 'swamee_jain_spread_percent: 0.57107'],
    ['line_pressure_drop', { flow_m3_h: 0.1 }, 'Laminar: f = 64/Re with no independent check', 'swamee_jain_spread_percent: null'],
  ])('%s identifies the basis of the spread with %j', (name, changes, basis, spread) => {
    const { markdown, html } = report({ results: [envelopeOf(name, changes)], include_html: true }).structuredContent.result;
    for (const text of [markdown, html]) {
      expect(text).not.toContain('Spread between codes');
      expect(text).toContain(basis);
      expect(text).toContain(spread);
    }
  });

  test('a report from two earlier results puts the answer first and has every section', () => {
    const hole = envelopeOf('hole_stress_concentration');
    const weld = envelopeOf('weld_preheat');
    const reply = report({ title: 'Plate and weld screen', project: 'Example 1', results: [hole, weld] });
    expect(reply.isError).toBe(false);
    const { result } = reply.structuredContent;
    expect(result.steps).toBe(2);
    const md = result.markdown;
    const headings = md.split('\n').filter(line => /^#{1,2} /.test(line));
    expect(headings).toEqual([
      '# Plate and weld screen',
      '## Answer',
      '## Inputs',
      '## Step 1: hole_stress_concentration',
      '## Step 2: weld_preheat',
      '## Assumptions and validity range',
      '## Review',
      '## Continual improvement',
    ]);
    expect(md).toContain('Project: Example 1');
    // Inputs as read, with the unit of the field in the source tool.
    expect(md).toContain('| 1 | remote_stress_mpa | 100 | MPa |');
    expect(md).toContain(`kt | ${Number(hole.result.kt.toPrecision(6))}`);
    expect(md).toContain(NOTICE);
    for (const ref of hole.method.references) expect(md).toContain(ref);
    // The review block stays blank.
    expect(md).toMatch(/\| Reviewer \|\s+\|/);
    expect(md).toMatch(/\| Decision \|\s+\|/);
  });

  test('the governing check is the highest utilisation over the steps', () => {
    const berth = envelopeOf('berthing_energy');
    const stability = envelopeOf('stability_weight');
    const { result } = report({ results: [berth, stability] }).structuredContent;
    const top = stability.result.lateral_utilisation;
    expect(top).toBeGreaterThan(1);
    expect(top).toBeGreaterThan(berth.result.utilisation);
    expect(result.governing).toEqual({ step: 2, tool: 'stability_weight', field: 'lateral_utilisation', utilisation: top });
    const answer = result.markdown.split('## Answer')[1].split('## Inputs')[0];
    expect(answer).toContain(`Governing check: lateral_utilisation = ${Number(top.toPrecision(6))} in step 2 (stability_weight)`);
    // stability_weight also fails its own is_stable flag, which the answer names first.
    expect(answer.trim().split('\n')[0]).toBe('- FAILED: step 2 (stability_weight): is_stable = false; it passes at true.');
    expect(answer).toContain('Overall: not met. 1 pass/fail flag(s) failed, listed first; 1 reported utilisation(s) exceed 1.0');
    expect(result.verdict).toBe('not met');
  });

  test('a report built from a pipeline_wall_check result states its governing check and overall verdict', () => {
    const wall = envelopeOf('pipeline_wall_check');
    const reply = report({ title: 'Pipeline wall check', results: [wall] });
    expect(reply.isError).toBe(false);
    const { result } = reply.structuredContent;
    expect(result.tools).toEqual(['pipeline_wall_check']);
    const answer = result.markdown.split('## Answer')[1].split('## Inputs')[0];
    // The highest utilisation names its check, and here it is the workflow's own governing check.
    const k = wall.result.checks.findIndex(row => row.check === wall.result.governing_check);
    const top = wall.result.checks[k].utilisation;
    expect(Math.max(...wall.result.checks.map(row => row.utilisation))).toBe(top);
    expect(answer).toContain(`Governing check: checks[${k}].utilisation = ${Number(top.toPrecision(6))} `
      + `(${wall.result.governing_check}) in step 1 (pipeline_wall_check)`);
    expect(answer).toContain(`Step 1 (pipeline_wall_check): overall = ${wall.result.overall}.`);
  });

  test('a failing pipeline_wall_check result reports overall FAIL in the answer', () => {
    const args = { ...toolNamed('pipeline_wall_check').example, wall_thickness_m: 0.006 };
    const wall = server().call('pipeline_wall_check', args).structuredContent;
    expect(wall.result.overall).toBe('FAIL');
    const { result } = report({ results: [wall] }).structuredContent;
    const answer = result.markdown.split('## Answer')[1].split('## Inputs')[0];
    expect(answer).toMatch(/^\n*- FAILED: step 1 \(pipeline_wall_check\): checks\[0\]\.pass_fail = FAIL\./);
    expect(answer).toContain('- FAILED: step 1 (pipeline_wall_check): overall = FAIL; it passes at PASS.');
  });

  test('a workflow result brings the assumptions and validity range of each of its step tools', () => {
    const wall = envelopeOf('pipeline_wall_check');
    expect(wall.assumptions).toContain("Each step's own assumptions are in steps.");
    const { result } = report({ results: [wall], include_html: true }).structuredContent;
    const section = result.markdown.split('## Assumptions and validity range')[1].split('## Review')[0];
    wall.steps.forEach((step, j) => {
      expect(section).toContain(`### Step 1.${j + 1}: ${step.tool}`);
      for (const line of [...step.assumptions, ...step.validity_range]) expect(section).toContain(`- ${line}`);
    });
    expect(result.html).toContain(`<h3>Step 1.4: ${wall.steps[3].tool}</h3>`);
  });

  test('an edited result number is refused', () => {
    const hole = envelopeOf('hole_stress_concentration');
    const edited = JSON.parse(JSON.stringify(hole));
    edited.result.kt *= 0.9;
    const reply = report({ results: [edited] });
    expect(reply.isError).toBe(true);
    expect(reply.content[0].text).toMatch(/results\.0: the review digest does not match/);
    // A digest is not a signature: an edit with a recomputed digest is caught by running the tool again.
    edited.review.digest = resultDigest(edited);
    const forged = report({ results: [edited] });
    expect(forged.isError).toBe(true);
    expect(forged.content[0].text).toMatch(/results\.0: the result of hole_stress_concentration does not match a recomputation/);
  });

  test('an edited input is refused by its input_hash', () => {
    const hole = envelopeOf('hole_stress_concentration');
    const edited = JSON.parse(JSON.stringify(hole));
    edited.inputs.remote_stress_mpa = 50;
    const reply = report({ results: [edited] });
    expect(reply.isError).toBe(true);
    expect(reply.content[0].text).toMatch(/results\.0: input_hash does not match/);
  });

  test('the HTML is one page with no external assets or scripts', () => {
    const { result } = report({ results: [envelopeOf('hole_stress_concentration')], include_html: true }).structuredContent;
    const html = result.html;
    expect(html.startsWith('<!DOCTYPE html>')).toBe(true);
    expect(html).not.toMatch(/<script|<link|<img|<iframe|\ssrc=|url\(|@import/i);
    expect(html).toContain(NOTICE);
  });

  test('a report is one logged call', () => {
    const entries = [];
    const s = server({ log: entry => entries.push(entry) });
    const hole = envelopeOf('hole_stress_concentration');
    expect(s.call('write_report', { results: [hole] }).isError).toBe(false);
    expect(entries.filter(e => e.event === 'mcp_tool_call').map(e => e.tool)).toEqual(['write_report']);
  });
});

test('workflow report preserves minimum walls and respects strict equality', () => {
  const { call } = server();
  const wall = TOOLS.find(t => t.name === 'pipeline_wall_check');
  for (const args of [wall.example, { ...wall.example, water_depth_m: 360.2840320061017 }]) {
    const result = call(wall.name, args).structuredContent;
    const { markdown } = call('write_report', { results: [result] }).structuredContent.result;
    expect(markdown).toContain(String(result.result.governing_required_wall_thickness_m));
    for (const row of result.result.checks) expect(markdown).toContain(String(row.required_wall_thickness_m));
    if (result.result.overall === 'FAIL') expect(markdown).not.toContain('demand within capacity');
  }
});

// The simulated test after PR #925: a report said "every reported utilisation is at or below 1.0" while its own
// propagating_buckle step showed the pipe at 1,500 m beyond the transition depth (external / propagating 1.04).
describe('write_report never gives an all-clear over a failed flag', () => {
  // One handler per call: these tests make more calls than the rate limit of one handler allows.
  const call = (name, args) => server().call(name, args);
  const run = (name, args) => {
    const reply = call(name, args);
    if (reply.isError) throw new Error(reply.content[0].text);
    return reply.structuredContent;
  };
  const answerOf = markdown => markdown.split('## Answer')[1].split('## Inputs')[0];
  const ALL_CLEAR = /every reported utilisation is at or below 1\.0|every pass\/fail flag passed/i;
  // X65, 12.75 in OD with a wall chosen so that 1,500 m is 4 % beyond the transition depth.
  const deepPipe = { outside_diameter_m: 0.32385, wall_thickness_m: 0.0206, smys_mpa: 448.16, water_depth_m: 1500 };

  test('a propagating buckle beyond its transition depth heads the answer, and no all-clear is given', () => {
    const berth = run('berthing_energy', toolNamed('berthing_energy').example);
    expect(berth.result.utilisation).toBeLessThanOrEqual(1);
    const buckle = run('propagating_buckle', deepPipe);
    expect(buckle.result.external_to_propagating_ratio).toBeGreaterThan(1);
    expect(buckle.result.external_to_propagating_ratio).toBeLessThan(1.1);
    const { result } = call('write_report', { results: [berth, buckle] }).structuredContent;
    const answer = answerOf(result.markdown);
    expect(answer).not.toMatch(ALL_CLEAR);
    expect(answer.trim().split('\n').slice(0, 2)).toEqual([
      '- FAILED: step 2 (propagating_buckle): depth_exceeds_arrestor_limit = true; it passes at false.',
      '- FAILED: step 2 (propagating_buckle): depth_exceeds_transition = true; it passes at false.',
    ]);
    expect(answer).toContain('Overall: not met. 2 pass/fail flag(s) failed, listed first.');
    expect(result.verdict).toBe('not met');
    expect(result.failed_flags.map(f => f.field)).toEqual(['depth_exceeds_arrestor_limit', 'depth_exceeds_transition']);
  });

  test('every golden case of every tool with a failed declared flag gives no all-clear and names the flag first', () => {
    const covered = new Set();
    const withFlags = TOOLS.filter(t => (t.verdicts || []).length && t.name !== 'write_report');
    for (const tool of withFlags) {
      for (const c of golden.cases.filter(g => g.tool === tool.name && g.outcome)) {
        const envelope = run(tool.name, c.arguments);
        // Failed as the tool declares it: a held value other than the pass value, a withheld verdict excepted.
        const failed = tool.verdicts.filter(v => {
          const value = envelope.result[v.field];
          return value !== undefined && value !== null && value !== 'CHECK_UNITS' && value !== v.pass
            && (typeof v.pass === 'boolean' || v.fail === value || /fail|exceed/i.test(value));
        });
        if (!failed.length) continue;
        covered.add(tool.name);
        const reply = call('write_report', { results: [envelope] });
        expect([tool.name, c.label, reply.isError]).toEqual([tool.name, c.label, false]);
        const { result } = reply.structuredContent;
        const answer = answerOf(result.markdown);
        expect([tool.name, c.label, ALL_CLEAR.test(answer)]).toEqual([tool.name, c.label, false]);
        expect([tool.name, c.label, result.verdict]).toEqual([tool.name, c.label, 'not met']);
        const first = answer.trim().split('\n')[0];
        expect([tool.name, c.label, first.startsWith(`- FAILED: step 1 (${tool.name}): `)]).toEqual([tool.name, c.label, true]);
        for (const v of failed) expect(answer).toContain(`(${tool.name}): ${v.field} = `);
      }
    }
    // Most tools with flags have a failing golden case; this keeps the cover from shrinking unseen.
    expect(covered.size).toBeGreaterThanOrEqual(12);
  });

  test('no golden case of any tool gets an all-clear while a result field reads fail or exceeds', () => {
    const failing = (value, key = '') => {
      if (Array.isArray(value)) return value.flatMap((v, i) => failing(v, `${key}[${i}]`));
      if (value && typeof value === 'object') return Object.entries(value).flatMap(([k, v]) => failing(v, key ? `${key}.${k}` : k));
      return typeof value === 'string' && /^(fail|exceeds)/i.test(value) ? [key] : [];
    };
    let checked = 0;
    const tooDeep = new Set();
    for (const c of golden.cases.filter(g => g.outcome && g.tool !== 'write_report')) {
      const envelope = run(c.tool, c.arguments);
      const reply = call('write_report', { results: [envelope] });
      // A result nested deeper than the JSON-RPC limit of 10 levels cannot be sent back as a step (cost_scope_crosscheck).
      if (!reply) { tooDeep.add(c.tool); continue; }
      if (reply.isError) continue; // a result that is not a report step (none today)
      const { result } = reply.structuredContent;
      const fields = failing(envelope.result);
      if (!fields.length) continue;
      checked += 1;
      expect([c.tool, c.label, fields, result.verdict]).toEqual([c.tool, c.label, fields, 'not met']);
      expect([c.tool, c.label, ALL_CLEAR.test(answerOf(result.markdown))]).toEqual([c.tool, c.label, false]);
    }
    expect(checked).toBeGreaterThanOrEqual(20);
    expect([...tooDeep]).toEqual(['cost_scope_crosscheck']);
  });

  test('undeclared flags: a status of fail or a false rating_satisfied is a failed flag', () => {
    const cover = golden.cases.find(g => g.tool === 'buried_pipe_cover_screen' && g.outcome
      && JSON.stringify(g.outcome.result).includes('"status":"fail"'));
    const { result } = call('write_report', { results: [run(cover.tool, cover.arguments)] }).structuredContent;
    expect(result.verdict).toBe('not met');
    expect(answerOf(result.markdown).trim().split('\n')[0]).toMatch(/^- FAILED: step 1 \(buried_pipe_cover_screen\): [\w.]*status = fail\.$/);
    const fault = golden.cases.find(g => g.tool === 'fault_current_point_to_point' && g.outcome && g.outcome.result.rating_satisfied === false);
    const r2 = call('write_report', { results: [run(fault.tool, fault.arguments)] }).structuredContent.result;
    expect(r2.failed_flags).toEqual([{ step: 1, tool: 'fault_current_point_to_point', field: 'rating_satisfied', value: false }]);
  });

  test('a verdict that is neither pass nor fail gives not established, not an all-clear', () => {
    const viv = run('riser_viv_screen', toolNamed('riser_viv_screen').example);
    const { result } = call('write_report', { results: [viv] }).structuredContent;
    if (viv.result.screening_pass_fail === 'pass') {
      expect(result.verdict).toBe('met');
    } else {
      expect(['not met', 'not established']).toContain(result.verdict);
      expect(answerOf(result.markdown)).not.toMatch(ALL_CLEAR);
    }
    const noDepth = run('propagating_buckle', { ...deepPipe, water_depth_m: undefined });
    const plain = call('write_report', { results: [run('berthing_energy', toolNamed('berthing_energy').example), noDepth] });
    const { result: r2 } = plain.structuredContent;
    expect(r2.verdict).toBe('not established');
    expect(answerOf(r2.markdown)).toContain('step 2 (propagating_buckle) reports none of its pass/fail flags');
    expect(answerOf(r2.markdown)).not.toMatch(ALL_CLEAR);
  });

  test('an all-clear needs every utilisation at or below 1.0 and every flag passed', () => {
    const shallow = run('propagating_buckle', { ...deepPipe, water_depth_m: 100 });
    expect(shallow.result.depth_exceeds_transition).toBe(false);
    const { result } = call('write_report', { results: [run('berthing_energy', toolNamed('berthing_energy').example), shallow] }).structuredContent;
    expect(result.verdict).toBe('met');
    expect(answerOf(result.markdown)).toContain('Every reported utilisation is at or below 1.0 and every pass/fail flag passed');
  });

  test('a status_aft of not established (tug_push_alongside) gives not established, not an all-clear', () => {
    const pull = golden.cases.find(g => g.tool === 'tug_push_alongside' && g.outcome && g.outcome.result.status_aft === 'not established');
    const envelope = run(pull.tool, pull.arguments);
    expect([envelope.result.status_forward, envelope.result.status_aft, envelope.result.utilisation_aft]).toEqual(['pass', 'not established', null]);
    const { result } = call('write_report', { results: [envelope] }).structuredContent;
    expect(result.verdict).toBe('not established');
    expect(answerOf(result.markdown)).not.toMatch(ALL_CLEAR);
    expect(answerOf(result.markdown)).toContain('status_aft');
    // sized (no tug count given) describes the result and is no verdict: the example stays met on its utilisations.
    const sized = run('tug_push_alongside', toolNamed('tug_push_alongside').example);
    expect([sized.result.status_forward, sized.result.status_aft]).toEqual(['sized', 'sized']);
    expect(call('write_report', { results: [sized] }).structuredContent.result.verdict).toBe('met');
  });

  test('a declared redundancy that fails (critical_power_capacity_screen) gives not met while utilisation is below 1.0', () => {
    const cases = [
      // [inputs, utilisation in normal operation, declared shortfall kW by hand, verdict]
      [{ design_it_load_kw: 1500, topology: 'N+1', path_ratings_kw: [475, 475, 475, 475] }, 1500 / 1900, 1500 - 3 * 475, 'not met'],
      [{ design_it_load_kw: 1000, topology: '2N', path_ratings_kw: [900, 900] }, 500 / 900, 1000 - 900, 'not met'],
      [{ design_it_load_kw: 1000, topology: 'N+3', path_ratings_kw: [400, 400, 400, 400] }, 1000 / 1600, 1000 - 400, 'not met'],
      [{ design_it_load_kw: 950, topology: 'N+1', path_ratings_kw: [1000, 300, 300, 300] }, 950 / 1900, 950 - 900, 'not met'],
      // N declares no redundancy, so declared_redundancy_met is true; but losing either module leaves a shortfall, and
      // main's concurrently_maintainable decision (#754) fails, so the step is not met.
      [{ design_it_load_kw: 900, topology: 'N', path_ratings_kw: [500, 450] }, 900 / 950, 0, 'not met'],
      [{ design_it_load_kw: 1350, topology: 'N+1', path_ratings_kw: [475, 475, 475, 475] }, 1350 / 1900, 0, 'met'],
    ];
    for (const [args, util, short, verdict] of cases) {
      const envelope = run('critical_power_capacity_screen', args);
      expect(envelope.result.utilisation).toBeCloseTo(util, 12);
      expect(envelope.result.utilisation).toBeLessThan(1);
      expect(envelope.result.declared_redundancy_shortfall_kw).toBeCloseTo(short, 9);
      expect(envelope.result.declared_redundancy_met).toBe(short === 0);
      const { result } = call('write_report', { results: [envelope] }).structuredContent;
      expect([args, result.verdict]).toEqual([args, verdict]);
      // Failed flags head the answer, in result order: concurrently_maintainable (main, #754) comes before
      // declared_redundancy_met when both fail.
      const failedLines = answerOf(result.markdown).trim().split('\n').filter(l => l.startsWith('- FAILED: '));
      expect(answerOf(result.markdown).trim().split('\n').slice(0, failedLines.length)).toEqual(failedLines);
      const declaredLine = '- FAILED: step 1 (critical_power_capacity_screen): declared_redundancy_met = false; it passes at true.';
      expect([args, failedLines.includes(declaredLine)]).toEqual([args, short > 0]);
      if (verdict === 'not met') expect(failedLines.length).toBeGreaterThan(0);
    }
  });
});

describe('write_report takes an unchanged result sent without its warnings', () => {
  const { call } = server();
  const buckle = () => call('propagating_buckle', { outside_diameter_m: 0.32385, wall_thickness_m: 0.0127, smys_mpa: 448.16, water_depth_m: 600 }).structuredContent;

  test('the warnings of the recomputation are used, and the report says so', () => {
    const full = buckle();
    expect(full.warnings.length).toBeGreaterThan(0);
    const { warnings, ...sent } = full;
    const reply = call('write_report', { results: [sent] });
    expect(reply.isError).toBe(false);
    const { result, warnings: notes } = reply.structuredContent;
    for (const w of full.warnings) expect(result.markdown).toContain(`- ${w}`);
    expect(result.markdown).toContain('Step 1 (propagating_buckle) was sent with its warnings left out; the result matched the recomputation');
    expect(notes).toEqual([expect.stringMatching(/^Step 1 \(propagating_buckle\): warnings sent left out; /)]);
    // Changed warnings are replaced too; the result itself is what is checked.
    const changed = call('write_report', { results: [{ ...full, warnings: [] }] }).structuredContent;
    expect(changed.result.markdown).toContain('was sent with its warnings changed');
  });

  test('a changed result is still refused when its warnings are left out', () => {
    const { warnings, ...sent } = buckle();
    const edited = { ...sent, result: { ...sent.result, depth_exceeds_transition: false } };
    delete edited.review;
    const reply = call('write_report', { results: [edited] });
    expect(reply.isError).toBe(true);
    expect(reply.content[0].text).toMatch(/results\.0: the result of propagating_buckle does not match a recomputation/);
  });
});

describe('write_report reply size', () => {
  const { call } = server();

  test('the reply text is the Markdown; HTML comes only with include_html', () => {
    const steps = ['hole_stress_concentration', 'berthing_energy', 'pipeline_wall_check']
      .map(name => call(name, toolNamed(name).example).structuredContent);
    const plain = call('write_report', { results: steps });
    expect(plain.isError).toBe(false);
    const { result } = plain.structuredContent;
    expect(result.html).toBeUndefined();
    expect(plain.content[0].text.startsWith(result.markdown)).toBe(true);
    expect(plain.content[0].text).toMatch(/\n---\nverdict: \w[\w ]*; input_hash sha256:[0-9a-f]{64}\. /);
    expect(plain.content[0].text.length).toBeLessThan(result.markdown.length + 300);
    const withHtml = call('write_report', { results: steps, include_html: true });
    expect(withHtml.structuredContent.result.html.startsWith('<!DOCTYPE html>')).toBe(true);
    expect(withHtml.structuredContent.result.markdown).toBe(result.markdown);
  });
});
