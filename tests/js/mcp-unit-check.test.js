/**
 * Inputs that look as if they were entered in another unit: mcp-server/unit-check.js.
 */
const fs = require('fs');
const path = require('path');
const { server, TOOLS, golden, toolNamed, toolRows, ROOT } = require('./mcp-tools/_helpers');
const { loadToolDir } = require('../parity/fixture');
const { WITHHELD_WARNING, unitWarnings, declaredUnit } = require('../../mcp-server/unit-check');

const envelope = (name, args) => {
  const reply = server().call(name, args);
  if (reply.isError) throw new Error(reply.content[0].text);
  return reply.structuredContent;
};
const SOIL = { lift_peak_n_per_m: 87, mu_soil: 0.4, gamma_sc: 1.3 };

describe('faults reproduced from the independent check', () => {
  test('stability_weight: 137 N/m entered as 0.137 gives no PASS', () => {
    const slip = envelope('stability_weight', { ...SOIL, submerged_weight_n_per_m: 558.34, horizontal_peak_n_per_m: 0.137 });
    expect(slip.result.is_stable).toBeNull();
    expect(slip.result.required_weight_n_per_m).toBeCloseTo(113.54525, 5); // numbers as entered
    expect(slip.warnings[0]).toMatch(/horizontal_peak_n_per_m, read as 0\.137 N\/m.*lift is more than 10 times the horizontal load.*kN\/m must be multiplied by 1000/);
    expect(slip.warnings[1]).toBe(WITHHELD_WARNING);
    const right = envelope('stability_weight', { ...SOIL, submerged_weight_n_per_m: 558.34, horizontal_peak_n_per_m: 137 });
    expect([right.result.is_stable, right.warnings.some(w => /Check the unit/.test(w))]).toEqual([false, false]);
  });

  test('stability_weight: 0.682 kN/m entered as N/m keeps its FAIL and warns', () => {
    const slip = envelope('stability_weight', { ...SOIL, submerged_weight_n_per_m: 0.682, horizontal_peak_n_per_m: 137 });
    expect(slip.result.is_stable).toBe(false);
    expect(slip.warnings[0]).toMatch(/submerged_weight_n_per_m.*ordinary range of 4 to 50000 N\/m/);
    expect(slip.warnings).not.toContain(WITHHELD_WARNING);
  });

  test('stability_weight: heavier loads in kN/m that fall inside the range are caught by their ratio', () => {
    const base = { submerged_weight_n_per_m: 8000, mu_soil: 0.6, gamma_sc: 1.3 };
    const one = envelope('stability_weight', { ...base, horizontal_peak_n_per_m: 5, lift_peak_n_per_m: 4000 });
    expect([one.result.is_stable, one.warnings[0]]).toEqual([null, expect.stringMatching(/lift is more than 10 times the horizontal load/)]);
    const both = envelope('stability_weight', { ...base, horizontal_peak_n_per_m: 5, lift_peak_n_per_m: 4 });
    expect([both.result.is_stable, both.warnings[0]]).toEqual([null, expect.stringMatching(/less than 1 %/)]);
    const right = envelope('stability_weight', { ...base, horizontal_peak_n_per_m: 1500, lift_peak_n_per_m: 1000 });
    expect([right.result.is_stable, right.warnings]).toEqual([true, []]);
  });

  test('sling_tension: 137000 N entered as kN', () => {
    const slip = envelope('sling_tension', { load_kn: 137000, angle_from_vertical_deg: 32 });
    expect(slip.warnings[0]).toMatch(/load_kn.*read in kN.*ordinary range of 1 to 10000 kN.*in N must be divided by 1000/);
    expect(envelope('sling_tension', { load_kn: 137, angle_from_vertical_deg: 32 }).warnings).toEqual([]);
  });

  test.each([
    [0.5, 12, 36900, 18450, /water_velocity_m_s.*ordinary range of 0\.01 to 10 m\/s.*cm\/s/, /no faster than the wave/],
    [0.01, 1, 5.125, 2.5625, /coated_diameter_m.*ordinary range of 0\.02 to 3 m .*inches/, /largest line pipe|1\.42 m/],
  ])('Morison unit check for D = %s m and U = %s m/s keeps the loads without claiming a physical limit', (d, u, drag, lift, range, limit) => {
    const { result, warnings } = envelope('morison_pipe_loads', {
      coated_diameter_m: d, water_velocity_m_s: u, water_acceleration_m_s2: 0, water_density_kg_m3: 1025, cd: 1, cm: 2, cl: 0.5,
    });
    expect(result).toMatchObject({ drag_n_per_m: drag, lift_n_per_m: lift });
    expect(warnings[0]).toMatch(range);
    expect(warnings[0]).not.toMatch(limit);
  });

  test('wave_number: 9300 ms entered as s', () => {
    const slip = envelope('wave_number', { period_s: 9300, water_depth_m: 23.7 });
    expect(slip.warnings[0]).toMatch(/period_s.*ordinary range of 1 to 30 s.*ms must be divided by 1000/);
    const right = envelope('wave_number', { period_s: 9.3, water_depth_m: 23.7 });
    expect(right.result.wavelength_m).toBeCloseTo(115.822, 3);
    expect(right.warnings.join(' ')).not.toMatch(/Check the unit/);
  });

  test('cost_escalation_factor: no warning is possible, so the unit is described and the amount read is stated', () => {
    const reply = envelope('cost_escalation_factor', { amount_usd: 43672500, base_year: 2014, target_year: 2017 });
    expect(reply.assumptions[0]).toMatch(/read as 43,672,500 whole US dollars.*cannot detect.*cents/);
    expect(toolNamed('cost_escalation_factor').inputSchema.properties.amount_usd.description).toMatch(/whole US dollars.*not cents, thousands or millions/);
  });
});

