'use strict';

// One entry for every tool. The report builder and its test read this table.
//
// checked(i)  what was checked, in a few words, from the inputs.
// checks      the same outstanding checks for the summary and Appendix A.
// supplement  optional comparison data, sources and related checks.
// governs     optional (i, r) => sentence naming the governing case or check.
// limit       rows of result against limit, or { none: reason }.
//   name, value(i, r), limitName, limit(i, r), unit; minimum: true when the
//   value must reach the limit. A row with a missing value or limit is left out,
//   and `absent` gives the reason when every row is left out.
// sweep       how the result changes with the governing input, or { none: reason }.
//   input       the varied input; x name and unit come from report-labels.
//   span        [low, high] multiples of the checked value, or range [low, high].
//   y           saved result path, or (i) => path, for both plots and Appendix C.
//   line        optional { key } or { name, unit, value(i, r) } drawn as a limit line.
//   scale, unit optional display conversion of the varied input (m → mm); xName replaces its label.
//   vary, base  optional custom variation for inputs that are not one number.
//   absent      reason when the checked case has no value for the input.
const { number } = require('./report-answer');
const labels = require('./report-labels');

const n = value => (Number.isInteger(value) && Math.abs(value) < 1e6 ? String(value) : number(value));
const mm = value => n(value * 1000);
const words = value => String(value).replaceAll('_', ' ');
const q = (i, key) => `${n(i[key])} ${labels[key][2]}`;
const pipe = i => `${mm(i.outside_diameter_m)} mm${i.wall_thickness_m != null ? ` × ${mm(i.wall_thickness_m)} mm` : ''}`;

const containmentChecks = [
  'external pressure', 'collapse', 'local buckling', 'propagating buckling',
  'combined loading', 'fatigue', 'fracture', 'mill and system pressure tests', 'applicable regulations',
];

const NO_DATA_LIMIT = 'Record lookup: there is no limit to compare.';
const NO_DESIGN_LIMIT = 'The tool gives a design quantity without a limit to compare.';

