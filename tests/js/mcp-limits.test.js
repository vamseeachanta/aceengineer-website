/**
 * Values at a limit: every verdict and every inclusive range check uses mcp-server/limits.js.
 * The first block holds the faults that an independent check of the live server found on 18 Dec 2026.
 */
const { server, TOOLS, golden, toolNamed, toolRows } = require('./mcp-tools/_helpers');
const { LIMIT_REL_TOL, LIMIT_NOTE, atMost, atLeast, exceeds, below } = require('../../mcp-server/limits');
const { validate } = require('../../mcp-server/validate');
const { get } = require('./mcp-properties/_helpers');

const PIPE = { outside_diameter_m: 0.403, wall_thickness_m: 0.013, smys_mpa: 415, smts_mpa: 527 };
// Round pipe, safety factor 2 and no amplification: the allowable strain without pressure is t / (4 D), so R = 2 D^2 / t = 12.7008 m.
const LAY = { outside_diameter_m: 0.252, wall_thickness_m: 0.01, smys_mpa: 448, sagbend_radius_m: 1000, overbend_radius_m: 1000,
  sagbend_water_depth_m: 10, overbend_water_depth_m: 0, ovality_percent: 0, manufacturing: 'seamless',
  strain_amplification_factor: 1, bending_safety_factor: 2 };
const run = (name, args) => server().call(name, args);
const resultOf = (name, args) => {
  const reply = run(name, args);
  if (reply.isError) throw new Error(reply.content[0].text);
  return reply.structuredContent.result;
};

describe('the shared comparison', () => {
  test('accepts rounding at the limit and nothing a millionth beyond it', () => {
    expect(LIMIT_REL_TOL).toBe(1e-9);
    for (const limit of [1, 0.9, -3, 1e-12, 1e12]) {
      const away = limit + Math.abs(limit) * 1e-6;
      const near = limit + Math.abs(limit) * 1e-10;
      expect([atMost(near, limit), exceeds(near, limit), atMost(away, limit), exceeds(away, limit)]).toEqual([true, false, false, true]);
      expect([atLeast(limit, near), below(limit, near), atLeast(limit, away), below(limit, away)]).toEqual([true, false, false, true]);
    }
  });

  test('allows nothing beyond a limit of zero, and never treats infinity or NaN as at a limit', () => {
    expect(atLeast(-1e-300, 0)).toBe(false);
    expect(atMost(1e-300, 0)).toBe(false);
    expect([atMost(Infinity, 5), exceeds(Infinity, 5), atLeast(-Infinity, 5), below(-Infinity, 5)]).toEqual([false, true, false, true]);
    expect([atMost(NaN, 5), atLeast(NaN, 5), exceeds(NaN, 5), below(NaN, 5)]).toEqual([false, false, false, false]);
  });

  test('every reply states the rule in its method notes', () => {
    for (const tool of TOOLS) expect(run(tool.name, tool.example).structuredContent.method.limit_comparison).toBe(LIMIT_NOTE);
    expect(LIMIT_NOTE).toContain('1e-9');
  });
});

