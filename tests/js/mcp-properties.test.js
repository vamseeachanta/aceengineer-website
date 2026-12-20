'use strict';

// Property checks for every calculation tool of the MCP server (issue #425, job PRO-88).
// The fixed examples check single points; these checks look for wrong answers between them:
// 1. direction: a larger load must not lower a utilisation or raise a capacity, a stronger
//    section must not lower a capacity; each true exception is written next to its tool;
// 2. scaling: results that must scale with length, mass, density or load do so;
// 3. units: where one result is given in two units, both say the same;
// 4. edges: zero and the schema limits give a result or a refusal, never an unexplained
//    failure, and a value just outside a limit is refused;
// 5. the verdict, its utilisation and its warnings agree.
// Cases are drawn with a fixed seed, at most 200 for each tool. Every call goes through the
// JSON-RPC handler, so schema checks, cross checks and unit checks all apply.

const { createHandler, TOOLS } = require('../../mcp-server/server');
const { CHECK_UNITS, WITHHELD_WARNING } = require('../../mcp-server/unit-check');

let tick = 0;
// A clock that moves a minute per request keeps the rate window out of the way.
const handle = createHandler({ env: {}, clock: () => (tick += 61000) });

function call(name, args) {
  const reply = handle({
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }),
  });
  const result = JSON.parse(reply.body).result;
  if (result.isError) return { error: result.content[0].text };
  return { envelope: result.structuredContent, result: result.structuredContent.result };
}

/** Deterministic generator (mulberry32). */
function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const uniform = (r, lo, hi) => lo + r() * (hi - lo);
const logUniform = (r, lo, hi) => lo * Math.exp(r() * Math.log(hi / lo));
const pick = (r, list) => list[Math.floor(r() * list.length)];

const get = (object, field) => field.split('.').reduce((value, key) => (value == null ? value : value[key]), object);
const TOL = 1e-9;
const notBelow = (after, before) => after >= before - TOL * Math.max(1, Math.abs(before));
const notAbove = (after, before) => after <= before + TOL * Math.max(1, Math.abs(before));
const close = (a, b, rel = 1e-9) => Math.abs(a - b) <= rel * Math.max(Math.abs(a), Math.abs(b), 1e-300);

// Tools that look data up rather than calculate; their own test files cover them.
const LOOKUPS = new Set(['bsee_production_lookup', 'bsee_lease_history', 'code_values_needed', 'cost_scope_crosscheck']);

/*
 * One entry per calculation tool.
 *   cases(r): a valid input drawn at random; refusals are allowed and skipped.
 *   dirs: input -> list of '+field' (must not fall when the input rises) or '-field' (must not rise).
 *         'v+field' / 'v-field' for a verdict: rising input must not turn it from pass to fail ('v+')
 *         or from fail to pass ('v-'). A verdict withheld for a unit check is not compared.
 *   step: how a directional input is raised; default x * 1.15 (x + 0.05 when x is 0).
 *   scale: [{ by: { input: factor }, expect: { field: factor } }].
 *   paths: functions given (args) that return a perturbed copy and a check of the two results.
 */
