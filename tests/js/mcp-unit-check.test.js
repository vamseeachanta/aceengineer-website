/**
 * Inputs that look as if they were entered in another unit: mcp-server/unit-check.js.
 */
const { server, TOOLS, golden, toolNamed } = require('./mcp-tools/_helpers');
const { WITHHELD_WARNING, unitWarnings } = require('../../mcp-server/unit-check');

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
    expect(slip.warnings[0]).toMatch(/submerged_weight_n_per_m.*ordinary range of 5 to 50000 N\/m/);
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
  ['mooring_catenary', { H: 50000, weight: 100, length: 4000 }, 'H', null, 'tension in N'],
  ['mooring_catenary', { H: 5, length: 4000, weight: 0.1 }, 'weight', null, 'weight in t/m'],
  ['scatter_workability', { limits: 15 }, 'limits', null, 'limit in feet or cm'],
  ['cathodic_protection_anode_design', { mean_current_density_ma_m2: 8 }, 'mean_current_density_ma_m2', null, 'density in mA/ft2'],
  ['corrosion_capacity', { smts_psi: 1000 }, 'smts_psi', null, 'strength below any pipe grade'],
  ['ovality_collapse', { smys_mpa: 65 }, 'smys_mpa', null, 'strength in ksi'],
  ['tank_sloshing_period', { liquid_height_m: 48 }, 'liquid_height_m', null, 'height in feet'],
  ['current_drag', { current_speed_m_s: 5 }, 'current_speed_m_s', null, 'speed in cm/s'],
  ['bollard_pull_required', { wind_speed_m_s: 90 }, 'wind_speed_m_s', null, 'speed in km/h'],
  ['mudmat_bearing_capacity', { vertical_load_kn: 0.8, horizontal_load_kn: 0, moment_knm: 0 }, 'vertical_load_kn', null, 'load in MN'],
];

describe('the other tools', () => {
  test.each(SLIPS)('%s %j warns about %s', (name, change, field, verdict) => {
    const tool = toolNamed(name);
    const args = JSON.parse(JSON.stringify({ ...tool.example, ...change })); // drops undefined
    const reply = envelope(name, args);
    expect(reply.warnings[0]).toMatch(/^Check the unit/);
    expect(reply.warnings[0]).toContain(field);
    expect(reply.warnings[0]).toMatch(/ordinary range/);
    if (verdict) {
      const { pass } = tool.verdicts.find(v => v.field === verdict);
      expect(tool.compute(args).result[verdict]).toBe(pass); // it would have passed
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

  test('every tool with unit checks repeats its values with their units', () => {
    for (const tool of TOOLS.filter(t => t.unitChecks)) {
      expect([tool.name, envelope(tool.name, tool.example).assumptions.some(a => /^Compare these values with the source: .* read as /.test(a))]).toEqual([tool.name, true]);
    }
  });
});

describe('ordinary inputs', () => {
  // The reference cases whose inputs are deliberately out of the ordinary.
  const UNUSUAL = [
    'pipe_burst: check FAIL with unit warning: 250 bar typed as 250 MPa',
    'mooring_catenary: lower weight limit of 1e-6 kN/m',
    'scatter_workability: all sea states operable',
    'wave_number: shallow: 600 s long wave in 50 m',
  ];

  test('no other reference case carries a unit warning', () => {
    const warned = golden.cases.filter(c => c.outcome && unitWarnings(toolNamed(c.tool), c.arguments).length).map(c => `${c.tool}: ${c.label}`);
    expect(warned).toEqual(UNUSUAL);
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

test('mooring_catenary and scatter_workability name the unit of each input in words, with unchanged field names', () => {
  const mooring = toolNamed('mooring_catenary').inputSchema.properties;
  expect(Object.keys(mooring)).toEqual(['H', 'height', 'length', 'weight']);
  for (const [field, unit] of Object.entries({ H: 'kilonewtons [kN]', height: 'metres [m]', length: 'metres [m]', weight: 'kilograms per metre [kg/m]' })) {
    expect(mooring[field].description).toContain(unit);
  }
  const scatter = toolNamed('scatter_workability').inputSchema.properties;
  expect(Object.keys(scatter)).toEqual(['Hs', 'Tp', 'counts', 'limits']);
  for (const [field, unit] of Object.entries({ Hs: 'metres [m]', Tp: 'seconds [s]', counts: '[dimensionless]', limits: 'metres [m]' })) {
    expect(scatter[field].description).toContain(unit);
  }
});