describe('faults reproduced from the independent check', () => {
  test.each([
    ['pipe_burst', { ...PIPE, burst_design_factor: 0.72, net_internal_pressure_mpa: 20.3472, pressure_type: 'hydrostatic_test' }, 'pass_fail', 'PASS'],
    ['pipe_combined_loading', { ...PIPE, internal_pressure_mpa: 28.434, external_pressure_mpa: 3, effective_tension_kn: 0, load_condition: 'operational' }, 'pass_fail', 'PASS'],
    ['stability_weight', { submerged_weight_n_per_m: 379.6, horizontal_peak_n_per_m: 82, lift_peak_n_per_m: 87, mu_soil: 0.4, gamma_sc: 1.3 }, 'is_stable', true],
    ['slay_strain', { ...LAY, overbend_radius_m: 12.7008 }, 'pass_fail', 'PASS'],
    ['berthing_energy', { displacement_t: 10000, approach_speed_m_s: 0.1, fender_rated_energy_kj: 52.5 }, 'adequate', true],
    ['towline_load', { continuous_bollard_pull_t: 33.2, towing_area: 'other', selected_mbl_t: 99.6 }, 'towline_strong_enough', true],
  ])('%s passes at its exact limit', (name, args, field, pass) => {
    const reply = run(name, args).structuredContent;
    expect(reply.result[field]).toBe(pass);
    // The fault needs a value that rounding puts just beyond the limit. The number is not adjusted.
    const utilisation = Math.max(...Object.entries(reply.result).filter(([key]) => /utilisation$/.test(key)).map(([, v]) => v));
    expect(utilisation).toBe(1.0000000000000002);
    expect(reply.warnings.join(' ')).not.toMatch(/fails|weaker/);
  });

  test('pipe_bending_external_pressure evaluates D/t = 50', () => {
    const args = { outside_diameter_m: 0.224, wall_thickness_m: 0.00448, smys_mpa: 415, external_pressure_mpa: 6.8, internal_pressure_mpa: 0,
      bending_strain_percent: 0.24, ovality_percent: 0.3, manufacturing: 'erw', load_condition: 'in_place' };
    expect(args.outside_diameter_m / args.wall_thickness_m).toBeGreaterThan(50);
    const result = resultOf('pipe_bending_external_pressure', args);
    expect(result.utilisation).toBeCloseTo(3.40523, 5);
    expect(result.pass_fail).toBe('FAIL');
  });

  test('corrosion_capacity evaluates d/t = 0.85', () => {
    const args = { outside_diameter_in: 22, wall_thickness_in: 0.204, defect_depth_in: 0.1734, defect_length_in: 7.3, smts_psi: 70400, pipe_temperature_c: 20 };
    expect(args.defect_depth_in / args.wall_thickness_in).toBeGreaterThan(0.85);
    expect(resultOf('corrosion_capacity', args).capacity_pressure_psi).toBeCloseTo(325.588, 3);
  });
});

