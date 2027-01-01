'use strict';

// The one size limit for the tools/list reply plus the server instructions, in characters.
//
// PR #421 (merge commit ebba42f, "Shorten MCP discovery and add repeatable engineering acceptance checks")
// set 48,000 characters for the tools listed then. Each tool added since brings a budget of 1,300
// characters, so a new tool edits no limit: the limit follows from the tool modules in mcp-server/tools/.
// Read by tests/js/mcp-server.test.js, tests/js/mcp-discovery.test.js and tests/mcp-acceptance/discovery.js.

const BASE_COMMIT = 'ebba42f';
const BASE_LIMIT = 48000;
const PER_ADDED_TOOL = 1300;
const RESERVE = 1000;
// Tool names at ebba42f, in that tools/list order (from mcp-server/catalog.js at that commit).
const BASE_TOOLS = Object.freeze([
  'sn_fatigue_life', 'weather_window', 'cathodic_protection_anode_design', 'decline_and_eur', 'bsee_production_lookup',
  'pipe_burst', 'submerged_pipe_weight', 'mooring_catenary', 'scatter_workability', 'stability_weight',
  'pipe_collapse', 'corrosion_capacity', 'sling_tension', 'morison_pipe_loads', 'propagating_buckle',
  'current_drag', 'tank_sloshing_period', 'wind_lcoe', 'cost_escalation_factor', 'berthing_energy',
  'bollard_pull_required', 'bsee_lease_history', 'casing_kick_tolerance', 'code_values_needed', 'cost_scope_crosscheck',
  'jtube_pull_in', 'mudmat_bearing_capacity', 'ovality_collapse', 'pile_axial_capacity_clay', 'pipe_bending_external_pressure',
  'pipe_combined_loading', 'pipe_pressure_containment_dnv', 'pipe_wall_thickness', 'seabed_pressure', 'slay_strain',
  'snapback_energy', 'thermal_growth', 'towline_load', 'wave_number',
]);

function currentToolNames() {
  return require('../../mcp-server/catalog').loadTools().map(tool => tool.name);
}

/** Tools in `names` that were not listed at ebba42f. */
function addedTools(names = currentToolNames()) {
  return names.filter(name => !BASE_TOOLS.includes(name));
}

/** 48,000 + 1,300 x (number of tools added after ebba42f). */
function listLimit(names = currentToolNames()) {
  return BASE_LIMIT + PER_ADDED_TOOL * addedTools(names).length;
}

/** 49300 -> "49,300" */
const formatCount = n => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');

module.exports = { BASE_COMMIT, BASE_LIMIT, PER_ADDED_TOOL, RESERVE, BASE_TOOLS, addedTools, listLimit, formatCount, currentToolNames };