// The same weakness in the other tools: [tool, change to the example, field named, withheld verdict or null].
// A tool added later puts its rows in tests/js/mcp-tools/<tool>.js as `unitSlips`, without the tool name.
const PIPE = { outside_diameter_m: 0.32385, wall_thickness_m: 0.0127, smys_mpa: 448.16, smts_mpa: 530.9 };
const SLIPS = [
  ['pipe_bending_external_pressure', { bending_strain_percent: 0.0015, external_pressure_mpa: 5 }, 'bending_strain_percent', 'pass_fail', 'strain as a fraction'],
  ['pipe_bending_external_pressure', { ovality_percent: 0.005, bending_strain_percent: 0.1 }, 'ovality_percent', 'pass_fail', 'ovality as a fraction'],
  ['berthing_energy', { fender_rated_energy_kj: 400000 }, 'fender_rated_energy_kj', 'adequate', 'energy in J'],
  ['berthing_energy', { displacement_t: 45 }, 'displacement_t', 'adequate', 'thousands of tonnes'],
  ['towline_load', { continuous_bollard_pull_t: 60, selected_mbl_t: 1400 }, 'selected_mbl_t', 'towline_strong_enough', 'breaking load in kN, above the range'],
  ['towline_load', { continuous_bollard_pull_t: 60, selected_mbl_t: 981 }, 'selected_mbl_t', 'towline_strong_enough', 'breaking load in kN, by its ratio to the pull'],
  ['slay_strain', { overbend_radius_m: 75000 }, 'overbend_radius_m', 'pass_fail', 'radius in mm'],
  ['weather_window', { hs_limit_m: 6.6 }, 'hs_limit_m', 'pass_fail', 'limit in feet'],
  ['weather_window', { required_duration_hours: 0.1 }, 'required_duration_hours', 'operation_fits_a_window', 'a few minutes in days'],
  ['pipe_combined_loading', { internal_pressure_mpa: 60, external_pressure_mpa: 50 }, 'external_pressure_mpa', 'pass_fail', 'external pressure in bar'],
  ['pipe_collapse', { ...PIPE, smts_mpa: undefined, manufacturing: 'seamless', water_depth_m: 0.9 }, 'water_depth_m', 'pass_fail', 'depth in km'],
  ['propagating_buckle', { water_depth_m: 0.9 }, 'water_depth_m', 'depth_exceeds_transition', 'depth in km'],
  ['pipe_pressure_containment_dnv', { fabrication_tolerance_pct: 0.125, design_pressure_mpa: 10 }, 'fabrication_tolerance_pct', 'design_pressure_within_maop', 'tolerance as a fraction'],
  ['sn_fatigue_life', { stress_histogram: [{ stress_range_mpa: 0.08, cycles: 1e6 }] }, 'stress_range_mpa', 'pass_fail', 'stress in GPa'],
  ['pipe_burst', { net_internal_pressure_mpa: 0.02, burst_design_factor: 0.9, pressure_type: 'design_pressure' }, 'net_internal_pressure_mpa', 'pass_fail', 'pressure in GPa'],
  ['casing_kick_tolerance', { minimum_volume_bbl: 0.4 }, 'minimum_volume_bbl', 'pass_fail', 'volume in hundreds of barrels'],
  ['casing_kick_tolerance', { kick_intensity_ppg: 0.03 }, 'kick_intensity_ppg', 'volume_pass_fail', 'intensity in specific gravity'],
  ['casing_kick_tolerance', { kick_margin_ppg: 0.06 }, 'kick_margin_ppg', 'shoe_margin_pass_fail', 'margin in specific gravity'],
  ['jtube_pull_in', { back_tension_kn: 0.02 }, 'back_tension_kn', 'bending_pass_fail', 'tension in MN'],
  ['jtube_pull_in', { friction_coefficient: 0.0025 }, 'friction_coefficient', 'bending_pass_fail', 'coefficient divided by 100 once too often'],
  ['wind_lcoe', { fixed_charge_rate_percent: 0.0676 }, 'fixed_charge_rate_percent', null, 'rate as a fraction'],
  ['wind_lcoe', { net_energy_mwh_per_mw_yr: 49 }, 'net_energy_mwh_per_mw_yr', null, 'capacity factor in percent'],
  ['morison_pipe_loads', { water_density_kg_m3: 1.025 }, 'water_density_kg_m3', null, 'density in t/m3'],
  ['submerged_pipe_weight', { water_density_kg_m3: 1.025 }, 'water_density_kg_m3', null, 'density in t/m3'],
  ['seabed_pressure', { density_kg_m3: 1.025 }, 'density_kg_m3', null, 'specific gravity'],
  ['seabed_pressure', { surface_pressure_pa: 101.325 }, 'surface_pressure_pa', null, 'pressure in kPa'],
  ['snapback_energy', { elongation_at_break_percent: 0.2 }, 'elongation_at_break_percent', null, 'elongation as a fraction'],
  ['thermal_growth', { expansion_coefficient_per_c: 6.5e-6 }, 'expansion_coefficient_per_c', null, 'coefficient per °F'],
  ['pipe_wall_thickness', { outside_diameter_mm: 24, design_pressure_mpa: 2, corrosion_allowance_mm: 0 }, 'outside_diameter_mm', null, 'diameter in inches'],
  ['mooring_catenary', { horizontal_tension_kn: 50000, length_m: 4000 }, 'horizontal_tension_kn', null, 'tension in N'],
  ['mooring_catenary', { horizontal_tension_kn: 5, length_m: 4000, submerged_weight_kg_per_m: 0.1 }, 'submerged_weight_kg_per_m', null, 'weight in t/m'],
  ['scatter_workability', { limits: 15 }, 'limits', null, 'limit in feet or cm'],
  ['cathodic_protection_anode_design', { mean_current_density_ma_m2: 8 }, 'mean_current_density_ma_m2', null, 'density in mA/ft2'],
  ['corrosion_capacity', { smts_psi: 1000 }, 'smts_psi', null, 'strength below any pipe grade'],
  ['ovality_collapse', { smys_mpa: 65 }, 'smys_mpa', null, 'strength in ksi'],
  ['tank_sloshing_period', { liquid_height_m: 48 }, 'liquid_height_m', null, 'height in feet'],
  ['current_drag', { current_speed_m_s: 5 }, 'current_speed_m_s', null, 'speed in cm/s'],
  ['bollard_pull_required', { wind_speed_m_s: 90 }, 'wind_speed_m_s', null, 'speed in km/h'],
  ['mudmat_bearing_capacity', { vertical_load_kn: 0.8, horizontal_load_kn: 0, moment_knm: 0 }, 'vertical_load_kn', null, 'load in MN'],
  ...toolRows('unitSlips'),
];