const plots = {
  sn_fatigue_life: {
    checked: i => `S–N fatigue of a class ${i.detail_class} detail, ${q(i, 'thickness_mm')} thick, in ${words(i.environment)}, over ${q(i, 'design_life_years')}`,
    checks: ['the stress histogram', 'the detail class', 'weld stress concentration'],
    governs: (i, r) => {
      const total = r.bins.reduce((sum, b) => sum + b.damage_per_histogram_period, 0);
      const top = r.bins.reduce((a, b) => (b.damage_per_histogram_period > a.damage_per_histogram_period ? b : a));
      return total > 0 ? `The ${q(top, 'stress_range_mpa')} stress range gives ${n(top.damage_per_histogram_period / total * 100)} % of the damage.` : null;
    },
    limit: [{
      name: 'Miner damage over design life', value: (i, r) => r.miner_damage_over_design_life,
      limitName: 'allowable damage', limit: (i, r) => r.allowable_damage, unit: '',
    }],
    sweep: {
      input: 'stress_range_mpa', span: [0.6, 1.4], y: 'fatigue_life_years', line: { key: 'design_life_years' },
      xName: 'Largest stress range, all bins scaled',
      base: i => Math.max(...i.stress_histogram.map(b => b.stress_range_mpa)),
      vary: (i, x, base) => ({ ...i, stress_histogram: i.stress_histogram.map(b => ({ ...b, stress_range_mpa: b.stress_range_mpa * x / base })) }),
    },
  },
  weather_window: {
    checked: i => `Weather windows in ${i.hs_series_m.length} sea states at ${q(i, 'time_step_hours')} steps, Hs limit ${q(i, 'hs_limit_m')}`,
    checks: ['the source of the Hs series', 'the forecast margin in the Hs limit'],
    limit: [
      { name: 'Longest window', value: (i, r) => r.longest_window_hours, limitName: 'required duration', limit: i => i.required_duration_hours, unit: 'h', minimum: true },
      { name: 'Workability', value: (i, r) => r.workability_pct, limitName: 'required workability', limit: i => i.required_workability_pct || null, unit: '%', minimum: true },
    ],
    sweep: {
      input: 'hs_limit_m', span: [0.5, 1.5],
      y: i => (i.required_workability_pct ? 'workability_pct' : 'longest_window_hours'),
      line: { key: i => (i.required_workability_pct ? 'required_workability_pct' : 'required_duration_hours') },
    },
  },
  cathodic_protection_anode_design: {
    checked: i => `Sacrificial anodes for a ${words(i.component)} of ${q(i, 'surface_area_m2')} over ${q(i, 'design_life_years')}`,
    checks: ['the current densities', 'the coating breakdown', 'the supplier anode data'],
    governs: (i, r) => `The ${words(r.governing_case)} case sets the number of anodes.`,
    limit: { none: NO_DESIGN_LIMIT },
    sweep: { input: 'design_life_years', span: [0.5, 1.5], y: 'number_of_anodes' },
  },
  decline_and_eur: {
    checked: i => `${words(i.model)[0].toUpperCase() + words(i.model).slice(1)} decline fitted to ${i.monthly_oil_rate_bopd.length} months of oil rate from ${i.first_month}`,
    checks: ['the months used in the fit', 'whether the decline model holds for this well'],
    limit: { none: 'A forecast has no limit to compare; the economic limit ends the forecast.' },
    sweep: { input: 'economic_limit_bopd', span: [0.5, 2], y: 'eur_bbl' },
  },
  bsee_production_lookup: {
    checked: i => `BSEE production records for ${words(i.lookup_by)} ${i.code}, ${i.first_year ?? 'first year'} to ${i.last_year ?? 'last year'}`,
    checks: ['the record status of recent years against the current BSEE release'],
    limit: { none: NO_DATA_LIMIT },
    sweep: { none: 'Record lookup: no input changes the reported volumes.' },
  },
  pipe_burst: {
    checked: i => `API RP 1111 burst of a ${pipe(i)} pipe, SMYS ${q(i, 'smys_mpa')}`,
    checks: ['collapse', 'combined loading', 'the design factor for the service'],
    limit: {
      rows: [{ name: 'Net internal pressure', value: (i, r) => r.net_internal_pressure_mpa, limitName: 'allowable pressure', limit: (i, r) => r.allowable_pressure_mpa, unit: 'MPa' }],
      absent: 'No net internal pressure was given.',
    },
    sweep: {
      input: 'wall_thickness_m', span: [0.6, 1.4], scale: 1000, unit: 'mm',
      y: i => (i.net_internal_pressure_mpa != null ? 'allowable_pressure_mpa' : 'burst_pressure_mpa'),
      line: { key: 'net_internal_pressure_mpa' },
    },
  },
  submerged_pipe_weight: {
    checked: i => `Submerged weight of a ${pipe(i)} pipe with ${mm(i.coating_thickness_m)} mm coating`,
    checks: ['the coating and contents densities', 'on-bottom stability'],
    limit: { none: NO_DESIGN_LIMIT },
    sweep: { input: 'coating_thickness_m', span: [0.5, 1.5], scale: 1000, unit: 'mm', y: 'submerged_weight_n_per_m' },
  },
  mooring_catenary: {
    checked: i => `Catenary of a ${q(i, 'length_m')} line over ${q(i, 'height_m')} at ${q(i, 'horizontal_tension_kn')} horizontal tension`,
    checks: ['the breaking load of the line', 'seabed friction', 'dynamic tension'],
    governs: (i, r) => `The peak static tension is at the fairlead, with a touchdown tension of ${q(r, 'touchdown_tension_kn')}.`,
    limit: { none: 'No breaking load is an input.' },
    sweep: { input: 'horizontal_tension_kn', span: [0.5, 1.5], y: 'fairlead_tension_kn' },
  },
  scatter_workability: {
    checked: i => `Operability over a ${i.Hs.length} × ${i.Tp.length} Hs–Tp scatter diagram`,
    checks: ['the source of the scatter diagram', 'the operation limit in each Tp column'],
    limit: { none: 'No required operability is an input.' },
    sweep: {
      input: 'limits', span: [0.5, 1.5], y: 'operability_pct', xName: 'Wave height limit factor', unit: '1',
      base: () => 1,
      vary: (i, x) => {
        const { limits } = i; // one limit, one per Tp column, or a Tp–Hs curve
        if (typeof limits === 'number') return { ...i, limits: limits * x };
        if (Array.isArray(limits)) return { ...i, limits: limits.map(v => v * x) };
        return { ...i, limits: { ...limits, Hs: limits.Hs.map(v => v * x) } };
      },
    },
  },
  stability_weight: {
    checked: i => `On-bottom stability of ${q(i, 'submerged_weight_n_per_m')} submerged weight, soil friction ${n(i.mu_soil)}`,
    checks: ['the hydrodynamic loads', 'the soil friction coefficient'],
    governs: (i, r) => `The ${words(r.governing_check)} check sets the required weight.`,
    limit: [{ name: 'Supplied weight', value: (i, r) => r.supplied_weight_n_per_m, limitName: 'required weight', limit: (i, r) => r.required_weight_n_per_m, unit: 'N/m', minimum: true }],
    sweep: { input: 'horizontal_peak_n_per_m', span: [0.5, 1.5], y: 'required_weight_n_per_m', line: { key: 'supplied_weight_n_per_m' } },
  },
  pipe_collapse: {
    checked: i => `API RP 1111 collapse of a ${pipe(i)} pipe, SMYS ${q(i, 'smys_mpa')}`,
    checks: ['ovality', 'combined bending', 'buckle propagation'],
    limit: {
      rows: [{ name: 'Water pressure', value: (i, r) => r.water_pressure_mpa, limitName: 'allowable pressure', limit: (i, r) => r.allowable_pressure_mpa, unit: 'MPa' }],
      absent: 'No water depth was given.',
    },
    sweep: {
      input: 'wall_thickness_m', span: [0.6, 1.4], scale: 1000, unit: 'mm',
      y: i => (i.water_depth_m != null ? 'allowable_pressure_mpa' : 'collapse_pressure_mpa'),
      line: { name: 'Water pressure', unit: 'MPa', value: (i, r) => r.water_pressure_mpa },
    },
  },
  corrosion_capacity: {
    checked: i => `Remaining strength of a ${q(i, 'defect_depth_in')} deep, ${q(i, 'defect_length_in')} long defect in a ${q(i, 'outside_diameter_in')} pipe`,
    checks: ['the defect measurement', 'interacting defects', 'the operating pressure'],
    limit: { none: 'No operating pressure is an input.' },
    sweep: { input: 'defect_depth_in', span: [0.25, 1.75], y: 'capacity_pressure_psi' },
  },
  sling_tension: {
    checked: i => `Two-leg sling under ${q(i, 'load_kn')} at ${n(i.angle_from_vertical_deg)}° from vertical`,
    checks: ['the sling rating', 'the dynamic factor', 'the position of the centre of gravity'],
    limit: { none: 'No sling rating is an input.' },
    sweep: { input: 'angle_from_vertical_deg', range: [0, 60], y: 'tension_per_leg_kn' },
  },
  morison_pipe_loads: {
    checked: i => `Morison loads on a ${mm(i.coated_diameter_m)} mm pipe at ${q(i, 'water_velocity_m_s')}`,
    checks: ['the water kinematics', 'the force coefficients', 'the sign of the lift'],
    limit: { none: NO_DESIGN_LIMIT },
    sweep: { input: 'water_velocity_m_s', span: [0, 2], y: 'total_horizontal_n_per_m' },
  },
  propagating_buckle: {
    checked: i => `Buckle propagation in a ${pipe(i)} pipe${i.water_depth_m != null ? ` at ${q(i, 'water_depth_m')} water depth` : ''}`,
    checks: ['whether buckle arrestors are needed and their spacing'],
    limit: [
      { name: 'External pressure', value: (i, r) => r.external_pressure_mpa, limitName: 'arrestor pressure limit', limit: (i, r) => r.arrestor_pressure_limit_mpa, unit: 'MPa' },
      { name: 'External pressure', value: (i, r) => r.external_pressure_mpa, limitName: 'buckle propagation pressure', limit: (i, r) => r.propagating_buckle_pressure_mpa, unit: 'MPa' },
    ],
    sweep: { input: 'wall_thickness_m', span: [0.6, 1.6], scale: 1000, unit: 'mm', y: 'arrestor_water_depth_limit_m', line: { key: 'water_depth_m' } },
  },
  current_drag: {
    checked: i => `Steady current drag on a ${q(i, 'diameter_m')} cylinder at ${q(i, 'current_speed_m_s')}`,
    checks: ['the current profile', 'marine growth', 'vortex-induced vibration'],
    limit: { none: NO_DESIGN_LIMIT },
    sweep: { input: 'current_speed_m_s', span: [0.25, 1.5], y: 'drag_n_per_m' },
  },
  tank_sloshing_period: {
    checked: i => `First sloshing period of a ${q(i, 'tank_diameter_m')} diameter tank at ${q(i, 'liquid_height_m')} liquid depth`,
    checks: ['the tank shape', 'the periods of the excitation'],
    limit: { none: 'No excitation period is an input.' },
    sweep: { input: 'liquid_height_m', span: [0.25, 1.5], y: 'convective_period_s' },
  },
  wind_lcoe: {
    checked: i => `Levelised cost of wind energy at ${q(i, 'capex_usd_per_kw')} capital cost`,
    checks: ['the cost inputs', 'availability', 'the fixed charge rate'],
    limit: { none: 'No target cost is an input.' },
    sweep: { input: 'capex_usd_per_kw', span: [0.6, 1.4], y: 'lcoe_usd_per_mwh' },
  },
  cost_escalation_factor: {
    checked: i => `Cost escalation from ${i.base_year} to ${i.target_year} money`,
    checks: ['the choice of index', 'any provisional years'],
    limit: { none: 'Index lookup: there is no limit to compare.' },
    sweep: { input: 'target_year', range: [1998, 2026], y: 'factor', xName: 'Target year', unit: '' },
  },
  berthing_energy: {
    checked: i => `Berthing energy of a ${q(i, 'displacement_t')} vessel at ${q(i, 'approach_speed_m_s')}`,
    checks: ['the berthing coefficients', 'the abnormal berthing factor', 'the fender data'],
    limit: {
      rows: [{ name: 'Berthing energy', value: (i, r) => r.berthing_energy_kj, limitName: 'rated fender energy', limit: (i, r) => r.fender_rated_energy_kj, unit: 'kJ' }],
      absent: 'No fender rating was given.',
    },
    sweep: { input: 'approach_speed_m_s', span: [0.5, 1.5], y: 'berthing_energy_kj', line: { key: 'fender_rated_energy_kj' } },
  },
  bollard_pull_required: {
    checked: i => `Bollard pull to hold a tow in ${q(i, 'wind_speed_m_s')} wind, ${q(i, 'current_speed_m_s')} current and ${q(i, 'hs_m')} Hs`,
    checks: ['the environmental criteria', 'the tug efficiency', 'the towing configuration'],
    governs: (i, r) => {
      const parts = [['wind', r.wind_force_tf], ['current', r.current_force_tf], ['wave drift', r.wave_drift_force_tf]];
      const [name, force] = parts.reduce((a, b) => (b[1] > a[1] ? b : a));
      return `The ${name} force is the largest part of the tow force, ${n(force)} of ${n(r.tow_force_tf)} tf.`;
    },
    limit: { none: 'No available bollard pull is an input.' },
    sweep: { input: 'hs_m', span: [0.5, 1.5], y: 'required_bollard_pull_tf' },
  },
  bsee_lease_history: {
    checked: i => `BOEM lease records for ${i.lease ? 'lease ' + i.lease : `${i.area} block ${i.block}`}`,
    checks: ['the current BOEM records', 'the title documents'],
    limit: { none: NO_DATA_LIMIT },
    sweep: { none: 'Record lookup: no input changes the records.' },
  },
  casing_kick_tolerance: {
    checked: i => `Kick tolerance of a casing shoe at ${q(i, 'shoe_depth_ft')} for open hole to ${q(i, 'section_bottom_depth_ft')}`,
    checks: ['the predicted pore and fracture pressures', 'the kick intensity'],
    limit: [
      { name: 'Kick tolerance', value: (i, r) => r.kick_tolerance_bbl, limitName: 'minimum influx volume', limit: (i, r) => r.minimum_volume_bbl || null, unit: 'bbl', minimum: true },
      { name: 'Fracture gradient at shoe', value: i => i.fracture_emw_at_shoe_ppg, limitName: 'required gradient', limit: (i, r) => r.required_fracture_emw_ppg, unit: 'ppg', minimum: true },
    ],
    sweep: { input: 'pore_emw_at_bottom_ppg', span: [0.94, 1.03], y: 'kick_tolerance_bbl', line: { key: 'minimum_volume_bbl' } },
  },
  code_values_needed: {
    checked: i => `The code values that ${i.calculation.replaceAll('_', ' ')} needs from the user's edition`,
    checks: ['each value against the user\'s own edition before any calculation'],
    limit: { none: 'The tool lists values and makes no calculation.' },
    sweep: { none: 'The tool lists values and makes no calculation.' },
  },
  cost_scope_crosscheck: {
    checked: i => `Scope${i.quotes ? ' and quotes' : ''} of a ${words(i.development_type || 'field development')}${i.water_depth_m != null ? ` in ${q(i, 'water_depth_m')} water depth` : ''} against reference ranges`,
    checks: ['the scope quantities', 'the project prices against current quotes'],
    limit: { none: 'Each item has its own reference range; there is no single limit.' },
    sweep: { none: 'Each scope item is compared on its own; no single input governs.' },
  },
  jtube_pull_in: {
    checked: i => `J-tube pull-in over ${i.path.length} path segments with friction ${n(i.friction_coefficient)}`,
    checks: ['the friction coefficient', 'the J-tube geometry', 'the line bending limits'],
    limit: {
      rows: [{ name: 'Peak bending stress', value: (i, r) => r.peak_bending_stress_mpa, limitName: 'allowable stress', limit: i => i.allowable_bending_stress_mpa, unit: 'MPa' }],
      absent: 'No allowable bending stress was given.',
    },
    sweep: {
      input: 'back_tension_kn', span: [0.25, 2],
      y: i => (i.allowable_bending_stress_mpa != null ? 'peak_bending_stress_mpa' : 'top_tension_kn'),
      line: { key: 'allowable_bending_stress_mpa' },
    },
  },
  mudmat_bearing_capacity: {
    checked: i => `${words(i.condition)[0].toUpperCase() + words(i.condition).slice(1)} capacity of a ${n(i.width_b_m)} m × ${n(i.length_l_m)} m mudmat`,
    checks: ['the soil parameters', 'the load combinations', 'settlement'],
    limit: [
      { name: 'Vertical load', value: i => i.vertical_load_kn, limitName: 'vertical capacity', limit: (i, r) => r.vertical_capacity_kn, unit: 'kN' },
      { name: 'Horizontal load', value: i => i.horizontal_load_kn, limitName: 'sliding capacity', limit: (i, r) => r.sliding_capacity_kn, unit: 'kN' },
    ],
    sweep: {
      input: 'undrained_shear_strength_kpa', span: [0.5, 1.5], y: 'vertical_capacity_kn', line: { key: 'vertical_load_kn' },
      absent: 'The drained case has no undrained shear strength to vary.',
    },
  },
  ovality_collapse: {
    checked: i => `Collapse of a ${pipe(i)} pipe with ${n(i.ovality_fraction * 100)} % ovality`,
    checks: ['the measured ovality', 'combined bending', 'the design factor'],
    limit: { none: 'No external pressure is an input.' },
    sweep: { input: 'ovality_fraction', span: [0, 3], y: 'collapse_pressure_mpa' },
  },
  pile_axial_capacity_clay: {
    checked: i => `Axial capacity of a ${q(i, 'outside_diameter_m')} pile embedded ${q(i, 'embedded_length_m')} in clay`,
    checks: ['the soil profile', 'set-up', 'the factor of safety on the load'],
    limit: { none: 'No pile load is an input.' },
    sweep: { input: 'embedded_length_m', span: [0.5, 1.5], y: 'total_capacity_kn' },
  },
  pipe_bending_external_pressure: {
    checked: i => `Bending and external pressure on a ${pipe(i)} pipe at ${q(i, 'bending_strain_percent')} strain`,
    checks: ['the bending strain', 'the ovality', 'the load condition factors'],
    limit: [{ name: 'Utilisation', value: (i, r) => r.utilisation, limitName: 'limit', limit: () => 1, unit: '' }],
    sweep: { input: 'bending_strain_percent', span: [0, 3], y: 'utilisation', line: { name: 'Limit', unit: '1', value: () => 1 } },
  },
  pipe_combined_loading: {
    checked: i => `Combined pressure and tension on a ${pipe(i)} pipe, ${words(i.load_condition)}`,
    checks: ['the load combinations', 'the load condition factor'],
    limit: [{ name: 'Combined load ratio', value: (i, r) => r.combined_load_ratio, limitName: 'limit', limit: (i, r) => r.combined_load_limit, unit: '' }],
    sweep: { input: 'effective_tension_kn', span: [0, 6], y: 'combined_load_ratio', line: { key: 'combined_load_limit' } },
  },
  pipe_pressure_containment_dnv: {
    checked: i => `Pressure containment of a ${pipe(i)} pipe, safety class ${i.safety_class}`,
    governs: i => i.design_pressure_mpa == null ? null : 'MAOP. This is the only limit checked in this calculation.',
    supplement: require('./report-containment'),
    checks: containmentChecks,
    limit: {
      rows: [{ name: 'Design pressure', value: i => i.design_pressure_mpa, limitName: 'MAOP', limit: (i, r) => r.maop_mpa, unit: 'MPa' }],
      absent: 'No design pressure was given.',
    },
    sweep: { input: 'wall_thickness_m', span: [0.6, 1.4], scale: 1000, unit: 'mm', y: 'maop_mpa', shortName: 'MAOP', line: { key: 'design_pressure_mpa' } },
  },
  pipe_wall_thickness: {
    checked: i => `Required wall thickness of a ${n(i.outside_diameter_mm)} mm pipe at ${q(i, 'design_pressure_mpa')} by four ASME B31 codes`,
    checks: ['the design factors of the governing code', 'the selected pipe schedule'],
    governs: (i, r) => `${r.governing_code} gives the thickest wall.`,
    limit: { none: 'No selected wall thickness is an input.' },
    sweep: { input: 'design_pressure_mpa', span: [0.5, 1.5], y: 'governing_nominal_thickness_mm' },
  },
  seabed_pressure: {
    checked: i => `Hydrostatic pressure under ${q(i, 'height_m')} of water at ${q(i, 'density_kg_m3')}`,
    checks: ['the water depth', 'the density profile'],
    limit: { none: 'No pressure rating is an input.' },
    sweep: { input: 'height_m', span: [0.5, 1.5], y: 'seabed_pressure_mpa' },
  },
  slay_strain: {
    checked: i => `S-lay strain of a ${pipe(i)} pipe, sagbend radius ${q(i, 'sagbend_radius_m')}`,
    checks: ['the stinger radius', 'dynamic amplification', 'residual ovality'],
    governs: (i, r) => (r.governing_region ? `The ${r.governing_region} governs.` : null),
    limit: [
      { name: 'Sagbend utilisation', value: (i, r) => r.sagbend_utilisation, limitName: 'limit', limit: (i, r) => (r.pass_fail ? 1 : null), unit: '' },
      { name: 'Overbend utilisation', value: (i, r) => r.overbend_utilisation, limitName: 'limit', limit: (i, r) => (r.pass_fail ? 1 : null), unit: '' },
    ],
    sweep: { input: 'sagbend_radius_m', span: [0.6, 2], y: 'sagbend_utilisation', line: { name: 'Limit', unit: '1', value: () => 1 } },
  },
  snapback_energy: {
    checked: i => `Snap-back energy of a ${q(i, 'line_length_m')} line at ${q(i, 'line_load_t')} of ${q(i, 'line_mbl_t')} breaking load`,
    checks: ['the elongation at break', 'the exclusion zone around the line'],
    limit: { none: 'Energy has no limit in this tool; the exclusion zone is set separately.' },
    sweep: { input: 'line_load_t', span: [0.25, 2], y: 'stored_energy_kj' },
  },
  thermal_growth: {
    checked: i => `Free thermal growth of ${q(i, 'length_m')} of pipe for ${q(i, 'temperature_change_c')} temperature change`,
    checks: ['soil restraint and its effect on growth', 'the expansion offsets'],
    limit: { none: 'No allowable movement is an input.' },
    sweep: { input: 'temperature_change_c', span: [0, 2], y: 'free_growth_mm' },
  },
  towline_load: {
    checked: i => `Towline breaking load for ${q(i, 'continuous_bollard_pull_t')} bollard pull, ${words(i.towing_area)} towing area`,
    checks: ['the towing route', 'the bridle', 'the condition of the towline'],
    limit: {
      rows: [{ name: 'Required breaking load', value: (i, r) => r.required_towline_mbl_t, limitName: 'selected towline rating', limit: i => i.selected_mbl_t, unit: 'tf' }],
      absent: 'No selected towline was given.',
    },
    sweep: { input: 'continuous_bollard_pull_t', span: [0.5, 1.5], y: 'required_towline_mbl_t', line: { key: 'selected_mbl_t' } },
  },
  wave_number: {
    checked: i => `Linear wave dispersion for a ${q(i, 'period_s')} wave in ${q(i, 'water_depth_m')} water depth`,
    checks: ['the wave period', 'the water depth'],
    limit: { none: 'Dispersion has no limit to compare.' },
    sweep: { input: 'period_s', span: [0.5, 1.5], y: 'wavelength_m' },
  },  semisub_heave: {
    checked: i => `Heave of a semisubmersible of ${q(i, 'mass_t')} structural mass and ${i.members.length} hull members`,
    checks: ['the added mass and damping against a diffraction analysis', 'the wave periods at the site'],
    limit: { none: 'No wave period or motion limit is an input.' },
    sweep: { input: 'added_mass_t', span: [0.5, 1.5], y: 'natural_period_s' },
  },
  semisub_stability: {
    checked: i => `Stability of a ${words(i.pontoon)}-pontoon semisubmersible at ${q(i, 'draft_m')} draft and ${q(i, 'weight_t')} weight`,
    checks: ['the stability criteria of the applicable rules', 'large-angle righting arms', 'the intact GM at trim'],
    limit: {
      rows: [{
        name: 'Usable ballast with one tank unavailable', value: (i, r) => r.ballast?.usable_with_one_unavailable_t,
        limitName: 'ballast water required', limit: (i, r) => r.ballast?.required_t, unit: 't', minimum: true,
      }],
      absent: 'No ballast tanks were given, or the weight needs no ballast.',
    },
    sweep: { input: 'kg_m', span: [0.9, 1.1], y: 'intact.gm_trans_m' },
  },
  cash_flow_value: {
    checked: i => `Net present value of ${i.cash_flows.length} ${words(i.period)} cash flows at ${q(i, 'discount_rate_percent')} per year`,
    checks: ['the cash flow forecast', 'the basis of the discount rate', 'the tax treatment'],
    limit: { none: 'No hurdle value is an input; the sign of the net present value is the result.' },
    sweep: { input: 'discount_rate_percent', span: [0, 2], y: 'npv', absent: 'The checked case has no discount rate, so no curve is drawn.' },
  },
};