const SPECS = {
  pipe_burst: {
    cases: r => {
      const smys = uniform(r, 200, 700);
      const base = { outside_diameter_m: logUniform(r, 0.05, 1.5), smys_mpa: smys, smts_mpa: smys * uniform(r, 1.05, 1.4) };
      base.wall_thickness_m = base.outside_diameter_m / logUniform(r, 5, 80);
      if (r() < 0.6) Object.assign(base, { burst_design_factor: pick(r, [0.75, 0.9]), net_internal_pressure_mpa: uniform(r, 1, 40), pressure_type: pick(r, ['hydrostatic_test', 'design_pressure', 'incidental_pressure']) });
      return base;
    },
    dirs: {
      outside_diameter_m: ['-burst_pressure_mpa', '+utilisation', 'v-pass_fail'],
      wall_thickness_m: ['+burst_pressure_mpa', '-utilisation', 'v+pass_fail'],
      smys_mpa: ['+burst_pressure_mpa', '-utilisation'],
      smts_mpa: ['+burst_pressure_mpa', '-utilisation'],
      net_internal_pressure_mpa: ['+utilisation', 'v-pass_fail'],
      burst_design_factor: ['-utilisation', 'v+pass_fail'],
    },
    scale: [{ by: { smys_mpa: 2, smts_mpa: 2 }, expect: { burst_pressure_mpa: 2 } }],
  },
  pipe_collapse: {
    cases: r => {
      const d = logUniform(r, 0.1, 1.2);
      const base = { outside_diameter_m: d, wall_thickness_m: d / logUniform(r, 8, 60), smys_mpa: uniform(r, 240, 560), youngs_modulus_mpa: uniform(r, 195000, 215000), poisson_ratio: 0.3 };
      // The collapse check holds E and nu at the fixed values of the digitalmodel check.
      if (r() < 0.6) Object.assign(base, { youngs_modulus_mpa: 207000, manufacturing: pick(r, ['seamless', 'ERW', 'DSAW']), water_depth_m: uniform(r, 0, 3000) });
      return base;
    },
    dirs: {
      outside_diameter_m: ['-collapse_pressure_mpa', '-yield_pressure_mpa', '-elastic_collapse_pressure_mpa', 'v-pass_fail'],
      wall_thickness_m: ['+collapse_pressure_mpa', '+yield_pressure_mpa', '+elastic_collapse_pressure_mpa', 'v+pass_fail'],
      smys_mpa: ['+collapse_pressure_mpa', 'v+pass_fail'],
      youngs_modulus_mpa: ['+collapse_pressure_mpa'],
      water_depth_m: ['v-pass_fail'],
    },
  },
  ovality_collapse: {
    cases: r => {
      const d = logUniform(r, 0.1, 1.2);
      return { outside_diameter_m: d, wall_thickness_m: d / logUniform(r, 8, 50), smys_mpa: uniform(r, 240, 560), youngs_modulus_mpa: 207000, poisson_ratio: 0.3, ovality_fraction: uniform(r, 0.001, 0.05) };
    },
    dirs: {
      outside_diameter_m: ['-collapse_pressure_mpa'],
      wall_thickness_m: ['+collapse_pressure_mpa'],
      smys_mpa: ['+collapse_pressure_mpa'],
      youngs_modulus_mpa: ['+collapse_pressure_mpa'],
      ovality_fraction: ['-collapse_pressure_mpa'],
    },
  },
  propagating_buckle: {
    cases: r => {
      const d = logUniform(r, 0.1, 1.2);
      return { outside_diameter_m: d, wall_thickness_m: d / logUniform(r, 8, 60), smys_mpa: uniform(r, 240, 560), water_depth_m: uniform(r, 0, 3000), seawater_density_kg_m3: 1025 };
    },
    dirs: {
      // The two flags pass when false: the depth does not exceed the limit.
      outside_diameter_m: ['-propagating_buckle_pressure_mpa', '-arrestor_pressure_limit_mpa', '+external_to_propagating_ratio', 'v-depth_exceeds_transition'],
      wall_thickness_m: ['+propagating_buckle_pressure_mpa', '+arrestor_pressure_limit_mpa', '-external_to_propagating_ratio', 'v+depth_exceeds_transition', 'v+depth_exceeds_arrestor_limit'],
      smys_mpa: ['+propagating_buckle_pressure_mpa', '+arrestor_water_depth_limit_m', 'v+depth_exceeds_transition'],
      water_depth_m: ['+external_pressure_mpa', '+external_to_propagating_ratio', 'v-depth_exceeds_transition', 'v-depth_exceeds_arrestor_limit'],
    },
    scale: [{ by: { smys_mpa: 2 }, expect: { propagating_buckle_pressure_mpa: 2, transition_water_depth_m: 2 } }],
  },
  corrosion_capacity: {
    cases: r => {
      const t = uniform(r, 0.2, 1);
      return { outside_diameter_in: uniform(r, 6, 48), wall_thickness_in: t, defect_depth_in: t * uniform(r, 0.05, 0.8), defect_length_in: logUniform(r, 0.5, 60), smts_psi: uniform(r, 50000, 90000), pipe_temperature_c: uniform(r, 0, 50) };
    },
    dirs: {
      outside_diameter_in: ['-capacity_pressure_psi'],
      wall_thickness_in: ['+capacity_pressure_psi'],
      defect_depth_in: ['-capacity_pressure_psi'],
      defect_length_in: ['-capacity_pressure_psi'],
      smts_psi: ['+capacity_pressure_psi'],
    },
  },
  pipe_bending_external_pressure: {
    cases: r => {
      const d = logUniform(r, 0.1, 1);
      return { outside_diameter_m: d, wall_thickness_m: d / uniform(r, 10, 45), smys_mpa: uniform(r, 290, 560), external_pressure_mpa: uniform(r, 0, 20), internal_pressure_mpa: 0, bending_strain_percent: uniform(r, 0, 0.5), ovality_percent: uniform(r, 0, 2), manufacturing: pick(r, ['seamless', 'erw', 'dsaw']), load_condition: pick(r, ['installation', 'in_place']) };
    },
    dirs: {
      outside_diameter_m: ['+utilisation', 'v-pass_fail'],
      wall_thickness_m: ['-utilisation', '+collapse_pressure_mpa', 'v+pass_fail'],
      smys_mpa: ['-utilisation', 'v+pass_fail'],
      external_pressure_mpa: ['+utilisation', 'v-pass_fail'],
      bending_strain_percent: ['+utilisation', 'v-pass_fail'],
      ovality_percent: ['+utilisation', 'v-pass_fail'],
    },
  },
  pipe_combined_loading: {
    cases: r => {
      const d = logUniform(r, 0.1, 1);
      const smys = uniform(r, 290, 560);
      const pe = uniform(r, 0, 10);
      return { outside_diameter_m: d, wall_thickness_m: d / uniform(r, 10, 45), smys_mpa: smys, smts_mpa: smys * uniform(r, 1.05, 1.3), internal_pressure_mpa: pe + uniform(r, 0, 30), external_pressure_mpa: pe, effective_tension_kn: uniform(r, 0, 3000), load_condition: pick(r, ['operational', 'extreme', 'hydrotest']) };
    },
    // Exceptions: external pressure lowers the net internal pressure and so the utilisation; a larger diameter at the
    // same wall raises the pressure ratio and lowers the tension ratio, so the combined utilisation can move either way.
    dirs: {
      wall_thickness_m: ['-utilisation', '+burst_pressure_mpa', '+yield_tension_kn', 'v+pass_fail'],
      smys_mpa: ['-utilisation', 'v+pass_fail'],
      smts_mpa: ['-utilisation', 'v+pass_fail'],
      internal_pressure_mpa: ['+utilisation', 'v-pass_fail'],
      effective_tension_kn: ['+utilisation', 'v-pass_fail'],
    },
  },
  pipe_pressure_containment_dnv: {
    cases: r => {
      const d = logUniform(r, 0.1, 1);
      const smys = uniform(r, 290, 560);
      return { outside_diameter_m: d, wall_thickness_m: d / uniform(r, 10, 40), smys_mpa: smys, smts_mpa: smys * uniform(r, 1.05, 1.3), safety_class: pick(r, ['low', 'normal', 'high']), fabrication_tolerance_pct: uniform(r, 0, 15), corrosion_allowance_m: uniform(r, 0, 0.003), design_pressure_mpa: uniform(r, 1, 30) };
    },
    dirs: {
      outside_diameter_m: ['-maop_mpa', '-burst_resistance_mpa', '+design_pressure_to_maop', 'v-design_pressure_within_maop'],
      wall_thickness_m: ['+maop_mpa', '+burst_resistance_mpa', 'v+design_pressure_within_maop'],
      smys_mpa: ['+maop_mpa'],
      smts_mpa: ['+maop_mpa'],
      fabrication_tolerance_pct: ['-maop_mpa'],
      corrosion_allowance_m: ['-maop_mpa'],
      design_pressure_mpa: ['+design_pressure_to_maop', 'v-design_pressure_within_maop'],
    },
  },
  pipe_wall_thickness: {
    cases: r => {
      const ex = TOOLS.find(t => t.name === 'pipe_wall_thickness').example;
      return { ...ex, design_pressure_mpa: uniform(r, 1, 20), outside_diameter_mm: uniform(r, 100, 900), corrosion_allowance_mm: uniform(r, 0, 6), mill_undertolerance_fraction: uniform(r, 0, 0.15) };
    },
    dirs: {
      design_pressure_mpa: ['+governing_nominal_thickness_mm', '+thinnest_nominal_thickness_mm'],
      outside_diameter_mm: ['+governing_nominal_thickness_mm', '+thinnest_nominal_thickness_mm'],
      corrosion_allowance_mm: ['+governing_nominal_thickness_mm', '+thinnest_nominal_thickness_mm'],
      mill_undertolerance_fraction: ['+governing_nominal_thickness_mm', '+thinnest_nominal_thickness_mm'],
      smys_mpa: ['-governing_nominal_thickness_mm', '-thinnest_nominal_thickness_mm'],
    },
  },
  slay_strain: {
    cases: r => {
      const d = logUniform(r, 0.15, 0.9);
      return { outside_diameter_m: d, sagbend_radius_m: d * logUniform(r, 150, 1500), overbend_radius_m: d * logUniform(r, 150, 1500), wall_thickness_m: d / uniform(r, 12, 45), smys_mpa: uniform(r, 290, 560), sagbend_water_depth_m: uniform(r, 0, 1500), overbend_water_depth_m: 0, ovality_percent: uniform(r, 0, 2), manufacturing: pick(r, ['seamless', 'erw', 'dsaw']), strain_amplification_factor: uniform(r, 1, 1.3), bending_safety_factor: uniform(r, 1.5, 3) };
    },
    dirs: {
      sagbend_radius_m: ['-sagbend_utilisation', 'v+pass_fail'],
      overbend_radius_m: ['-overbend_utilisation', 'v+pass_fail'],
      wall_thickness_m: ['-sagbend_utilisation', '-overbend_utilisation', 'v+pass_fail'],
      smys_mpa: ['-sagbend_utilisation', '-overbend_utilisation', 'v+pass_fail'],
      sagbend_water_depth_m: ['+sagbend_utilisation', 'v-pass_fail'],
      ovality_percent: ['+sagbend_utilisation', '+overbend_utilisation', 'v-pass_fail'],
      strain_amplification_factor: ['+sagbend_utilisation', '+overbend_utilisation', 'v-pass_fail'],
      bending_safety_factor: ['+sagbend_utilisation', '+overbend_utilisation', 'v-pass_fail'],
    },
  },
  submerged_pipe_weight: {
    cases: r => {
      const d = logUniform(r, 0.1, 1.2);
      return { outside_diameter_m: d, wall_thickness_m: d / uniform(r, 8, 50), steel_density_kg_m3: uniform(r, 7700, 8000), coating_density_kg_m3: uniform(r, 600, 3800), coating_thickness_m: uniform(r, 0, 0.15), contents_density_kg_m3: uniform(r, 1.2, 1200), water_density_kg_m3: uniform(r, 1000, 1030) };
    },
    // Exception: a thicker wall at the same outside diameter replaces contents by steel, so the weight rises only
    // while the contents are lighter than steel; a thicker coating lowers the weight when the coating is lighter than water.
    dirs: {
      wall_thickness_m: ['+submerged_weight_n_per_m', '+steel_mass_kg_per_m', '-contents_mass_kg_per_m'],
      steel_density_kg_m3: ['+submerged_weight_n_per_m'],
      coating_density_kg_m3: ['+submerged_weight_n_per_m'],
      contents_density_kg_m3: ['+submerged_weight_n_per_m'],
      water_density_kg_m3: ['-submerged_weight_n_per_m'],
    },
    scale: [{
      by: { steel_density_kg_m3: 2, coating_density_kg_m3: 2, contents_density_kg_m3: 2, water_density_kg_m3: 2 },
      expect: { submerged_weight_n_per_m: 2, steel_mass_kg_per_m: 2, displaced_water_mass_kg_per_m: 2 },
    }],
  },
  stability_weight: {
    cases: r => ({ submerged_weight_n_per_m: logUniform(r, 50, 5000), horizontal_peak_n_per_m: logUniform(r, 10, 2000), lift_peak_n_per_m: logUniform(r, 1, 1000), mu_soil: uniform(r, 0.2, 1), gamma_sc: uniform(r, 1, 1.5) }),
    dirs: {
      submerged_weight_n_per_m: ['-lateral_utilisation', '-vertical_utilisation', 'v+is_stable'],
      horizontal_peak_n_per_m: ['+lateral_utilisation', '+required_weight_n_per_m', 'v-is_stable'],
      lift_peak_n_per_m: ['+lateral_utilisation', '+vertical_utilisation', 'v-is_stable'],
      mu_soil: ['-lateral_utilisation', 'v+is_stable'],
      gamma_sc: ['+lateral_utilisation', '+vertical_utilisation', 'v-is_stable'],
    },
    scale: [{ by: { submerged_weight_n_per_m: 2, horizontal_peak_n_per_m: 2, lift_peak_n_per_m: 2 }, expect: { required_weight_n_per_m: 2, lateral_utilisation: 1, vertical_utilisation: 1 } }],
  },
  mooring_catenary: {
    cases: r => {
      const height = uniform(r, 20, 500);
      return { horizontal_tension_kn: logUniform(r, 50, 3000), height_m: height, length_m: height * uniform(r, 3, 10), submerged_weight_kg_per_m: logUniform(r, 20, 400) };
    },
    dirs: {
      horizontal_tension_kn: ['+fairlead_tension_kn', '+horizontal_distance_m'],
      height_m: ['+fairlead_tension_kn'],
      submerged_weight_kg_per_m: ['+fairlead_tension_kn', '-horizontal_distance_m'],
      length_m: ['+grounded_length_m'],
    },
    scale: [{ by: { horizontal_tension_kn: 2, submerged_weight_kg_per_m: 2 }, expect: { fairlead_tension_kn: 2, arc_length_m: 1, horizontal_distance_m: 1 } }],
  },
  sling_tension: {
    cases: r => ({ load_kn: logUniform(r, 1, 5000), angle_from_vertical_deg: uniform(r, 0, 60) }),
    dirs: { load_kn: ['+tension_per_leg_kn'], angle_from_vertical_deg: ['+tension_per_leg_kn'] },
    scale: [{ by: { load_kn: 2 }, expect: { tension_per_leg_kn: 2, vertical_force_per_leg_kn: 2 } }],
  },
  morison_pipe_loads: {
    cases: r => ({ coated_diameter_m: logUniform(r, 0.1, 2), water_velocity_m_s: uniform(r, 0.05, 3), water_acceleration_m_s2: uniform(r, 0.05, 3), water_density_kg_m3: 1025, cd: uniform(r, 0.7, 1.2), cm: uniform(r, 1.5, 3.3), cl: uniform(r, 0, 1) }),
    // Velocity and acceleration are signed; the directions hold for the positive values drawn here.
    dirs: {
      coated_diameter_m: ['+drag_n_per_m', '+inertia_n_per_m', '+lift_n_per_m'],
      water_velocity_m_s: ['+drag_n_per_m', '+lift_n_per_m'],
      water_acceleration_m_s2: ['+inertia_n_per_m'],
      cd: ['+drag_n_per_m'], cm: ['+inertia_n_per_m'], cl: ['+lift_n_per_m'],
    },
    scale: [
      { by: { water_density_kg_m3: 1.01 }, expect: { drag_n_per_m: 1.01, inertia_n_per_m: 1.01, lift_n_per_m: 1.01 } },
      { by: { water_velocity_m_s: 2 }, expect: { drag_n_per_m: 4, lift_n_per_m: 4, inertia_n_per_m: 1 } },
      { by: { coated_diameter_m: 2 }, expect: { drag_n_per_m: 2, inertia_n_per_m: 4 } },
    ],
  },
  current_drag: {
    cases: r => ({ current_speed_m_s: uniform(r, 0.1, 3), diameter_m: logUniform(r, 0.1, 3), roughness_ratio: logUniform(r, 1e-5, 0.01) }),
    dirs: { current_speed_m_s: ['+drag_n_per_m'], diameter_m: ['+drag_n_per_m'], roughness_ratio: ['+drag_n_per_m'] },
  },
  tank_sloshing_period: {
    cases: r => { const d = uniform(r, 2, 80); return { tank_diameter_m: d, liquid_height_m: d * uniform(r, 0.05, 2) }; },
    dirs: { tank_diameter_m: ['+convective_period_s'], liquid_height_m: ['-convective_period_s'] },
  },
  wind_lcoe: {
    cases: r => ({ capex_usd_per_kw: uniform(r, 1000, 6000), opex_usd_per_kw_yr: uniform(r, 30, 200), net_energy_mwh_per_mw_yr: uniform(r, 2000, 5000), fixed_charge_rate_percent: uniform(r, 4, 12) }),
    dirs: {
      capex_usd_per_kw: ['+lcoe_usd_per_mwh'], opex_usd_per_kw_yr: ['+lcoe_usd_per_mwh'],
      net_energy_mwh_per_mw_yr: ['-lcoe_usd_per_mwh'], fixed_charge_rate_percent: ['+lcoe_usd_per_mwh'],
    },
    scale: [
      { by: { capex_usd_per_kw: 2, opex_usd_per_kw_yr: 2 }, expect: { lcoe_usd_per_mwh: 2 } },
      { by: { net_energy_mwh_per_mw_yr: 0.5 }, expect: { lcoe_usd_per_mwh: 2 } },
    ],
  },
  cost_escalation_factor: {
    cases: r => ({ amount_usd: logUniform(r, 1e3, 1e9), base_year: 2010 + Math.floor(r() * 16), target_year: 2026 }),
    scale: [{ by: { amount_usd: 2 }, expect: { amount_usd: 2, factor: 1 } }],
  },
  berthing_energy: {
    cases: r => ({ displacement_t: logUniform(r, 500, 300000), approach_speed_m_s: uniform(r, 0.05, 0.6), fender_rated_energy_kj: logUniform(r, 50, 10000), mass_coefficient: uniform(r, 1.3, 2), eccentricity_coefficient: uniform(r, 0.4, 1), softness_coefficient: uniform(r, 0.9, 1) }),
    dirs: {
      displacement_t: ['+berthing_energy_kj', '+utilisation', 'v-adequate'],
      approach_speed_m_s: ['+berthing_energy_kj', '+utilisation', 'v-adequate'],
      fender_rated_energy_kj: ['-utilisation', 'v+adequate'],
    },
    scale: [
      { by: { displacement_t: 2 }, expect: { berthing_energy_kj: 2 } },
      { by: { approach_speed_m_s: 2 }, expect: { berthing_energy_kj: 4 } },
    ],
  },
  bollard_pull_required: {
    cases: r => ({ ...TOOLS.find(t => t.name === 'bollard_pull_required').example, wind_speed_m_s: uniform(r, 0, 30), current_speed_m_s: uniform(r, 0, 2.5), bow_area_m2: uniform(r, 10, 200), beam_m: uniform(r, 10, 60), hs_m: uniform(r, 0, 5), tug_efficiency: uniform(r, 0.5, 1) }),
    dirs: {
      wind_speed_m_s: ['+required_bollard_pull_tf'], current_speed_m_s: ['+required_bollard_pull_tf'], bow_area_m2: ['+required_bollard_pull_tf'],
      beam_m: ['+required_bollard_pull_tf'], hs_m: ['+required_bollard_pull_tf'], drag_coefficient: ['+required_bollard_pull_tf'],
      reflection_coefficient: ['+required_bollard_pull_tf'], tug_efficiency: ['-required_bollard_pull_tf'],
    },
    scale: [{ by: { tug_efficiency: 0.5 }, expect: { required_bollard_pull_tf: 2, tow_force_tf: 1 } }],
  },
  casing_kick_tolerance: {
    cases: r => {
      const shoe = uniform(r, 3000, 12000);
      const pore = uniform(r, 9, 15);
      return { shoe_depth_ft: shoe, section_bottom_depth_ft: shoe + uniform(r, 300, 4000), pore_emw_at_bottom_ppg: pore, fracture_emw_at_shoe_ppg: pore + uniform(r, 0.8, 3), trip_margin_ppg: uniform(r, 0, 0.5), kick_margin_ppg: uniform(r, 0, 1), kick_intensity_ppg: uniform(r, 0, 1), influx_density_ppg: uniform(r, 1, 3), hole_diameter_in: pick(r, [8.5, 12.25, 17.5]), pipe_diameter_in: 5, minimum_volume_bbl: uniform(r, 0, 50) };
    },
    dirs: {
      fracture_emw_at_shoe_ppg: ['+shoe_margin_psi', '+kick_tolerance_bbl', 'v+pass_fail', 'v+shoe_margin_pass_fail', 'v+volume_pass_fail'],
      pore_emw_at_bottom_ppg: ['-shoe_margin_psi', '-kick_tolerance_bbl', 'v-pass_fail'],
      trip_margin_ppg: ['-shoe_margin_psi', '-kick_tolerance_bbl', 'v-pass_fail'],
      kick_margin_ppg: ['v-shoe_margin_pass_fail', 'v-pass_fail'],
      kick_intensity_ppg: ['-kick_tolerance_bbl', 'v-volume_pass_fail', 'v-pass_fail'],
      minimum_volume_bbl: ['v-volume_pass_fail', 'v-pass_fail'],
      hole_diameter_in: ['+annular_capacity_bbl_ft'],
    },
  },
  jtube_pull_in: {
    cases: r => {
      const ex = TOOLS.find(t => t.name === 'jtube_pull_in').example;
      return { ...ex, line: [{ ...ex.line[0], submerged_weight_kn_m: logUniform(r, 0.1, 5) }], friction_coefficient: uniform(r, 0, 0.6), back_tension_kn: uniform(r, 0, 100), radial_clearance_m: uniform(r, 0, 0.2), allowable_bending_stress_mpa: uniform(r, 50, 400) };
    },
    dirs: {
      friction_coefficient: ['+top_tension_kn'],
      back_tension_kn: ['+top_tension_kn'],
      allowable_bending_stress_mpa: ['-bending_utilisation', 'v+bending_pass_fail'],
    },
    paths: [
      args => ({ args: { ...args, line: [{ ...args.line[0], submerged_weight_kn_m: args.line[0].submerged_weight_kn_m * 1.2 }] }, check: (a, b) => notBelow(b.top_tension_kn, a.top_tension_kn) }),
    ],
  },
  mudmat_bearing_capacity: {
    cases: r => {
      const b = uniform(r, 2, 8);
      const v = uniform(r, 200, 2000);
      const drained = r() < 0.3;
      return {
        width_b_m: b, length_l_m: b * uniform(r, 1, 3), embedment_depth_m: uniform(r, 0, 1), submerged_unit_weight_kn_m3: uniform(r, 5, 9),
        vertical_load_kn: v, horizontal_load_kn: v * uniform(r, 0, 0.3), moment_knm: v * b * uniform(r, 0, 0.1),
        ...(drained ? { condition: 'drained', friction_angle_deg: uniform(r, 25, 38) } : { condition: 'undrained', undrained_shear_strength_kpa: uniform(r, 5, 60) }),
      };
    },
    // Exception: the ultimate bearing pressure falls with length through the shape factors, while the capacity in kN rises.
    dirs: {
      width_b_m: ['+vertical_capacity_kn', '-bearing_utilisation'],
      length_l_m: ['+vertical_capacity_kn', '-bearing_utilisation'],
      embedment_depth_m: ['+vertical_capacity_kn', '-bearing_utilisation'],
      undrained_shear_strength_kpa: ['+vertical_capacity_kn', '+sliding_capacity_kn', '-bearing_utilisation', '-sliding_utilisation'],
      friction_angle_deg: ['+vertical_capacity_kn', '-bearing_utilisation'],
      horizontal_load_kn: ['-vertical_capacity_kn', '+bearing_utilisation', '+sliding_utilisation'],
      moment_knm: ['-vertical_capacity_kn', '+bearing_utilisation'],
    },
  },
  pile_axial_capacity_clay: {
    cases: r => ({ outside_diameter_m: uniform(r, 0.5, 3), embedded_length_m: uniform(r, 10, 100), undrained_shear_strength_kpa: uniform(r, 10, 200), effective_overburden_kpa: uniform(r, 20, 800), wall_thickness_m: 0.025 }),
    // Exception (API alpha method): a larger effective overburden raises alpha and the shaft friction.
    dirs: {
      outside_diameter_m: ['+total_capacity_kn'],
      embedded_length_m: ['+total_capacity_kn', '+end_bearing_kn'],
      undrained_shear_strength_kpa: ['+total_capacity_kn', '+shaft_friction_kn', '+end_bearing_kn'],
    },
    // The tip of an open-ended pile is the lesser of plugged and unplugged resistance, and the unplugged one includes
    // internal shaft friction, so the end bearing rises with length; only the shaft friction scales with it.
    scale: [{ by: { embedded_length_m: 2 }, expect: { shaft_friction_kn: 2 } }],
  },
  seabed_pressure: {
    cases: r => ({ density_kg_m3: uniform(r, 1000, 1030), height_m: uniform(r, 0, 3000), gravity_m_s2: 9.81, surface_pressure_pa: pick(r, [0, 101325]) }),
    dirs: { density_kg_m3: ['+seabed_pressure_pa'], height_m: ['+seabed_pressure_pa'], surface_pressure_pa: ['+seabed_pressure_pa'] },
    scale: [{ by: { height_m: 2, surface_pressure_pa: 0 }, expect: { column_pressure_rise_pa: 2 } }],
    units: [res => [
      [res.seabed_pressure_pa, res.seabed_pressure_mpa * 1e6],
      [res.seabed_pressure_pa, res.seabed_pressure_bar * 1e5],
      [res.seabed_pressure_pa, res.seabed_pressure_psi * 6894.757293168361],
    ]],
  },
  semisub_heave: {
    // Four square columns on a ring pontoon of random proportions; mass from the displaced volume.
    cases: r => {
      const [c, half, w, draft, h] = [uniform(r, 6, 15), uniform(r, 20, 40), uniform(r, 6, 14), uniform(r, 15, 25), uniform(r, 5, 10)];
      const span = 2 * half + w;
      const box = (x, y, z0, z1, length, width) => ({ x_m: x, y_m: y, z_bottom_m: z0, z_top_m: z1, length_m: length, width_m: width });
      const members = [
        box(0, -half, -draft, h - draft, span, w), box(0, half, -draft, h - draft, span, w),
        box(-half, 0, -draft, h - draft, w, span - 2 * w), box(half, 0, -draft, h - draft, w, span - 2 * w),
        ...[-half, half].flatMap(x => [-half, half].map(y => box(x, y, h - draft, 15, c, c))),
      ];
      const volume = members.reduce((v, m) => v + m.length_m * m.width_m * (Math.min(m.z_top_m, 0) - m.z_bottom_m), 0);
      const args = { members, mass_t: 1.025 * volume, added_mass_t: 1.025 * volume * uniform(r, 0.2, 0.6), heading_deg: uniform(r, 0, 90) };
      if (r() < 0.7) args.damping_kn_s_m = uniform(r, 50, 2000);
      if (r() < 0.5) args.water_depth_m = uniform(r, 100, 2000);
      return args;
    },
    dirs: { mass_t: ['+natural_period_s'], added_mass_t: ['+natural_period_s'] },
    // Froude scaling: lengths x 2, masses x 8, stiffness x 4, natural period x sqrt 2 at any depth;
    // with the water depth doubled too, the cancellation period scales by sqrt 2 as well.
    paths: [
      args => ({
        args: {
          ...args,
          members: args.members.map(m => Object.fromEntries(Object.entries(m).map(([k, v]) => [k, 2 * v]))),
          mass_t: 8 * args.mass_t,
          added_mass_t: 8 * args.added_mass_t,
          ...(args.water_depth_m === undefined ? {} : { water_depth_m: 2 * args.water_depth_m }),
        },
        check: (a, b) => close(b.stiffness_kn_m, 4 * a.stiffness_kn_m) && close(b.natural_period_s, Math.SQRT2 * a.natural_period_s)
          && (a.cancellation_period_s === null || b.cancellation_period_s === null || a.cancellation_period_s * Math.SQRT2 > 60
            || close(b.cancellation_period_s, Math.SQRT2 * a.cancellation_period_s, 1e-6)),
      }),
    ],
  },
  snapback_energy: {
    cases: r => { const mbl = logUniform(r, 5, 1000); return { line_load_t: mbl * uniform(r, 0.05, 1), line_length_m: logUniform(r, 5, 500), line_mbl_t: mbl, elongation_at_break_percent: uniform(r, 2, 40) }; },
    dirs: {
      line_load_t: ['+stored_energy_kj', '+line_stretch_m'], line_length_m: ['+stored_energy_kj', '+line_stretch_m'],
      line_mbl_t: ['-stored_energy_kj'], elongation_at_break_percent: ['+stored_energy_kj'],
    },
    scale: [{ by: { line_length_m: 2 }, expect: { stored_energy_kj: 2, line_stretch_m: 2 } }],
  },
  thermal_growth: {
    cases: r => ({ length_m: logUniform(r, 1, 10000), expansion_coefficient_per_c: uniform(r, 1e-5, 1.7e-5), temperature_change_c: uniform(r, 1, 150) }),
    dirs: { length_m: ['+free_growth_m'], expansion_coefficient_per_c: ['+free_growth_m'], temperature_change_c: ['+free_growth_m'] },
    scale: [
      { by: { length_m: 2 }, expect: { free_growth_m: 2, thermal_strain: 1 } },
      { by: { temperature_change_c: -1 }, expect: { free_growth_m: -1, thermal_strain: -1 } },
    ],
    units: [res => [[res.free_growth_m * 1000, res.free_growth_mm]]],
  },
  towline_load: {
    cases: r => ({ continuous_bollard_pull_t: logUniform(r, 5, 300), towing_area: pick(r, ['other', 'benign']), selected_mbl_t: logUniform(r, 10, 1500) }),
    dirs: {
      continuous_bollard_pull_t: ['+required_towline_mbl_t', '+required_bridle_leg_ulc_t', '+towline_utilisation', 'v-towline_strong_enough'],
      selected_mbl_t: ['-towline_utilisation', 'v+towline_strong_enough'],
    },
  },
  wave_number: {
    cases: r => ({ period_s: uniform(r, 2, 25), water_depth_m: logUniform(r, 1, 3000), gravity_m_s2: 9.80665 }),
    dirs: {
      period_s: ['+wavelength_m', '-wave_number_rad_per_m', '+phase_speed_m_s'],
      water_depth_m: ['+wavelength_m', '+phase_speed_m_s'],
    },
    units: [res => [[res.wavelength_m * res.wave_number_rad_per_m, 2 * Math.PI]]],
  },
  sn_fatigue_life: {
    cases: r => ({
      detail_class: pick(r, ['B1', 'C', 'D', 'E', 'F', 'F1', 'F3', 'G', 'W1']), environment: pick(r, ['air', 'seawater_cp', 'free_corrosion']),
      thickness_mm: uniform(r, 10, 80), stress_histogram: [{ stress_range_mpa: logUniform(r, 5, 300), cycles: logUniform(r, 1e2, 1e8) }, { stress_range_mpa: logUniform(r, 5, 300), cycles: logUniform(r, 1e2, 1e8) }],
      histogram_period_years: 1, design_life_years: uniform(r, 5, 50), allowable_damage: uniform(r, 0.1, 1),
    }),
    dirs: {
      thickness_mm: ['+miner_damage_over_design_life', 'v-pass_fail'],
      design_life_years: ['+miner_damage_over_design_life', 'v-pass_fail'],
      allowable_damage: ['+fatigue_life_years', 'v+pass_fail'],
      histogram_period_years: ['-miner_damage_over_design_life', 'v+pass_fail'],
    },
    scale: [{ by: { design_life_years: 2 }, expect: { miner_damage_over_design_life: 2, fatigue_life_years: 1 } }],
    paths: [
      args => ({ args: { ...args, stress_histogram: args.stress_histogram.map(b => ({ ...b, stress_range_mpa: b.stress_range_mpa * 1.2 })) }, check: (a, b) => notBelow(b.miner_damage_over_design_life, a.miner_damage_over_design_life) }),
      args => ({ args: { ...args, stress_histogram: args.stress_histogram.map(b => ({ ...b, cycles: b.cycles * 2 })) }, check: (a, b) => close(b.miner_damage_over_design_life, 2 * a.miner_damage_over_design_life) }),
    ],
  },
  weather_window: {
    cases: r => ({ hs_series_m: Array.from({ length: 8 + Math.floor(r() * 40) }, () => +uniform(r, 0.3, 4).toFixed(2)), time_step_hours: pick(r, [0.5, 1, 3, 6]), hs_limit_m: uniform(r, 0.5, 3.5), required_duration_hours: pick(r, [3, 6, 12, 24]), required_workability_pct: uniform(r, 0, 60) }),
    dirs: {
      hs_limit_m: ['+workability_pct', '+calm_hours_pct', '+longest_window_hours', 'v+operation_fits_a_window', 'v+pass_fail'],
      required_duration_hours: ['-workability_pct', 'v-operation_fits_a_window', 'v-pass_fail'],
      required_workability_pct: ['v-pass_fail'],
    },
    step: { required_duration_hours: x => x + 3 },
    paths: [
      args => ({ args: { ...args, hs_series_m: args.hs_series_m.map(h => h * 1.1) }, check: (a, b) => notAbove(b.workability_pct, a.workability_pct) && notAbove(b.calm_hours_pct, a.calm_hours_pct) }),
    ],
  },
  scatter_workability: {
    cases: r => {
      const hs = [0.5, 1.5, 2.5, 3.5];
      const tp = [5, 8, 11];
      return { Hs: hs, Tp: tp, counts: hs.map(() => tp.map(() => Math.floor(r() * 100))), limits: tp.map(() => uniform(r, 0.5, 4)) };
    },
    paths: [
      args => ({ args: { ...args, limits: args.limits.map(l => l * 1.2) }, check: (a, b) => notBelow(b.operability_pct, a.operability_pct) }),
      args => ({ args: { ...args, counts: args.counts.map(row => row.map(c => c * 3)) }, check: (a, b) => close(a.operability_pct, b.operability_pct) }),
    ],
  },
  decline_and_eur: {
    cases: r => {
      const q0 = logUniform(r, 100, 20000);
      const d = uniform(r, 0.005, 0.08);
      const model = pick(r, ['exponential', 'harmonic']);
      return { first_month: '2020-01', monthly_oil_rate_bopd: Array.from({ length: 12 + Math.floor(r() * 24) }, (_, i) => +(q0 * Math.exp(-d * i) * uniform(r, 0.97, 1.03)).toFixed(3)), model, economic_limit_bopd: q0 * uniform(r, 0.005, 0.2), max_forecast_months: 600 };
    },
    dirs: { economic_limit_bopd: ['-eur_bbl', '-remaining_bbl'] },
    paths: [
      args => ({ args: { ...args, monthly_oil_rate_bopd: args.monthly_oil_rate_bopd.map(q => q * 2), economic_limit_bopd: args.economic_limit_bopd * 2 }, check: (a, b) => close(b.eur_bbl, 2 * a.eur_bbl, 1e-6) }),
    ],
  },
  semisub_stability: {
    // Invented four-column ring semisubmersibles, no tanks or compartments (those run in the golden cases).
    cases: r => {
      const c = uniform(r, 8, 16);
      const s = uniform(r, 50, 80);
      return { pontoon: pick(r, ['ring', 'twin']), columns_m: [c, c, s, s, 36], pontoon_m: [c, 8], draft_m: uniform(r, 14, 26), weight_t: uniform(r, 15000, 25000), kg_m: uniform(r, 10, 25), lcg_m: 0 };
    },
    dirs: { kg_m: ['-intact.gm_trans_m', '-intact.gm_long_m'], draft_m: ['+intact.displacement_t', '+ballast.required_t'], weight_t: ['-ballast.required_t'] },
  },
  cash_flow_value: {
    // An investment followed by returns: the NPV falls as the rate rises and rises with every inflow.
    cases: r => ({ cash_flows: [-uniform(r, 500, 2000), ...Array.from({ length: 6 }, () => uniform(r, 100, 600))], discount_rate_percent: uniform(r, 0, 25), period: pick(r, ['annual', 'monthly']) }),
    dirs: { discount_rate_percent: ['-npv'] },
  },
  cathodic_protection_anode_design: {
    cases: r => {
      const ex = TOOLS.find(t => t.name === 'cathodic_protection_anode_design').example;
      const f = [uniform(r, 0.02, 0.5), uniform(r, 0.02, 0.5), uniform(r, 0.02, 0.5)].sort((a, b) => a - b);
      return { ...ex, surface_area_m2: logUniform(r, 100, 20000), initial_coating_breakdown_factor: f[0], mean_coating_breakdown_factor: f[1], final_coating_breakdown_factor: f[2], design_life_years: uniform(r, 5, 40), seawater_resistivity_ohm_m: uniform(r, 0.2, 1.5) };
    },
    dirs: {
      surface_area_m2: ['+number_of_anodes', '+required_total_net_anode_mass_kg'],
      design_life_years: ['+required_total_net_anode_mass_kg', '+number_of_anodes'],
      mean_current_density_ma_m2: ['+required_total_net_anode_mass_kg'],
      seawater_resistivity_ohm_m: ['+number_of_anodes'],
      anode_utilisation_factor: ['-required_total_net_anode_mass_kg'],
    },
    // The tool rounds the mass to 0.01 kg.
    scale: [{ by: { surface_area_m2: 2 }, expect: { required_total_net_anode_mass_kg: 2 }, abs: 0.02 }],
  },
};