describe('the other tools', () => {
  test.each(SLIPS)('%s %j warns about %s', (name, change, field, verdict) => {
    const tool = toolNamed(name);
    const args = JSON.parse(JSON.stringify({ ...tool.example, ...change })); // drops undefined
    const reply = envelope(name, args);
    const warning = reply.steps ? reply.steps.flatMap(step => step.warnings)[0] : reply.warnings[0];
    expect(warning).toMatch(/^Check the unit/);
    expect(warning).toContain(field);
    expect(warning).toMatch(/ordinary range/);
    if (verdict) {
      const { pass } = tool.verdicts.find(v => v.field === verdict);
      // Workflow steps already include unit checks. Confirm every numeric demand would pass.
      if (reply.steps) {
        for (const row of reply.result.checks) expect(row.utilisation).toBeLessThan(1);
      } else expect(tool.compute(args).result[verdict]).toBe(pass);
      expect(reply.result[verdict]).toBe(typeof pass === 'string' ? 'CHECK_UNITS' : null);
      expect(reply.warnings).toContain(WITHHELD_WARNING);
    }
  });

  test('every tool with a verdict has a slip that withholds it', () => {
    const withheld = new Set(SLIPS.filter(([, , , verdict]) => verdict).map(([name]) => name).concat('stability_weight'));
    expect([...withheld].sort()).toEqual(TOOLS.filter(t => t.verdicts).map(t => t.name).sort());
  });
});

// Cases of the second independent check, wrong and right, and values next to them.
const CHECKED = { pass: /^(PASS|true)$/, fail: /^(FAIL|false)$/, withheld: /^(CHECK_UNITS|null)$/ };
const PLATE = { detail_class: 'D', environment: 'air', thickness_mm: 25, histogram_period_years: 1, design_life_years: 18, allowable_damage: 0.5 };
const histogram = pairs => ({ ...PLATE, stress_histogram: pairs.map(([stress_range_mpa, cycles]) => ({ stress_range_mpa, cycles })) });
const BED = { ...SOIL, submerged_weight_n_per_m: 558.34 };
const STEEL = { outside_diameter_m: 0.456, wall_thickness_m: 0.019, smys_mpa: 415 };
const COMBINED = { ...STEEL, smts_mpa: 527, internal_pressure_mpa: 21, external_pressure_mpa: 3, load_condition: 'operational' };
const SEA = { hs_series_m: [0.6, 1.2, 1.7, 2.2, 1.3, 2.1, 1.7, 0.8], time_step_hours: 2, hs_limit_m: 1.7, required_duration_hours: 4 };
const COLLAPSE = { ...STEEL, youngs_modulus_mpa: 207000, poisson_ratio: 0.3, manufacturing: 'seamless' };
const unitWarning = reply => reply.warnings.filter(w => /^Check the unit/.test(w));

test.each([
  ['gap', 0.05, 60, /read as 0\.05 MPa.*next stress range, read as 0\.6 MPa/],
  ['order', 0.12, 150, /read as 0\.12 MPa.*out of order/],
])('sn_fatigue_life: one GPa bin among small MPa bins changes the %s', (_, stress, last, reason) => {
  const run = s => envelope('sn_fatigue_life', histogram([[0.6, 1e7], [1.5, 1e6], [s, 1e6], [last, 500]]));
  const slip = run(stress);
  const corrected = run(stress * 1000);
  expect(slip.result.pass_fail).toBe('CHECK_UNITS');
  expect(slip.warnings[0]).toMatch(reason);
  expect(corrected.result.pass_fail).toBe('FAIL');
  if (stress === 0.05) {
    // Reading 0.6 as GPa would also sort this permutation, but the gap is still at 0.05.
    const reordered = histogram([[0.6, 1e7], [60, 500], [1.5, 1e6], [0.05, 1e6]]);
    expect(envelope('sn_fatigue_life', reordered).warnings[0]).toMatch(reason);
    expect(slip.result.miner_damage_over_design_life).toBeCloseTo(0.0013326264, 10);
    expect(corrected.result.miner_damage_over_design_life).toBeCloseTo(1.394882534, 8);
  }
});

test('sn_fatigue_life: a safe whole-list ksi reading cannot clear a single GPa bin', () => {
  const run = s => envelope('sn_fatigue_life', {
    ...histogram([[s, 30000], [5, 10000]]), environment: 'seawater_cp', thickness_mm: 32, design_life_years: 20,
  });
  const slip = run(0.08);
  expect(slip.result.pass_fail).toBe('CHECK_UNITS');
  expect(slip.warnings[0]).toMatch(/ksi.*PASS/);
  expect(slip.warnings[1]).toMatch(/read as 0\.08 MPa.*GPa/);
  const corrected = run(80);
  expect(corrected.result.miner_damage_over_design_life).toBeCloseTo(0.61340503, 8);
  expect(corrected.result.pass_fail).toBe('FAIL');
});