// For each verdict: arguments whose demand is `s` times the limit, the verdict field, and its value on each side.
// A tool added later puts its rows in tests/js/mcp-tools/<tool>.js as `limitCases`, without the tool name;
// its function receives (s, tool).
const at = (name, args, pick) => pick(resultOf(name, args));
const SEABED = { submerged_weight_n_per_m: 600, horizontal_peak_n_per_m: 200, lift_peak_n_per_m: 100, mu_soil: 0.5, gamma_sc: 1.25 };
const BEND = toolNamed('pipe_bending_external_pressure').example;
const DEEP = { outside_diameter_m: 0.2191, wall_thickness_m: 0.0127, smys_mpa: 448.16, youngs_modulus_mpa: 207000, poisson_ratio: 0.3, manufacturing: 'seamless' };
const DNV = { ...PIPE, safety_class: 'normal' };
const KICK = toolNamed('casing_kick_tolerance').example;
const JTUBE = toolNamed('jtube_pull_in').example;
const FATIGUE = toolNamed('sn_fatigue_life').example;
const CALM = { hs_series_m: [1, 1, 2.5, 1], time_step_hours: 3, hs_limit_m: 1.5, required_duration_hours: 6 };
const VERDICTS = [
  ['sn_fatigue_life', 'damage', s => ({ ...FATIGUE, allowable_damage: 0.1,
    histogram_period_years: FATIGUE.histogram_period_years * at('sn_fatigue_life', { ...FATIGUE, allowable_damage: 0.1 }, r => r.miner_damage_over_design_life) / 0.1 / s }), 'pass_fail', 'PASS', 'FAIL'],
  ['weather_window', 'wave height', s => ({ ...CALM, hs_series_m: [1.5 * s, 1.5 * s, 2.5, 2.5] }), 'pass_fail', 'PASS', 'FAIL'],
  ['weather_window', 'duration', s => ({ ...CALM, required_duration_hours: 6 * s }), 'operation_fits_a_window', true, false],
  ['weather_window', 'workability', s => ({ ...CALM, required_workability_pct: 50 * s }), 'pass_fail', 'PASS', 'FAIL'],
  ...[['hydrostatic_test', 1], ['design_pressure', 0.8], ['incidental_pressure', 0.9]].map(([type, share]) => ['pipe_burst', `${type} pressure`,
    s => ({ ...PIPE, burst_design_factor: 0.72, net_internal_pressure_mpa: 20.3472 * share * s, pressure_type: type }), 'pass_fail', 'PASS', 'FAIL']),
  ['pipe_combined_loading', 'pressure and tension', s => {
    const base = { ...PIPE, internal_pressure_mpa: 20, external_pressure_mpa: 0, effective_tension_kn: 1500, load_condition: 'extreme' };
    const f = s / at('pipe_combined_loading', base, r => r.utilisation);
    return { ...base, internal_pressure_mpa: 20 * f, effective_tension_kn: 1500 * f };
  }, 'pass_fail', 'PASS', 'FAIL'],
  ['pipe_bending_external_pressure', 'strain and pressure', s => {
    const f = s / at('pipe_bending_external_pressure', BEND, r => r.utilisation);
    return { ...BEND, bending_strain_percent: BEND.bending_strain_percent * f, external_pressure_mpa: BEND.external_pressure_mpa * f };
  }, 'pass_fail', 'PASS', 'FAIL'],
  ['pipe_collapse', 'depth', s => ({ ...DEEP, water_depth_m: 1500 * s / at('pipe_collapse', { ...DEEP, water_depth_m: 1500 }, r => r.utilisation) }), 'pass_fail', 'PASS', 'FAIL'],
  ['propagating_buckle', 'arrestor limit', s => ({ ...PIPE_PB, water_depth_m: s * at('propagating_buckle', PIPE_PB, r => r.arrestor_water_depth_limit_m) }), 'depth_exceeds_arrestor_limit', false, true],
  ['propagating_buckle', 'transition depth', s => ({ ...PIPE_PB, water_depth_m: s * at('propagating_buckle', PIPE_PB, r => r.transition_water_depth_m) }), 'depth_exceeds_transition', false, true],
  ['pipe_pressure_containment_dnv', 'pressure', s => ({ ...DNV, design_pressure_mpa: s * at('pipe_pressure_containment_dnv', DNV, r => r.maop_mpa) }), 'design_pressure_within_maop', true, false],
  ['stability_weight', 'lateral', s => ({ ...SEABED, submerged_weight_n_per_m: 625 / s }), 'is_stable', true, false],
  ['stability_weight', 'uplift', s => ({ ...SEABED, horizontal_peak_n_per_m: 0, submerged_weight_n_per_m: 125 / s }), 'is_stable', true, false],
  ['slay_strain', 'overbend', s => ({ ...LAY, overbend_radius_m: 12.7008 / s }), 'pass_fail', 'PASS', 'FAIL'],
  ['slay_strain', 'sagbend', s => ({ ...LAY, sagbend_water_depth_m: 0, sagbend_radius_m: 12.7008 / s }), 'pass_fail', 'PASS', 'FAIL'],
  ['berthing_energy', 'energy', s => ({ displacement_t: 10000, approach_speed_m_s: 0.1, fender_rated_energy_kj: 52.5 / s }), 'adequate', true, false],
  ['casing_kick_tolerance', 'minimum volume', s => ({ ...KICK, minimum_volume_bbl: s * at('casing_kick_tolerance', KICK, r => r.kick_tolerance_bbl) }), 'volume_pass_fail', 'PASS', 'FAIL'],
  ['casing_kick_tolerance', 'minimum volume, overall', s => ({ ...KICK, minimum_volume_bbl: s * at('casing_kick_tolerance', KICK, r => r.kick_tolerance_bbl) }), 'pass_fail', 'PASS', 'FAIL'],
  ['casing_kick_tolerance', 'kick margin', s => ({ ...KICK, fracture_emw_at_shoe_ppg: 16 / s }), 'shoe_margin_pass_fail', 'PASS', 'FAIL'],
  ['casing_kick_tolerance', 'kick margin, overall', s => ({ ...KICK, fracture_emw_at_shoe_ppg: 16 / s }), 'pass_fail', 'PASS', 'FAIL'],
  ['jtube_pull_in', 'bending stress', s => ({ ...JTUBE, allowable_bending_stress_mpa: at('jtube_pull_in', JTUBE, r => r.peak_bending_stress_mpa) / s }), 'bending_pass_fail', 'PASS', 'FAIL'],
  ['towline_load', 'breaking load', s => ({ continuous_bollard_pull_t: 33.2, towing_area: 'other', selected_mbl_t: 99.6 / s }), 'towline_strong_enough', true, false],
  ...toolRows('limitCases'),
];
const PIPE_PB = { outside_diameter_m: 0.403, wall_thickness_m: 0.013, smys_mpa: 415 };