const CALCULATION_TOOLS = TOOLS.filter(t => !LOOKUPS.has(t.name));
const MAX_CASES = 200;
const CASES = 200;

function raise(spec, input, value) {
  const step = spec.step && spec.step[input];
  if (step) return step(value);
  return value === 0 ? 0.05 : value * 1.15;
}

function verdictOf(tool, field, result) {
  const value = result[field];
  if (value === CHECK_UNITS || value === null || value === undefined) return null;
  const rule = (tool.verdicts || []).find(v => v.field === field);
  if (rule) return value === rule.pass;
  return value === true;
}

/** Runs one tool's spec; returns a list of defects as text and the number of comparisons made. */
function runSpec(tool, spec) {
  const r = seeded(425);
  const defects = [];
  let compared = 0;
  let evaluated = 0;
  for (let i = 0; i < CASES && evaluated < MAX_CASES; i += 1) {
    const args = spec.cases(r);
    const base = call(tool.name, args);
    if (base.error) continue;
    evaluated += 1;
    for (const [input, fields] of Object.entries(spec.dirs || {})) {
      if (typeof args[input] !== 'number') continue;
      const moved = call(tool.name, { ...args, [input]: raise(spec, input, args[input]) });
      if (moved.error) continue;
      for (const entry of fields) {
        const verdict = entry.startsWith('v');
        const sign = verdict ? entry[1] : entry[0];
        const field = entry.slice(verdict ? 2 : 1);
        if (verdict) {
          const before = verdictOf(tool, field, base.result);
          const after = verdictOf(tool, field, moved.result);
          if (before === null || after === null) continue;
          compared += 1;
          if (sign === '+' && before && !after) defects.push(`${input} up turned ${field} from pass to fail: ${JSON.stringify(args)}`);
          if (sign === '-' && !before && after) defects.push(`${input} up turned ${field} from fail to pass: ${JSON.stringify(args)}`);
          continue;
        }
        const a = get(base.result, field);
        const b = get(moved.result, field);
        if (typeof a !== 'number' || typeof b !== 'number') continue;
        compared += 1;
        if (sign === '+' ? !notBelow(b, a) : !notAbove(b, a)) defects.push(`${input} up moved ${field} ${a} -> ${b}: ${JSON.stringify(args)}`);
      }
    }
    for (const { by, expect: want, rel = 1e-9, abs = 0 } of spec.scale || []) {
      const scaled = { ...args };
      for (const [input, factor] of Object.entries(by)) if (typeof scaled[input] === 'number') scaled[input] *= factor;
      const moved = call(tool.name, scaled);
      if (moved.error) continue;
      for (const [field, factor] of Object.entries(want)) {
        const a = get(base.result, field);
        const b = get(moved.result, field);
        if (typeof a !== 'number') continue;
        compared += 1;
        if (!close(b, a * factor, rel) && !(Math.abs(b - a * factor) <= abs)) defects.push(`scaling ${JSON.stringify(by)} gave ${field} ${a} -> ${b}, expected x${factor}`);
      }
    }
    for (const path of spec.paths || []) {
      const { args: next, check } = path(args);
      const moved = call(tool.name, next);
      if (moved.error) continue;
      compared += 1;
      if (!check(base.result, moved.result)) defects.push(`path check failed: ${JSON.stringify(args)}`);
    }
    for (const units of spec.units || []) {
      for (const [a, b] of units(base.result)) {
        compared += 1;
        if (!close(a, b, 1e-12)) defects.push(`unit pair ${a} and ${b} differ: ${JSON.stringify(args)}`);
      }
    }
    consistency(tool, base, args, defects);
  }
  return { defects, compared, evaluated };
}