test.each([
  [0.5, 5, 'horizontal_peak_n_per_m', 8.125, 1631.5],
  [50, 0.5, 'lift_peak_n_per_m', 163.15, 812.5],
])('stability_weight: the endpoint H=%s, L=%s can conceal a kN/m load', (h, l, field, required, converted) => {
  const args = { ...SOIL, submerged_weight_n_per_m: 250, horizontal_peak_n_per_m: h, lift_peak_n_per_m: l };
  const slip = envelope('stability_weight', args);
  expect(slip.result.is_stable).toBeNull();
  expect(slip.result.required_weight_n_per_m).toBeCloseTo(required, 8);
  expect(slip.warnings[0]).toContain(field);
  const corrected = envelope('stability_weight', { ...args, [field]: 500 });
  expect(corrected.result.is_stable).toBe(false);
  expect(corrected.result.required_weight_n_per_m).toBeCloseTo(converted, 8);
});

test('stability_weight: a ratio endpoint is safe when both readings pass', () => {
  const args = { ...SOIL, submerged_weight_n_per_m: 1000, horizontal_peak_n_per_m: 50, lift_peak_n_per_m: 0.5 };
  expect(envelope('stability_weight', args).result.is_stable).toBe(true);
});

test('stability_weight: empty sealed NPS 1/2 Schedule 5 in sea water', () => {
  const d = 0.0213;
  const t = 0.00165;
  const weight = 9.81 * Math.PI * (7850 * t * (d - t) - 1025 * d ** 2 / 4);
  const run = w => envelope('stability_weight', {
    ...SOIL, submerged_weight_n_per_m: w, horizontal_peak_n_per_m: 0.5, lift_peak_n_per_m: 0.4,
  });
  expect(run(weight).result).toMatchObject({ is_stable: true, required_weight_n_per_m: expect.closeTo(2.145, 8) });
  expect(run(weight).warnings).toEqual([]);
  expect(run(3.9).warnings[0]).toMatch(/4\.26 N\/m for Schedule 5 and 12\.27 N\/m for Schedule 80/);
});

test('pipe_combined_loading: documented guidance keeps a small load that decides failure', () => {
  const run = t => envelope('pipe_combined_loading', {
    ...COMBINED, outside_diameter_m: 0.2731, wall_thickness_m: 0.0127, smys_mpa: 450, smts_mpa: 535,
    internal_pressure_mpa: 38.912, external_pressure_mpa: 0, effective_tension_kn: t,
  }).result;
  expect(run(9)).toMatchObject({ pass_fail: 'FAIL', utilisation: expect.closeTo(1.00000128083, 10) });
  expect(run(0)).toMatchObject({ pass_fail: 'PASS', utilisation: expect.closeTo(0.99999899336, 10) });
  const guide = fs.readFileSync(path.join(ROOT, 'docs/mcp/tools/pipe_combined_loading.md'), 'utf8');
  expect(guide).not.toMatch(/enter 0\b/i);
  expect(guide).toMatch(/keep.*tension.*kN/i);
});

test('sn_fatigue_life: the W3 warning states the reference thickness', () => {
  const run = s => envelope('sn_fatigue_life', { ...histogram([[s, 100]]), detail_class: 'W3', thickness_mm: 50 });
  expect(run(20).result.bins[0].allowable_cycles).toBeCloseTo(6936454, 0);
  expect(run(19).warnings[0]).toMatch(/W3.*25 mm.*10 million cycles/);
});

describe('second independent check: a slip that leaves the value in its range', () => {
  test.each([
    ['sn_fatigue_life', '0.1 GPa among MPa', histogram([[0.1, 1e5], [60, 500]]), histogram([[100, 1e5], [60, 500]]), 'read as 0.1 MPa'],
    ['sn_fatigue_life', 'one of four in GPa', histogram([[20, 1e4], [40, 1e4], [0.1, 1e5], [110, 100]]), histogram([[20, 1e4], [40, 1e4], [100, 1e5], [110, 100]]), 'read as 0.1 MPa'],
    ['sn_fatigue_life', 'in GPa and close to a small bin', histogram([[1, 1e7], [0.12, 1e6], [150, 10]]), histogram([[1, 1e7], [120, 1e6], [150, 10]]), 'out of order'],
    ['stability_weight', '2 kN/m as 2 N/m', { ...BED, horizontal_peak_n_per_m: 2 }, { ...BED, horizontal_peak_n_per_m: 2000 }, 'read as 2 N/m'],
    ['pipe_combined_loading', '10 MN as 10 kN', { ...COMBINED, effective_tension_kn: 10 }, { ...COMBINED, effective_tension_kn: 10000 }, 'read as 10 kN'],
    ['pipe_combined_loading', '-12 MN as -12 kN', { ...COMBINED, effective_tension_kn: -12 }, { ...COMBINED, effective_tension_kn: -12000 }, 'read as -12 kN'],
    ['weather_window', '80 % as 0.8', { ...SEA, required_workability_pct: 0.8 }, { ...SEA, required_workability_pct: 80 }, 'read as 0.8 percent'],
    ['weather_window', '100 % as 1', { ...SEA, required_workability_pct: 1 }, { ...SEA, required_workability_pct: 100 }, 'read as 1 percent'],
  ])('%s: %s is withheld, and the correct entry fails without a unit warning', (name, _, wrong, right, words) => {
    const tool = toolNamed(name);
    const { field, pass } = tool.verdicts[0];
    expect(tool.compute(wrong).result[field]).toBe(pass); // the false pass
    const slip = envelope(name, wrong);
    expect(String(slip.result[field])).toMatch(CHECKED.withheld);
    expect(unitWarning(slip)[0]).toContain(words);
    expect(slip.warnings).toContain(WITHHELD_WARNING);
    const correct = envelope(name, right);
    expect(String(correct.result[field])).toMatch(CHECKED.fail);
    expect(unitWarning(correct)).toEqual([]);
  });

  test('stability_weight: one load in kN/m is seen for every ordinary ratio of the loads', () => {
    for (const lift of [0.02, 0.1, 0.5, 1, 2, 9.9]) {
      const loads = { horizontal_peak_n_per_m: 1000, lift_peak_n_per_m: 1000 * lift };
      const args = { ...SOIL, submerged_weight_n_per_m: 20000, ...loads };
      expect([lift, unitWarnings(toolNamed('stability_weight'), args)]).toEqual([lift, []]);
      for (const field of Object.keys(loads)) {
        expect([lift, field, unitWarnings(toolNamed('stability_weight'), { ...args, [field]: args[field] / 1000 }).length > 0]).toEqual([lift, field, true]);
      }
    }
  });
});

