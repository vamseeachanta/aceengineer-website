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
    expect(slip.warnings[0]).toMatch(/horizontal_peak_n_per_m.*read in N\/m.*ordinary range of 1 to 50000 N\/m.*kN\/m must be multiplied by 1000/);
    expect(slip.warnings[1]).toBe(WITHHELD_WARNING);
    const right = envelope('stability_weight', { ...SOIL, submerged_weight_n_per_m: 558.34, horizontal_peak_n_per_m: 137 });
    expect([right.result.is_stable, right.warnings.some(w => /Check the unit/.test(w))]).toEqual([false, false]);
  });

  test('stability_weight: 0.682 kN/m entered as N/m keeps its FAIL and warns', () => {
    const slip = envelope('stability_weight', { ...SOIL, submerged_weight_n_per_m: 0.682, horizontal_peak_n_per_m: 137 });
    expect(slip.result.is_stable).toBe(false);
    expect(slip.warnings[0]).toMatch(/submerged_weight_n_per_m.*ordinary range of 10 to 50000 N\/m/);
    expect(slip.warnings).not.toContain(WITHHELD_WARNING);
  });

  test('stability_weight: heavier loads in kN/m that fall inside the range are caught by their ratio', () => {
    const base = { submerged_weight_n_per_m: 8000, mu_soil: 0.6, gamma_sc: 1.3 };
    const one = envelope('stability_weight', { ...base, horizontal_peak_n_per_m: 5, lift_peak_n_per_m: 4000 });
    expect([one.result.is_stable, one.warnings[0]]).toEqual([null, expect.stringMatching(/more than 100 times/)]);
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
  ['weather_window', { required_duration_hours: 0.5 }, 'required_duration_hours', 'operation_fits_a_window', 'duration in days'],
  ['pipe_combined_loading', { internal_pressure_mpa: 60, external_pressure_mpa: 50 }, 'external_pressure_mpa', 'pass_fail', 'external pressure in bar'],
  ['pipe_collapse', { ...PIPE, smts_mpa: undefined, manufacturing: 'seamless', water_depth_m: 2 }, 'water_depth_m', 'pass_fail', 'depth in km'],
  ['propagating_buckle', { water_depth_m: 1.5 }, 'water_depth_m', 'depth_exceeds_transition', 'depth in km'],
  ['pipe_pressure_containment_dnv', { fabrication_tolerance_pct: 0.125, design_pressure_mpa: 10 }, 'fabrication_tolerance_pct', 'design_pressure_within_maop', 'tolerance as a fraction'],
  ['sn_fatigue_life', { stress_histogram: [{ stress_range_mpa: 0.08, cycles: 1e6 }] }, 'stress_range_mpa', 'pass_fail', 'stress in GPa'],
  ['pipe_burst', { net_internal_pressure_mpa: 0.02, burst_design_factor: 0.9, pressure_type: 'design_pressure' }, 'net_internal_pressure_mpa', 'pass_fail', 'pressure in GPa'],
  ['wind_lcoe', { fixed_charge_rate_percent: 0.0676 }, 'fixed_charge_rate_percent', null, 'rate as a fraction'],
  ['wind_lcoe', { net_energy_mwh_per_mw_yr: 49 }, 'net_energy_mwh_per_mw_yr', null, 'capacity factor in percent'],
  ['morison_pipe_loads', { water_density_kg_m3: 1.025 }, 'water_density_kg_m3', null, 'density in t/m3'],
  ['submerged_pipe_weight', { water_density_kg_m3: 1.025 }, 'water_density_kg_m3', null, 'density in t/m3'],
  ['seabed_pressure', { density_kg_m3: 1.025 }, 'density_kg_m3', null, 'specific gravity'],
  ['seabed_pressure', { surface_pressure_pa: 101.325 }, 'surface_pressure_pa', null, 'pressure in kPa'],
  ['snapback_energy', { elongation_at_break_percent: 0.2 }, 'elongation_at_break_percent', null, 'elongation as a fraction'],
  ['thermal_growth', { expansion_coefficient_per_c: 6.5e-6 }, 'expansion_coefficient_per_c', null, 'coefficient per °F'],
  ['pipe_wall_thickness', { outside_diameter_mm: 24, corrosion_allowance_mm: 0 }, 'outside_diameter_mm', null, 'diameter in inches'],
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
      for (const check of (tool.unitChecks || []).filter(c => !c.relation)) {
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