/** Rule 5: a verdict agrees with its utilisation, a withheld verdict says so, and a result has its method. */
function consistency(tool, outcome, args, defects) {
  const { result, envelope } = outcome;
  if (!envelope.method.description || !envelope.method.references.length) defects.push(`no method or reference: ${JSON.stringify(args)}`);
  const withheld = (tool.verdicts || []).some(v => result[v.field] === CHECK_UNITS || result[v.field] === null);
  if (withheld && !envelope.warnings.includes(WITHHELD_WARNING)) defects.push(`verdict withheld without its warning: ${JSON.stringify(args)}`);
  for (const [verdict, utilisation] of [['pass_fail', 'utilisation'], ['bending_pass_fail', 'bending_utilisation'], ['adequate', 'utilisation'], ['towline_strong_enough', 'towline_utilisation']]) {
    if (!(verdict in result) || typeof result[utilisation] !== 'number') continue;
    const passed = verdictOf(tool, verdict, result);
    if (passed === null) continue;
    const within = result[utilisation] <= 1 + 1e-9;
    if (passed && !within) defects.push(`${verdict} passes at ${utilisation} ${result[utilisation]}: ${JSON.stringify(args)}`);
    if (!passed && within && verdict !== 'pass_fail') defects.push(`${verdict} fails at ${utilisation} ${result[utilisation]}: ${JSON.stringify(args)}`);
  }
}