describe('second independent check: a correct entry is not stopped', () => {
  test.each([
    ['stability_weight', 'exactly 1 %', { ...SOIL, horizontal_peak_n_per_m: 4, lift_peak_n_per_m: 4, submerged_weight_n_per_m: 1820 }],
    ['stability_weight', '1 % within the tolerance', { ...SOIL, horizontal_peak_n_per_m: 4, lift_peak_n_per_m: 4, submerged_weight_n_per_m: 1820.0000009100002 }],
    ['stability_weight', 'empty NPS 1/2 pipe in a weak current', { ...SOIL, horizontal_peak_n_per_m: 0.5, lift_peak_n_per_m: 0.4, submerged_weight_n_per_m: 8.5 }],
    ['pipe_collapse', '1 m', { ...COLLAPSE, water_depth_m: 1 }],
    ['pipe_collapse', '5 m', { ...COLLAPSE, water_depth_m: 5 }],
    ['pipe_collapse', 'NPS 1/2 pipe', { ...COLLAPSE, outside_diameter_m: 0.0213, wall_thickness_m: 0.00165, water_depth_m: 20 }],
    ['propagating_buckle', '3 m', { ...STEEL, water_depth_m: 3 }],
    ['pipe_bending_external_pressure', '1 m of water', { ...toolNamed('pipe_bending_external_pressure').example, bending_strain_percent: 0.1, external_pressure_mpa: 0.01 }],
    ['slay_strain', '3 m', { ...toolNamed('slay_strain').example, sagbend_water_depth_m: 3 }],
    ['weather_window', 'half an hour', { ...SEA, time_step_hours: 0.5, required_duration_hours: 0.5 }],
    ['weather_window', '10 minutes', { ...SEA, required_duration_hours: 1 / 6, required_workability_pct: 50 }],
    ['pipe_combined_loading', '1 % of yield tension', { ...COMBINED, effective_tension_kn: 100 }],
    ['pipe_combined_loading', 'small tension that passes in either unit', { ...COMBINED, effective_tension_kn: 1 }],
    ['pipe_combined_loading', 'NPS 1/2 pipe at 0.5 kN', { ...COMBINED, outside_diameter_m: 0.0213, wall_thickness_m: 0.00277, effective_tension_kn: 0.5 }],
    ['sn_fatigue_life', 'fine bins from 0.5 MPa', histogram([[0.5, 1e7], [1.5, 1e6], [2.5, 1e5], [40, 100]])],
    ['towline_load', '2 t launch', { ...toolNamed('towline_load').example, continuous_bollard_pull_t: 2, selected_mbl_t: 6 }],
  ])('%s: %s', (name, _, args) => {
    const reply = envelope(name, args);
    expect(unitWarning(reply)).toEqual([]);
    expect(reply.result[toolNamed(name).verdicts[0].field]).toBe(toolNamed(name).verdicts[0].pass);
  });

  test('every ASME B36.10M size in mm from NPS 1/2 to NPS 2, and none of the large sizes in inches', () => {
    const warned = od => unitWarnings(toolNamed('pipe_wall_thickness'), { outside_diameter_mm: od }).length;
    expect([21.3, 26.7, 33.4, 42.2, 48.3, 60.3, 73, 88.9, 114.3, 1422, 2032].map(warned)).toEqual(Array(11).fill(0));
    expect([0.84, 4.5, 12.75, 20, 24, 36, 48, 56].map(warned)).toEqual(Array(8).fill(1));
  });
});