describe('both sides of the limit for every verdict', () => {
  test('the table covers every verdict of every tool, and no verdict is left undeclared', () => {
    const declared = TOOLS.filter(t => t.verdicts).map(t => t.name).sort();
    expect([...new Set(VERDICTS.map(([name]) => name))].sort()).toEqual(declared);
    const VERDICT_FIELD = /^overall$|pass_fail|^is_|adequate|strong_enough|within|exceeds|fits|^velocity_check_status$/;
    for (const tool of TOOLS) {
      const fields = new Set();
      for (const c of golden.cases.filter(c => c.tool === tool.name && c.outcome)) {
        for (const [key, value] of Object.entries(c.outcome.result)) {
          if (VERDICT_FIELD.test(key)) fields.add(key);
          if (value && typeof value === 'object' && !Array.isArray(value)) {
            for (const [sub, status] of Object.entries(value)) {
              if (status === 'pass' || status === 'fail') fields.add(key + '.' + sub);
            }
          }
        }
      }
      expect([tool.name, [...fields].sort()]).toEqual([tool.name, (tool.verdicts || []).map(v => v.field).sort()]);
    }
  });

  test.each(VERDICTS)('%s, %s', (name, _label, argsAt, field, pass, fail) => {
    const verdict = s => get(resultOf(name, argsAt(s, toolNamed(name))), field);
    expect([1 - 1e-6, 1, 1 + 1e-10].map(verdict)).toEqual([pass, pass, pass]);
    expect([1 + 1e-6, 1.01].map(verdict)).toEqual([fail, fail]);
  });
});