describe('MCP calculation tools: properties between the fixed examples', () => {
  test('every calculation tool has a property spec', () => {
    expect(CALCULATION_TOOLS.map(t => t.name).filter(name => !SPECS[name])).toEqual([]);
  });

  test.each(CALCULATION_TOOLS.map(t => [t.name, t]))('%s: direction, scaling, units and verdicts', (name, tool) => {
    const { defects, compared, evaluated } = runSpec(tool, SPECS[name]);
    expect(defects.slice(0, 5)).toEqual([]);
    // The draw must reach the method: a spec whose cases are all refused would prove nothing.
    expect(evaluated).toBeGreaterThanOrEqual(15);
    expect(compared).toBeGreaterThan(0);
  });

  test.each(CALCULATION_TOOLS.map(t => [t.name, t]))('%s: zero and the schema limits give a result or a refusal; beyond them a refusal', (name, tool) => {
    const problems = [];
    for (const [field, schema] of Object.entries(tool.inputSchema.properties)) {
      const types = [].concat(schema.type || []);
      if (!types.includes('number') && !types.includes('integer')) continue;
      const nudge = v => Math.max(1e-6 * Math.abs(v), 1e-9);
      const inside = [0];
      const outside = [];
      if (schema.minimum !== undefined) { inside.push(schema.minimum); outside.push(schema.minimum - nudge(schema.minimum)); }
      if (schema.exclusiveMinimum !== undefined) outside.push(schema.exclusiveMinimum);
      if (schema.maximum !== undefined) { inside.push(schema.maximum); outside.push(schema.maximum + nudge(schema.maximum)); }
      if (schema.exclusiveMaximum !== undefined) outside.push(schema.exclusiveMaximum);
      for (const value of inside) {
        const out = call(name, { ...tool.example, [field]: value });
        if (out.error && !out.error.startsWith('Input refused')) problems.push(`${field}=${value}: ${out.error}`);
      }
      for (const value of outside) {
        const out = call(name, { ...tool.example, [field]: value });
        if (!out.error) problems.push(`${field}=${value} is outside the schema but gave a result`);
      }
    }
    expect(problems).toEqual([]);
  });
});