describe('values that are ordinary in two units', () => {
  test.each([
    ['pipe_collapse', { ...COLLAPSE, water_depth_m: 2 }, /^water_depth_m is read as 2 m\. If 2 km was meant, enter 2000: the verdict is then not a pass/],
    ['propagating_buckle', { ...STEEL, water_depth_m: 1.5 }, /^water_depth_m is read as 1\.5 m\. If 1\.5 km/],
    ['weather_window', { ...SEA, time_step_hours: 0.5, required_duration_hours: 0.5 }, /^required_duration_hours is read as 0\.5 h\. If 0\.5 days was meant, enter 12:/],
    ['pipe_bending_external_pressure', { ...toolNamed('pipe_bending_external_pressure').example, bending_strain_percent: 0.02 }, /read as 0\.02 percent\. If 0\.02 as a fraction was meant, enter 2:/],
    ['stability_weight', { ...BED, lift_peak_n_per_m: 0, horizontal_peak_n_per_m: 5 }, /read as 5 N\/m\. If 5 kN\/m was meant, enter 5000:/],
  ])('%s gives the verdict and states both readings', (name, args, words) => {
    const reply = envelope(name, args);
    expect(String(reply.result[toolNamed(name).verdicts[0].field])).toMatch(/^(PASS|true|false)$/);
    expect(unitWarning(reply)).toEqual([]);
    expect(reply.assumptions[0]).toMatch(words);
  });

  test('a depth that could only be metres has no second reading', () => {
    expect(envelope('pipe_collapse', { ...COLLAPSE, water_depth_m: 5 }).assumptions[0]).toMatch(/^Compare these values.*water_depth_m read as 5 m/);
  });

  // Years, block and row numbers are not quantities: they have no declared unit and are not repeated.
  const NOT_QUANTITIES = /(^|_)year$|^block$|^first_row$/;
  const numbersIn = (value, path = '') => {
    if (typeof value === 'number') return [path];
    if (Array.isArray(value)) return value.flatMap(v => numbersIn(v, path));
    return value && typeof value === 'object' ? Object.entries(value).flatMap(([k, v]) => numbersIn(v, path ? `${path}.${k}` : k)) : [];
  };

  test('every number given to every tool is repeated in the line that asks for a comparison', () => {
    const given = [...TOOLS.map(t => [t.name, t.example]), ...golden.cases.filter(c => c.outcome).map(c => [c.tool, c.arguments])];
    for (const [name, args] of given) {
      const wanted = [...new Set(numbersIn(args))].filter(path => !NOT_QUANTITIES.test(path.split('.').at(-1)));
      const line = envelope(name, args).assumptions.filter(a => /^Compare /.test(a)).join(' ');
      expect([name, wanted.filter(path => !line.includes(`${path} read as `))]).toEqual([name, []]);
    }
  });

  test('every numeric input declares its unit, or [dimensionless], in the schema', () => {
    const missing = [];
    const walk = (schema, path, inherited) => {
      const description = schema.description || inherited;
      const types = [].concat(schema.type || []);
      const last = path.split('.').at(-1);
      if ((types.includes('number') || types.includes('integer')) && declaredUnit(description) === null && !NOT_QUANTITIES.test(last)) missing.push(path);
      for (const [key, sub] of Object.entries(schema.properties || {})) walk(sub, `${path}.${key}`);
      if (schema.items) walk(schema.items, path, description);
    };
    TOOLS.forEach(tool => walk(tool.inputSchema, tool.name));
    expect(missing).toEqual([]);
  });

  test('the documented comparison summarises lists longer than four values', () => {
    for (const file of ['docs/mcp/EXAMPLES.md', 'mcp-server/README.md']) {
      expect(fs.readFileSync(path.join(ROOT, file), 'utf8')).toMatch(/more than four values.*minimum, maximum and count/i);
    }
    expect(envelope('weather_window', SEA).assumptions.join(' ')).toContain('hs_series_m read as 0.6 to 2.2 m (8 values)');
  });
});

describe('ordinary inputs', () => {
  // The reference cases whose inputs are deliberately out of the ordinary.
  const UNUSUAL = [
    'pipe_burst: check FAIL with unit warning: 250 bar typed as 250 MPa',
    'mooring_catenary: lower weight limit of 1e-6 kN/m',
    'scatter_workability: all sea states operable',
    'sling_tension: two binary64 steps below horizontal',
    'wave_number: shallow: 600 s long wave in 50 m',
  ];

  test('no other reference case carries a unit warning', () => {
    const warned = golden.cases.filter(c => c.outcome && unitWarnings(toolNamed(c.tool), c.arguments).length).map(c => `${c.tool}: ${c.label}`);
    expect(warned).toEqual(UNUSUAL);
  });

  // Parity cases at the ends of the input limits, or with legs close to horizontal.
  const UNUSUAL_PARITY = [
    'mooring_catenary: lower weight limit of 1e-6 kN/m',
    'scatter_workability: all sea states operable',
    'sling_tension: two binary64 steps below horizontal',
    'sling_tension: made-up 72.5 degree legs',
    'snapback_energy: lower limits',
    'snapback_energy: upper limits',
    'tank_sloshing_period: smallest tank',
    'tank_sloshing_period: largest tank',
    'wave_number: shallow: 600 s long wave in 50 m',
    'wave_number: made-up tsunami period in deep ocean',
    'wave_number: made-up shortest period, deepest water',
    'wave_number: made-up longest period, shallowest water',
    'wind_lcoe: full output, high rate',
  ];

  test('no other parity case carries a unit warning', () => {
    const { tools } = loadToolDir(path.join(ROOT, 'tests', 'parity', 'mcp-parity'));
    const warned = Object.entries(tools).flatMap(([name, { cases }]) => cases
      .filter(c => unitWarnings(toolNamed(name), c.arguments).length).map(c => `${name}: ${c.label}`));
    expect(warned.sort()).toEqual([...UNUSUAL_PARITY].sort());
  });

  test('every range has a basis, lies in order and refers to a real input', () => {
    for (const tool of TOOLS) {
      for (const check of (tool.unitChecks || []).filter(c => c.low !== undefined)) {
        expect([tool.name, check.field, check.low < check.high, Boolean(check.basis), Boolean(check.hint)])
          .toEqual([tool.name, check.field, true, true, true]);
        if (!check.value) expect(tool.inputSchema.properties).toHaveProperty(check.field);
      }
    }
  });

  test('zero is zero in every unit, and an end of the range is ordinary', () => {
    const warned = value => unitWarnings(toolNamed('sling_tension'), { load_kn: value }).length;
    expect([1, 10000, 10000 * (1 + 1e-10)].map(warned)).toEqual([0, 0, 0]);
    expect([0.99, 10001].map(warned)).toEqual([1, 1]);
    expect(unitWarnings(toolNamed('seabed_pressure'), { density_kg_m3: 1025, surface_pressure_pa: 0 })).toEqual([]);
  });

  test('the ranges are listed in validity_range', () => {
    expect(envelope('sling_tension', { load_kn: 100, angle_from_vertical_deg: 30 }).validity_range.at(-1)).toContain('load_kn 1 to 10000 kN');
  });
});