// Arguments with one inclusive limit, and the refusal when it is passed. `s` above 1 is beyond the limit.
const example = name => toolNamed(name).example;
const WALL = { design_pressure_mpa: 10, outside_diameter_mm: 323.9, corrosion_allowance_mm: 0, mill_undertolerance_fraction: 0, smts_mpa: 414 };
const B311 = { allowable_stress_mpa: 118, joint_efficiency: 1, weld_strength_factor: 1, y: 0.4 };
const B313 = { allowable_stress_mpa: 138, quality_factor: 1, weld_strength_factor: 1, y: 0.4 };
const ANODE = example('cathodic_protection_anode_design');
const MUD = example('mudmat_bearing_capacity');
const REFUSALS = [
  ['pipe_burst', s => ({ ...PIPE, smts_mpa: PIPE.smys_mpa / s }), /smts_mpa must be at least/],
  ['pipe_combined_loading', s => ({ ...example('pipe_combined_loading'), smts_mpa: 448.16 / s }), /smts_mpa must be at least/],
  ['pipe_combined_loading', s => ({ ...example('pipe_combined_loading'), internal_pressure_mpa: 20 / s, external_pressure_mpa: 20 }), /internal_pressure_mpa must be at least/],
  ['pipe_pressure_containment_dnv', s => ({ ...DNV, smts_mpa: PIPE.smys_mpa / s }), /smts_mpa must be at least/],
  ['pipe_bending_external_pressure', s => ({ ...BEND, outside_diameter_m: 0.224 * s, wall_thickness_m: 0.00448 }), /must not exceed 50/],
  ['pipe_bending_external_pressure', s => ({ ...BEND, internal_pressure_mpa: BEND.external_pressure_mpa * s }), /internal_pressure_mpa must be at most/],
  ['corrosion_capacity', s => ({ ...example('corrosion_capacity'), wall_thickness_in: 0.204, defect_depth_in: 0.1734 * s }), /at most 0\.85/],
  ['corrosion_capacity', s => ({ ...example('corrosion_capacity'), smts_psi: 90650 * s }), /grades above X80/],
  ['corrosion_capacity', s => ({ ...example('corrosion_capacity'), pipe_temperature_c: 50 * s }), /smts_reduction_psi above 0 is required/],
  ['slay_strain', s => ({ ...LAY, outside_diameter_m: 0.5 * s }), /must not exceed 50/],
  ['slay_strain', s => ({ outside_diameter_m: 0.3, sagbend_radius_m: 3 / s, overbend_radius_m: 100 }), /at least 10 times/],
  ['slay_strain', s => ({ outside_diameter_m: 0.3, sagbend_radius_m: 100, overbend_radius_m: 3 / s }), /at least 10 times/],
  ['snapback_energy', s => ({ ...example('snapback_energy'), line_load_t: 200 * s, line_mbl_t: 200 }), /at most line_mbl_t/],
  ['mooring_catenary', s => ({ H: 1962, height: 50, length: 150 / s, weight: 1000 }), /at least the suspended arc/],
  ['mudmat_bearing_capacity', s => ({ ...MUD, width_b_m: 4 * s, length_l_m: 4 }), /width_b_m must be at most/],
  ['mudmat_bearing_capacity', s => ({ width_b_m: 4, length_l_m: 8, embedment_depth_m: 1, condition: 'drained', submerged_unit_weight_kn_m3: 9,
    friction_angle_deg: 30, interface_friction_angle_deg: 30 * s, vertical_load_kn: 2000 }), /interface_friction_angle_deg must be at most/],
  ['weather_window', s => ({ ...CALM, required_duration_hours: 12 * s }), /series is shorter/],
  ['pipe_wall_thickness', s => ({ ...WALL, b31_1: { ...B311, allowable_stress_mpa: 414 / 3.5 * s } }), /SMTS\/3\.5/],
  ['pipe_wall_thickness', s => ({ ...WALL, b31_3: { ...B313, allowable_stress_mpa: 138 * s } }), /SMTS\/3 = /],
  ['pipe_wall_thickness', s => ({ ...WALL, smys_mpa: 414 * s, b31_4: { design_factor: 0.72, joint_factor: 1 } }), /smys_mpa must not exceed/],
  ['pipe_wall_thickness', s => ({ ...WALL, design_pressure_mpa: 0.385 * 100 * s, b31_1: { ...B311, allowable_stress_mpa: 100, y: 1 } }), /B31\.1: P\/\(SE\) above/],
  ['pipe_wall_thickness', s => ({ ...WALL, design_pressure_mpa: 0.385 * 100 * s, b31_3: { ...B313, allowable_stress_mpa: 100, y: 1 } }), /B31\.3: P\/\(SE\) above/],
  ['cathodic_protection_anode_design', s => ({ ...ANODE, anode_utilisation_factor: 0.9 * s }), /anode_utilisation_factor/],
  ['cathodic_protection_anode_design', s => ({ ...ANODE, initial_coating_breakdown_factor: 0.5 * s, mean_coating_breakdown_factor: 0.5, final_coating_breakdown_factor: 0.5 }), /must not fall/],
  ['cathodic_protection_anode_design', s => ({ ...ANODE, initial_coating_breakdown_factor: 0.1, mean_coating_breakdown_factor: 0.5 * s, final_coating_breakdown_factor: 0.5 }), /must not fall/],
  ['cathodic_protection_anode_design', s => ({ ...ANODE, anode_length_m: 1, anode_equivalent_radius_m: 0.05, anode_net_mass_kg: Math.PI * 0.05 ** 2 * 2800 * s }), /more aluminium alloy/],
];