// Tools added later bring their entry in scripts/mcp/report-tools/<tool>.js.
for (const [tool, file] of Object.entries(require('./report-tool-files').reportToolFiles())) {
  if (!file.plot) continue;
  if (Object.hasOwn(plots, tool)) throw new Error(`report-tools/${tool}.js: ${tool} already has a plot entry in report-plots.js`);
  const entry = file.plot({ n, q, words });
  const where = `report-tools/${tool}.js`;
  // The shared report reads `checks` (summary and Appendix A) and states the result from
  // `answer` or the field `sweep.y`; the earlier `still` and `primary` keys are not read.
  if (Object.hasOwn(entry, 'still')) throw new Error(`${where}: give the outstanding checks as checks: [...], not still`);
  if (!Array.isArray(entry.checks) || !entry.checks.length || !entry.checks.every(c => typeof c === 'string' && c.trim())) {
    throw new Error(`${where}: checks must list at least one outstanding check as text`);
  }
  if (Object.hasOwn(file, 'primary')) throw new Error(`${where}: name the stated result in sweep.y, or give answer(); primary is not read`);
  if (typeof file.answer !== 'function' && !entry.sweep?.y) throw new Error(`${where}: give answer() or a sweep.y for the result sentence`);
  plots[tool] = entry;
}

module.exports = plots;