test('mooring_catenary and scatter_workability name the unit of each input in words, under its documented name', () => {
  const mooring = toolNamed('mooring_catenary').inputSchema.properties;
  expect(Object.keys(mooring)).toEqual(['horizontal_tension_kn', 'height_m', 'length_m', 'submerged_weight_kg_per_m']);
  for (const [field, unit] of Object.entries({
    horizontal_tension_kn: 'kilonewtons [kN]', height_m: 'metres [m]', length_m: 'metres [m]', submerged_weight_kg_per_m: 'kilograms per metre [kg/m]',
  })) {
    expect(mooring[field].description).toContain(unit);
  }
  const scatter = toolNamed('scatter_workability').inputSchema.properties;
  expect(Object.keys(scatter)).toEqual(['Hs', 'Tp', 'counts', 'limits']);
  for (const [field, unit] of Object.entries({ Hs: 'metres [m]', Tp: 'seconds [s]', counts: '[dimensionless]', limits: 'metres [m]' })) {
    expect(scatter[field].description).toContain(unit);
  }
});

// Issue #413: slips found in the first-use test #408. Each is asked about, with the result for both readings.
describe('first-use test: ksi, tonnes and an angle from horizontal', () => {
  const WELD = { detail_class: 'D', environment: 'seawater_cp', thickness_mm: 32, histogram_period_years: 1, design_life_years: 20, allowable_damage: 0.5 };
  const weld = stresses => ({ ...WELD, stress_histogram: stresses.map((s, i) => ({ stress_range_mpa: s, cycles: [29400, 147000, 588000][i] })) });

  test('sn_fatigue_life: 80, 50 and 25 MPa typed as 11.6, 7.25 and 3.63 ksi is no PASS, and the numbers stay', () => {
    const args = weld([11.6, 7.25, 3.63]);
    const slip = envelope('sn_fatigue_life', args);
    const asTyped = toolNamed('sn_fatigue_life').compute(args).result;
    const meant = envelope('sn_fatigue_life', weld([80, 50, 25]));
    expect(slip.result).toEqual({ ...asTyped, pass_fail: 'CHECK_UNITS' });
    expect(slip.warnings[0]).toMatch(/largest stress_range_mpa.*read as 11\.6 MPa.*ordinary range of 20 to 800 MPa.*Is the list in ksi\?.*by 6\.895: the damage is 0\.9[23]\d*, FAIL, instead of 0\.000060\d*, PASS, for an allowable 0\.5/);
    expect(meant.result.pass_fail).toBe('FAIL');
    expect(meant.warnings).toEqual([]);
  });

  test('sn_fatigue_life: small stresses that pass in either unit keep their PASS with the question', () => {
    const reply = envelope('sn_fatigue_life', weld([5]));
    expect(reply.result.pass_fail).toBe('PASS');
    expect(reply.warnings).toEqual([expect.stringMatching(/Is the list in ksi\?.*Small stress ranges can be real/)]);
    expect(envelope('sn_fatigue_life', weld([20, 10, 5])).warnings).toEqual([]);
  });

  test('mooring_catenary: 800 kN typed as 81.6 tonnes', () => {
    const line = { height_m: 200, length_m: 1200, submerged_weight_kg_per_m: 150 };
    const slip = envelope('mooring_catenary', { horizontal_tension_kn: 81.6, ...line });
    expect(slip.result.fairlead_tension_kn).toBeCloseTo(375.9, 6);
    expect(slip.warnings).toEqual([expect.stringMatching(/horizontal_tension_kn.*read as 81\.6 kN, is 1\.2\d* % of the breaking load.*ordinary range of 2 % or more.*tonnes-force\? Then enter 800\.5: the fairlead tension is 1095 kN at 43\.01 degrees instead of 375\.9 kN at 77\.46 degrees.*slack line/)]);
    const right = envelope('mooring_catenary', { horizontal_tension_kn: 800, ...line });
    expect(right.warnings).toEqual([]);
    expect(right.assumptions[0]).toMatch(/^If height and length were meant in ft, the fairlead tension would be 889\.7 kN.*lb\/ft, it would be 1238 kN/);
    expect(envelope('mooring_catenary', { horizontal_tension_kn: 2500, height_m: 9500, length_m: 30000, submerged_weight_kg_per_m: 8 }).warnings)
      .toEqual([expect.stringMatching(/height_m.*above.*in feet/), expect.stringMatching(/length_m.*above.*in feet/)]);
  });

  test.each([50, 100, 300])('mooring_catenary: chain of %i kg/m at 2 to 20 %% of its strength is not questioned, and in tonnes it is', weight => {
    const d = Math.sqrt(weight / 0.0173);
    const breaking = 0.0211 * d ** 2 * (44 - 0.08 * d);
    const warned = tension => unitWarnings(toolNamed('mooring_catenary'),
      { horizontal_tension_kn: tension, height_m: 100, length_m: 3000, submerged_weight_kg_per_m: weight }).length;
    expect([0.0201, 0.05, 0.1, 0.2].map(part => warned(part * breaking))).toEqual([0, 0, 0, 0]);
    expect([0.05, 0.1, 0.19].map(part => warned(part * breaking / 9.81))).toEqual([1, 1, 1]);
  });

  test('sling_tension: 60 degrees from horizontal typed as from vertical, and the angle used in every reply', () => {
    const slip = envelope('sling_tension', { load_kn: 100, angle_from_vertical_deg: 60 });
    expect(slip.result.tension_per_leg_kn).toBeCloseTo(100, 10);
    expect(slip.warnings).toEqual([expect.stringMatching(/^Check the reference line of angle_from_vertical_deg.*ordinary range of 0 to 45.*Then enter 30: the tension is 57\.74 kN per leg instead of 100 kN per leg/)]);
    const right = envelope('sling_tension', { load_kn: 100, angle_from_vertical_deg: 30 });
    expect(right.warnings).toEqual([]);
    expect(right.result.tension_per_leg_kn).toBeCloseTo(57.735, 3);
    expect(right.assumptions).toContain('The angle used is 30 degrees from vertical, which is 60 degrees from horizontal.');
    expect(envelope('sling_tension', { load_kn: 100, angle_from_vertical_deg: 45 }).warnings).toEqual([]);
  });

  const LINE = { outside_diameter_m: 0.32385, wall_thickness_m: 0.0127, smys_mpa: 448, smts_mpa: 531 };
  test.each([
    ['pipe_pressure_containment_dnv', 'design_pressure_mpa', { ...LINE, safety_class: 'normal' }, 4.5],
    ['pipe_burst', 'net_internal_pressure_mpa', { ...LINE, burst_design_factor: 0.9, pressure_type: 'design_pressure' }, 4.5],
    ['pipe_combined_loading', 'internal_pressure_mpa', { ...LINE, external_pressure_mpa: 0, effective_tension_kn: 500, load_condition: 'operational' }, 5],
  ])('%s: %s of 20 MPa typed as 2.9 ksi', (name, field, rest, tooHigh) => {
    const [verdict] = toolNamed(name).verdicts;
    const slip = envelope(name, { ...rest, [field]: 2.9 });
    expect(slip.warnings).toEqual([expect.stringMatching(new RegExp(`Check the unit of ${field}.*read as 2\\.9 MPa.*ordinary range of 20 to 100 %.*ksi\\? Then enter ${field} 20:.*\\(a pass\\)`))]);
    expect(slip.result[verdict.field]).toBe(verdict.pass); // a pass in both units is not withheld
    const hidden = envelope(name, { ...rest, [field]: tooHigh }); // in ksi this pressure fails
    expect(String(hidden.result[verdict.field])).toMatch(/^(CHECK_UNITS|null)$/);
    expect(hidden.warnings).toContain(WITHHELD_WARNING);
    expect(envelope(name, { ...rest, [field]: 20 }).warnings).toEqual([]);
    expect(envelope(name, { ...rest, [field]: 8 }).warnings).toEqual([]);
  });

  test('pipe_wall_thickness: 20 MPa typed as 2.9 ksi', () => {
    const { example } = toolNamed('pipe_wall_thickness');
    const slip = envelope('pipe_wall_thickness', { ...example, design_pressure_mpa: 2.9 });
    expect(slip.warnings[0]).toMatch(/design_pressure_mpa.*between the ordinary ranges.*ksi\? Then enter 20: the governing wall is 32\.8 mm instead of 7\.933 mm/);
    for (const pressure of [1, 2, 4]) {
      const reply = envelope('pipe_wall_thickness', { ...example, design_pressure_mpa: pressure });
      expect([pressure, unitWarning(reply)]).toEqual([pressure, []]);
      expect([pressure, /ksi was meant/.test(reply.assumptions[0])]).toEqual([pressure, pressure <= 2]);
    }
  });
});