describe('both sides of every inclusive range check', () => {
  test.each(REFUSALS)('%s: %#', (name, argsAt, refusal) => {
    for (const s of [1 - 1e-6, 1, 1 + 1e-10]) expect(run(name, argsAt(s)).isError).toBe(false);
    const reply = run(name, argsAt(1 + 1e-6));
    expect(reply.isError).toBe(true);
    expect(reply.content[0].text).toMatch(refusal);
  });

  test('a wall computed at D/6 is at the excluded limit on either side of rounding', () => {
    // B31.4: t = P D / (2 F E SMYS) = D/6 when P = F SMYS / 3.
    const args = s => ({ ...WALL, smts_mpa: 500, smys_mpa: 200, design_pressure_mpa: 0.72 * 200 / 3 * s, b31_4: { design_factor: 0.72, joint_factor: 1 } });
    expect(run('pipe_wall_thickness', args(1 - 1e-6)).isError).toBe(false);
    for (const s of [1 - 1e-10, 1, 1 + 1e-6]) expect(run('pipe_wall_thickness', args(s)).content[0].text).toMatch(/reaches D\/6/);
  });

  test('the mudmat slides only beyond its sliding resistance', () => {
    const args = s => ({ width_b_m: 4, length_l_m: 8, embedment_depth_m: 0, condition: 'undrained', submerged_unit_weight_kn_m3: 6,
      undrained_shear_strength_kpa: 10, vertical_load_kn: 800, horizontal_load_kn: 320 * s });
    for (const s of [1, 1 + 1e-10]) expect(resultOf('mudmat_bearing_capacity', args(s)).vertical_capacity_kn).toBeGreaterThan(0);
    expect(resultOf('mudmat_bearing_capacity', args(1 + 1e-6)).vertical_capacity_kn).toBe(0);
  });

  test('sn_fatigue_life withholds the PASS below 1e4 allowable cycles, not at 1e4', () => {
    const one = { ...FATIGUE, detail_class: 'D', environment: 'air', thickness_mm: 25 };
    const stress = 10 ** ((12.164 - 4) / 3);
    const args = s => ({ ...one, stress_histogram: [{ stress_range_mpa: stress * s, cycles: 1 }] });
    for (const s of [1, 1 + 1e-11]) expect(resultOf('sn_fatigue_life', args(s)).pass_fail).toBe('PASS');
    const below = run('sn_fatigue_life', args(1 + 1e-6));
    expect(below.isError).toBe(false);
    expect(below.structuredContent.result.pass_fail).toBe('OUTSIDE_CURVE_RANGE');
    expect(below.structuredContent.warnings[0]).toMatch(/fewer than 1e4 allowable cycles/);
  });

  test('scatter_workability counts a sea state at the limit and not one beyond it', () => {
    const args = s => ({ Hs: [1, 1.5 * s], Tp: [8], counts: [[3], [1]], limits: 1.5 });
    expect([1, 1 + 1e-10, 1 + 1e-6].map(s => resultOf('scatter_workability', args(s)).operability_pct)).toEqual([100, 100, 75]);
  });

  test('every inclusive bound of every input schema allows for rounding only', () => {
    let bounds = 0;
    const visit = schema => {
      for (const [key, beyond, words] of [['minimum', -1, 'at least'], ['maximum', 1, 'at most']]) {
        const bound = schema[key];
        if (typeof bound !== 'number' || bound === 0 || schema.type === 'integer' || schema.multipleOf) continue;
        bounds += 1;
        const only = { type: 'object', properties: { x: { type: 'number', [key]: bound } } };
        const value = rel => bound + beyond * Math.abs(bound) * rel;
        expect(validate(only, { x: value(1e-10) })).toBeNull();
        expect(validate(only, { x: value(1e-6) })).toContain(`x: must be ${words} ${bound}`);
      }
      for (const sub of Object.values(schema.properties || {})) visit(sub);
      if (schema.items) visit(schema.items);
    };
    for (const tool of TOOLS) visit(tool.inputSchema);
    expect(bounds).toBeGreaterThan(100);
  });
});
