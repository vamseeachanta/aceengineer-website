/**
 * write_report: tests specific to this tool. Shared checks run in mcp-server.test.js.
 * The step results come from live calls of other Deckhand tools in the same server, never from this tool.
 */
const { server, TOOLS, NOTICE } = require('./mcp-tools/_helpers');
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

  const answers = results => {
    const { markdown, html } = report({ results }).structuredContent.result;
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

  test('a shoe broken down by the mud reaches the answer, and an unbroken shoe accepts nothing', () => {
    const tool = TOOLS.find(t => t.name === 'surface_pressure_masp');
    const run = args => server().call(tool.name, args).structuredContent;
    const intact = run(tool.example);
    expect(intact.result.shoe_broken_down).toBe(false);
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
    const { markdown, html } = report({ results: [envelopeOf(name, changes)] }).structuredContent.result;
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
    expect(answer).toContain('Overall: 1 reported utilisation(s) exceed 1.0');
  });

  const answerOf = md => md.split('## Answer')[1].split('## Inputs')[0];
  const wallCheck = over => {
    const reply = server().call('pipeline_wall_check', { ...toolNamed('pipeline_wall_check').example, ...over });
    expect(reply.isError).toBe(false);
    return reply.structuredContent;
  };

  test('a report built from a pipeline_wall_check result states its governing check and overall verdict', () => {
    const wall = envelopeOf('pipeline_wall_check');
    const reply = report({ title: 'Pipeline wall check', results: [wall] });
    expect(reply.isError).toBe(false);
    const { result } = reply.structuredContent;
    expect(result.tools).toEqual(['pipeline_wall_check']);
    const answer = answerOf(result.markdown);
    // The workflow's own governing check (thickest required wall); here it also has the highest utilisation.
    expect(wall.result.governing_check).toBe('specific_gravity');
    expect(answer).toContain('Governing check: specific_gravity in step 1 (pipeline_wall_check), the check that needs the thickest wall '
      + `(governing_required_wall_thickness_m = ${String(wall.result.governing_required_wall_thickness_m)} m), as that step defines it.`);
    expect(answer).toContain('Highest utilisation: checks[3].utilisation = 0.873918 (specific_gravity) in step 1 (pipeline_wall_check)');
    expect(answer).toContain(`Step 1 (pipeline_wall_check): overall = ${wall.result.overall}.`);
  });

  // Required walls by hand (API RP 1111 p_p = 24 SMYS (t/D)^2.4, limit 0.80 p_p = 1025 x 9.81 x h; SG = 1 from the
  // steel, 900 kg/m3 coating 3 mm thick and 1025 kg/m3 water areas on D = 0.32385 m): buckle 9.937965 mm at 200 m and
  // 11.767083 mm at 300 m; specific gravity 10.992897 mm at any depth.
  test('a failing workflow names the check that needs the thickest wall, not the highest utilisation', () => {
    const wall = wallCheck({ wall_thickness_m: 0.006 });
    expect(wall.result.overall).toBe('FAIL');
    expect(wall.result.governing_check).toBe('specific_gravity');
    expect(wall.result.governing_required_wall_thickness_m * 1000).toBeCloseTo(10.992897, 5);
    const { result } = report({ results: [wall] }).structuredContent;
    const answer = answerOf(result.markdown);
    expect(answer).toContain('Governing check: specific_gravity in step 1 (pipeline_wall_check), the check that needs the thickest wall '
      + `(governing_required_wall_thickness_m = ${String(wall.result.governing_required_wall_thickness_m)} m), as that step defines it.`);
    expect(answer).toContain('Highest utilisation: checks[2].utilisation = 3.357 (propagating_buckle) in step 1 (pipeline_wall_check)');
    expect(answer).not.toContain('Governing check: checks[');
    expect(answer).toContain('Step 1 (pipeline_wall_check): overall = FAIL.');
    expect(result.html).toContain('<li>Governing check: specific_gravity in step 1 (pipeline_wall_check)');
    expect(result.html).not.toContain('<li>Governing check: checks[');
    expect(result.governing).toEqual({ step: 1, tool: 'pipeline_wall_check', field: 'governing_check', check: 'specific_gravity',
      required_wall_thickness_m: wall.result.governing_required_wall_thickness_m });
    expect(result.highest_utilisation).toEqual({ step: 1, tool: 'pipeline_wall_check', field: 'checks[2].utilisation',
      utilisation: wall.result.checks[2].utilisation, check: 'propagating_buckle' });
  });

  test('a passing workflow at 300 m names propagating buckle as governing although specific gravity has the highest utilisation', () => {
    const wall = wallCheck({ water_depth_m: 300 });
    expect(wall.result.overall).toBe('PASS');
    expect(wall.result.governing_check).toBe('propagating_buckle');
    expect(wall.result.governing_required_wall_thickness_m * 1000).toBeCloseTo(11.767083, 5);
    const { result } = report({ results: [wall] }).structuredContent;
    const answer = answerOf(result.markdown);
    expect(answer).toContain('Governing check: propagating_buckle in step 1 (pipeline_wall_check), the check that needs the thickest wall '
      + `(governing_required_wall_thickness_m = ${String(wall.result.governing_required_wall_thickness_m)} m), as that step defines it.`);
    expect(answer).toContain('Highest utilisation: checks[3].utilisation = 0.873918 (specific_gravity)');
    expect(result.html).toContain('<li>Governing check: propagating_buckle in step 1');
    expect(result.governing.check).toBe('propagating_buckle');
    expect(result.highest_utilisation.check).toBe('specific_gravity');
  });

  test('two workflow steps each name their own governing check and no single one is named across them', () => {
    const { result } = report({ results: [wallCheck({}), wallCheck({ water_depth_m: 300 })] }).structuredContent;
    const answer = answerOf(result.markdown);
    expect(answer).toContain('Step 1 (pipeline_wall_check) governing check: specific_gravity');
    expect(answer).toContain('Step 2 (pipeline_wall_check) governing check: propagating_buckle');
    expect(answer).not.toContain('Governing check:');
    expect(answer).toContain('2 steps state their own governing check');
    expect(result.governing).toBeNull();
    expect(result.highest_utilisation).toMatchObject({ step: 1, check: 'specific_gravity' });
  });

  test('a workflow step does not take over governing from a failing step of another tool', () => {
    const stability = envelopeOf('stability_weight');
    expect(stability.result.lateral_utilisation).toBeGreaterThan(1);
    const { result } = report({ results: [stability, wallCheck({})] }).structuredContent;
    const answer = answerOf(result.markdown);
    expect(result.governing).toBeNull();
    expect(result.highest_utilisation).toMatchObject({ step: 1, tool: 'stability_weight', field: 'lateral_utilisation' });
    // The first line is the failing step's utilisation, not the passing workflow's check.
    expect(answer.trim().split('\n')[0]).toBe(`- Highest utilisation: lateral_utilisation = ${Number(stability.result.lateral_utilisation.toPrecision(6))} `
      + 'in step 1 (stability_weight), the highest of 6 utilisations reported.');
    expect(answer).not.toContain('Governing check:');
    expect(answer).toContain('Step 2 (pipeline_wall_check) governing check: specific_gravity');
    expect(answer).toContain('no single governing check is named across the steps');
    // The workflow verdict does not hide the other step's utilisation above 1.0.
    expect(answer).toContain('Overall: 1 reported utilisation(s) exceed 1.0');
  });

  test('a workflow step next to a passing plain tool still names no single governing check', () => {
    const berth = envelopeOf('berthing_energy');
    expect(berth.result.utilisation).toBeLessThanOrEqual(1);
    const { result } = report({ results: [wallCheck({}), berth] }).structuredContent;
    expect(result.governing).toBeNull();
    expect(answerOf(result.markdown)).not.toContain('demand within capacity');
  });

  // 261 m: buckle wall 0.0111037... m by hand, so a wall rounded to six figures (0.0111037) fails the buckle check.
  test('the governing required wall is printed unrounded, so the printed wall passes the check', () => {
    const wall = wallCheck({ water_depth_m: 261 });
    expect(wall.result.governing_check).toBe('propagating_buckle');
    const need = wall.result.governing_required_wall_thickness_m;
    expect(need * 1000).toBeCloseTo(11.10372, 4);
    const { result } = report({ results: [wall] }).structuredContent;
    const answer = answerOf(result.markdown);
    expect(answer).toContain(`(governing_required_wall_thickness_m = ${String(need)} m)`);
    expect(answer).not.toContain('= 0.0111037 m)');
    const printed = Number(answer.match(/governing_required_wall_thickness_m = ([0-9.e-]+) m/)[1]);
    expect(wallCheck({ water_depth_m: 261, wall_thickness_m: printed }).result.overall).toBe('PASS');
    expect(wallCheck({ water_depth_m: 261, wall_thickness_m: 0.0111037 }).result.overall).toBe('FAIL');
  });

  // pipe_wall_thickness example (10 MPa, 323.9 mm, 3 mm allowance), by hand: B31.4 10 x 323.9 / (2 x 0.72 x 241) + 3
  // = 12.333218 mm; B31.1 (3239 / 244 + 3) / 0.875 = 18.599532 mm. Both print to six figures, below the tool's wall,
  // so the assumption may claim unrounded walls only for the pipeline_wall_check keys the results table leaves unrounded.
  test('the rounding assumption names only the walls the report prints unrounded', () => {
    const pipe = envelopeOf('pipe_wall_thickness');
    expect(pipe.result.governing_nominal_thickness_mm).toBeCloseTo(18.599532, 5);
    const b314 = pipe.result.codes.find(c => Math.abs(c.nominal_thickness_mm - 12.333218) < 1e-5);
    expect(b314).toBeDefined();
    const reply = report({ results: [pipe] }).structuredContent;
    expect(reply.result.markdown).toContain('| governing_nominal_thickness_mm | 18.5995 |');
    expect(reply.result.markdown).toContain('| nominal_thickness_mm | 12.3332 |'.replace('nominal', `codes[${pipe.result.codes.indexOf(b314)}].nominal`));
    const rounding = reply.assumptions.find(a => a.startsWith('The report shows the inputs'));
    expect(rounding).not.toMatch(/except required wall thicknesses,/);
    expect(rounding).toContain('except the required wall thicknesses of a pipeline_wall_check step '
      + '(required_wall_thickness_m and governing_required_wall_thickness_m), which are shown unrounded');
    expect(rounding).toContain('such as those of pipe_wall_thickness, are rounded to six significant figures');
    // The pipeline_wall_check walls are the ones left unrounded in the results table.
    const wall = wallCheck({ water_depth_m: 261 });
    const need = wall.result.governing_required_wall_thickness_m;
    expect(report({ results: [wall] }).structuredContent.result.markdown)
      .toContain(`| governing_required_wall_thickness_m | ${String(need)} |`);
  });

  test('a workflow check met at no wall is named as governing with that reason', () => {
    // Steel at 500 kg/m3, no coating, empty: SG = 500 (D^2 - (D - 2t)^2) / (1025 D^2) < 1 at every wall;
    // at t = 0.0127 m, 1 / SG = 13.602168 by hand.
    const wall = wallCheck({ steel_density_kg_m3: 500, coating_thickness_m: 0 });
    expect(wall.result.governing_required_wall_thickness_m).toBeNull();
    const { result } = report({ results: [wall] }).structuredContent;
    const answer = answerOf(result.markdown);
    expect(answer).toContain('Governing check: specific_gravity in step 1 (pipeline_wall_check), the check that needs the thickest wall '
      + '(not met at any wall within the tool limits), as that step defines it.');
    expect(answer).toContain('Highest utilisation: checks[3].utilisation = 13.6022 (specific_gravity)');
    expect(result.governing).toMatchObject({ check: 'specific_gravity', required_wall_thickness_m: null });
  });

  // Input domain of write_report (checked by validate.js against inputSchema, then by checked()): results is a list of
  // 1 to 8 objects with tool and input_hash texts of the given patterns and inputs and result objects, unchanged;
  // title and project are texts of at most 120 and 80 characters. Arguments arrive as JSON, so a NaN token is
  // malformed JSON and 1e400 reads as Infinity; neither reaches the report.
  test('write_report refuses every out-of-domain value of each input', () => {
    const { handle } = server();
    const wall = wallCheck({});
    const raw = args => {
      const body = `{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"write_report","arguments":${args}}}`;
      const reply = handle({ method: 'POST', headers: { 'content-type': 'application/json' }, body });
      return reply.body ? JSON.parse(reply.body) : null;
    };
    const refused = reply => (reply.error !== undefined) || reply.result.isError === true;
    const item = JSON.stringify(wall);
    const bad = ['true', 'false', 'null', 'NaN', '1e400', '-0', '7', '"abc"', '""', '"2026-12-26T00:00:00Z"', '[]', '{}'];
    const withItem = (key, v) => `{"results":[${item.slice(0, -1)},${JSON.stringify(key)}:${v}}]}`;
    for (const v of bad) {
      if (v !== '[]') expect(refused(raw(`{"results":${v}}`))).toBe(true);
      expect(refused(raw(`{"results":[${v}]}`))).toBe(true);
      for (const key of ['tool', 'input_hash', 'inputs', 'result']) expect(refused(raw(withItem(key, v)))).toBe(true);
      if (!v.startsWith('"')) {
        expect(refused(raw(`{"results":[${item}],"title":${v}}`))).toBe(true);
        expect(refused(raw(`{"results":[${item}],"project":${v}}`))).toBe(true);
      }
    }
    expect(refused(raw(`{"results":[${item}],"title":${JSON.stringify('x'.repeat(121))}}`))).toBe(true);
    expect(refused(raw(`{"results":[${item}],"project":${JSON.stringify('x'.repeat(81))}}`))).toBe(true);
    // A fully missing field, and a whole checks column removed from the workflow result.
    for (const key of ['tool', 'input_hash', 'inputs', 'result']) {
      const { [key]: dropped, ...rest } = wall;
      expect(refused(raw(JSON.stringify({ results: [rest] })))).toBe(true);
    }
    const noColumn = JSON.parse(item);
    noColumn.result.checks.forEach(row => { delete row.required_wall_thickness_m; });
    expect(refused(raw(JSON.stringify({ results: [noColumn] })))).toBe(true);
    const otherGoverning = JSON.parse(item);
    otherGoverning.result.governing_check = 'propagating_buckle';
    expect(refused(raw(JSON.stringify({ results: [otherGoverning] })))).toBe(true);
    // The same item unchanged is accepted, so the refusals above come from the values given.
    expect(refused(raw(`{"results":[${item}],"title":"2026-12-26","project":"09:30"}`))).toBe(false);
  });

  test('a workflow result brings the assumptions and validity range of each of its step tools', () => {
    const wall = envelopeOf('pipeline_wall_check');
    expect(wall.assumptions).toContain("Each step's own assumptions are in steps.");
    const { result } = report({ results: [wall] }).structuredContent;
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
    const { result } = report({ results: [envelopeOf('hole_stress_concentration')] }).structuredContent;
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