describe('first-use test: wording', () => {
  const refusal = (name, args) => {
    const reply = server().call(name, args);
    expect(reply.isError).toBe(true);
    return reply.content[0].text;
  };

  test('a diameter of 12.75 or 24 in inches is refused with the unit named and the value received', () => {
    const { example } = toolNamed('pipe_wall_thickness');
    const text = refusal('pipe_wall_thickness', { ...example, outside_diameter_mm: 12.75 });
    expect(text).toMatch(/D\/6.*Check the unit of outside_diameter_mm: it is read in mm and is ordinarily 21 to 2100 mm\. A diameter in inches must be multiplied by 25\.4\.$/);
    expect(text).toContain('Received: design_pressure_mpa 10 MPa; outside_diameter_mm 12.75 mm; corrosion_allowance_mm 3 mm.');
    expect(refusal('pipe_wall_thickness', { ...example, outside_diameter_mm: 24 })).toMatch(/also a pipe size in inches/);
    expect(refusal('pipe_collapse', { ...COLLAPSE, outside_diameter_m: 12.75 })).toMatch(/must be at most 5 m, received 12\.75 m\. Enter a value from 0\.01 to 5 m\. Check the unit of outside_diameter_m.*inches must be multiplied by 0\.0254 and in mm divided by 1000/);
    expect(refusal('corrosion_capacity', { ...toolNamed('corrosion_capacity').example, outside_diameter_in: 323.85 })).toMatch(/in mm must be divided by 25\.4/);
    expect(refusal('pipe_collapse', { ...COLLAPSE, poisson_ratio: 0.6 })).not.toMatch(/Check the unit/);
  });

  test('pipe_collapse says that a factor is applied exactly when one is', () => {
    const plain = envelope('pipe_collapse', toolNamed('pipe_collapse').example);
    expect(plain.assumptions.concat(plain.validity_range).join(' ')).toMatch(/No design factor is applied.*does not assess combined loads or establish allowable pressure/);
    const checked = envelope('pipe_collapse', { ...COLLAPSE, water_depth_m: 100 });
    const text = checked.assumptions.concat(checked.validity_range).join(' ');
    expect(text).toContain('allowable_pressure_mpa is that pressure times the collapse factor 0.7.');
    expect(text).not.toMatch(/no design factor is applied|applies no design factor|establish allowable pressure/i);
  });

  test('mooring_catenary answers its earlier input names as the documented ones', () => {
    const tool = toolNamed('mooring_catenary');
    const old = { H: 500, height: 100, length: 500, weight: 100 };
    expect(envelope(tool.name, old)).toEqual(envelope(tool.name, tool.example));
    expect(envelope(tool.name, old).inputs).toEqual(tool.example);
    expect(envelope(tool.name, { ...tool.example, horizontal_tension_kn: undefined, H: 500 }).inputs).toEqual(tool.example);
    expect(refusal(tool.name, { ...tool.example, H: 500 })).toBe('Input refused. horizontal_tension_kn: give it once, not also under its earlier name H');
    expect(refusal(tool.name, { ...old, weight: '100' })).toMatch(/submerged_weight_kg_per_m: must be a number/);
  });
});
