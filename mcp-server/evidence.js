'use strict';

// Issue #768: what each Deckhand tool was checked against and where it is known to be weak.
//
// A tool module exports
//
//   evidence: {
//     checked_against: { check_kind, comparator },  // check_kind: one of CHECK_KINDS; comparator: what it was compared with, and its locator
//     known_limits: ['...'],              // one line each, with the direction of the error where it is known
//   }
//
// The entries come from the review basis of the tool's golden case and the open
// correctness issues in digitalmodel. A tool checked only by hand calculation says so. The catalogue entry and
// tool_details carry both fields; the tools/list description does not, so the listed size does not grow.
//
// EVIDENCE_PENDING names the tools that predate #768 and have no entry yet. It may only shrink: a tool on it that
// gains its evidence is refused until it is removed, and a tool that is not on it must have the evidence.

const CHECK_KINDS = ['published example', 'independent code', 'hand calculation only'];

const EVIDENCE_PENDING = [
  'arc_flash_incident_energy_lee',
  'asset_class_value_anchor',
  'berthing_energy',
  'bollard_pull_required',
  'box_hydro_coefficients',
  'bsee_lease_history',
  'bsee_production_lookup',
  'buried_pipe_cover_screen',
  'cad_feature_feasibility_check',
  'cash_flow_value',
  'casing_kick_tolerance',
  'cathodic_protection_anode_design',
  'code_values_needed',
  'cooling_redundancy_screen',
  'corrosion_capacity',
  'cost_escalation_factor',
  'cost_scope_crosscheck',
  'critical_power_capacity_screen',
  'current_drag',
  'deckhand_status',
  'decline_and_eur',
  'energy_tech_screen',
  'equipment_support_load_screen',
  'extreme_wave_height',
  'fatigue_margin_screen',
  'find_tool',
  'gas_well_flowing_bhp',
  'generation_capacity_reliability',
  'hole_stress_concentration',
  'hs_persistence',
  'hull_resistance_holtrop',
  'jtube_pull_in',
  'landing_string_screen',
  'lateral_pile_response',
  'line_pressure_drop',
  'mattress_restraint_spacing',
  'microgrid_load_step_screen',
  'mooring_catenary',
  'morison_pipe_loads',
  'mudmat_bearing_capacity',
  'mudmat_vhm_capacity',
  'nonstructural_seismic_force',
  'ovality_collapse',
  'package_thermal_resistance_stack',
  'package_warpage_screen',
  'pile_axial_capacity_clay',
  'pile_axial_capacity_sand_cpt',
  'pile_axial_capacity_sand_icp05',
  'pile_axial_load_displacement',
  'pipe_bending_external_pressure',
  'pipe_burst',
  'pipe_collapse',
  'pipe_combined_loading',
  'pipe_embedment',
  'pipe_pressure_containment_dnv',
  'pipe_wall_thickness',
  'pipeline_wall_check',
  'power_path_availability',
  'production_profile',
  'propagating_buckle',
  'riser_top_tension',
  'riser_viv_screen',
  'scatter_workability',
  'seabed_pressure',
  'semisub_heave',
  'semisub_stability',
  'slay_strain',
  'sling_tension',
  'sn_fatigue_life',
  'snapback_energy',
  'soft_string_torque_drag',
  'spudcan_clay_crust_punch_through',
  'spudcan_punch_through',
  'spudcan_stiff_over_soft_zheng_2016',
  'stability_weight',
  'static_dynamic_joint_rotation',
  'stress_joint_profile',
  'submerged_pipe_weight',
  'suction_caisson_installation',
  'tank_sloshing_period',
  'thermal_growth',
  'tolerance_stackup_1d',
  'tool_details',
  'towline_load',
  'ttr_static_screen',
  'tug_beam_coefficients',
  'tug_push_alongside',
  'tug_rom31_beam_coefficients',
  'tug_rom31_bollard_pull',
  'tug_rom31_speed_thrust',
  'weather_window',
  'weight_budget',
  'weld_preheat',
  'well_path',
  'wind_lcoe',
  'write_report',
];

const PENDING = new Set(EVIDENCE_PENDING);

const isText = value => typeof value === 'string' && value.trim().length > 0;

/** The two fields of a tool as the catalogue publishes them; null for a field the tool does not state. */
function evidenceOf(tool) {
  const evidence = (tool && tool.evidence) || {};
  return {
    checked_against: evidence.checked_against || null,
    known_limits: evidence.known_limits || null,
  };
}

/** Problems of the tools' evidence fields; an empty list when every tool meets the rule above. */
function evidenceProblems(tools) {
  const problems = [];
  for (const tool of tools) {
    const { checked_against: checked, known_limits: limits } = evidenceOf(tool);
    if (PENDING.has(tool.name)) {
      if (checked || limits) problems.push(`${tool.name}: has its evidence; remove it from EVIDENCE_PENDING`);
      continue;
    }
    if (!checked) {
      problems.push(`${tool.name}: evidence.checked_against missing (one of ${CHECK_KINDS.join(', ')})`);
    } else {
      if (!CHECK_KINDS.includes(checked.check_kind)) {
        problems.push(`${tool.name}: evidence.checked_against.check_kind ${checked.check_kind} is not one of ${CHECK_KINDS.join(', ')}`);
      }
      if (!isText(checked.comparator)) problems.push(`${tool.name}: evidence.checked_against.comparator is empty`);
    }
    if (!Array.isArray(limits) || !limits.length) {
      problems.push(`${tool.name}: evidence.known_limits missing (one line each)`);
    } else {
      limits.forEach((line, i) => { if (!isText(line)) problems.push(`${tool.name}: evidence.known_limits[${i}] is empty`); });
    }
  }
  return problems;
}

module.exports = { CHECK_KINDS, EVIDENCE_PENDING, evidenceOf, evidenceProblems };
