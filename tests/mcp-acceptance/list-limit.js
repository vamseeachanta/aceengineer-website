'use strict';

// The one size rule for the tools/list reply plus the server instructions, in characters.
//
// 1. Each tool: its entry in tools/list (the JSON of { name, title, description, inputSchema, annotations })
//    stays within PER_TOOL_LIMIT. A tool is judged by its own size, never by what the other tools use.
// 2. A tool that was above PER_TOOL_LIMIT when this rule began is named in EXCEPTIONS with its size then.
//    It may not grow. When it shrinks, lower its number; at or below PER_TOOL_LIMIT, delete its line. The
//    list only shrinks: no name is added.
// 3. The whole reply: at most the sum of the per-tool limits (EXCEPTIONS size or PER_TOOL_LIMIT), one
//    separator per tool, and FIXED_ALLOWANCE for the JSON-RPC wrapper, protocol metadata and server
//    instructions. A new tool within its own limit therefore always passes, and the reply grows by at
//    most PER_TOOL_LIMIT + 1 per added tool.
// Read by tests/js/mcp-server.test.js, tests/js/mcp-discovery.test.js and tests/mcp-acceptance/discovery.js.

const PER_TOOL_LIMIT = 1300;
const FIXED_ALLOWANCE = 1500;
// Tools above PER_TOOL_LIMIT on main at 31 Dec 2026, with their entry size then (characters). Shrink only.
const EXCEPTIONS = Object.freeze({
  fire_water_demand: 3290,
  cathodic_protection_anode_design: 2872,
  barge_longitudinal_strength: 2625,
  cost_scope_crosscheck: 2461,
  jtube_pull_in: 2427,
  pipe_wall_thickness: 2379,
  hull_resistance_holtrop: 2050,
  riser_viv_screen: 1948,
  fatigue_margin_screen: 1919,
  soft_string_torque_drag: 1915,
  sn_fatigue_life: 1910,
  pipe_pressure_containment_dnv: 1886,
  tug_beam_coefficients: 1822,
  campaign_weather_downtime: 1758,
  weight_budget: 1669,
  bollard_pull_required: 1655,
  casing_kick_tolerance: 1655,
  mudmat_bearing_capacity: 1653,
  equipment_support_load_screen: 1608,
  slack_tank_free_surface: 1562,
  buried_pipe_cover_screen: 1560,
  cooling_redundancy_screen: 1456,
  riser_top_tension: 1449,
  pile_axial_capacity_sand_icp05: 1433,
  slay_strain: 1427,
  tug_rom31_beam_coefficients: 1399,
  asset_class_value_anchor: 1389,
  pipe_bending_external_pressure: 1380,
  mudmat_vhm_capacity: 1348,
  pipeline_wall_check: 1337,
  lateral_pile_response: 1326,
  static_dynamic_joint_rotation: 1313,
  critical_power_capacity_screen: 1307,
});
// Tool names at ebba42f (PR #421), in that tools/list order. tools/list keeps this order; later tools follow.
const BASE_COMMIT = 'ebba42f';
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

/** 49300 -> "49,300" */
const formatCount = n => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');

/** Characters of one tools/list entry. */
const entrySize = entry => JSON.stringify(entry).length;

/** The limit of one tool: its EXCEPTIONS size, or PER_TOOL_LIMIT. */
const toolLimit = name => (Object.hasOwn(EXCEPTIONS, name) ? EXCEPTIONS[name] : PER_TOOL_LIMIT);

/** Limit of tools/list plus instructions: sum of the per-tool limits + one separator per tool + FIXED_ALLOWANCE. */
function listLimit(names) {
  return names.reduce((sum, name) => sum + toolLimit(name) + 1, FIXED_ALLOWANCE);
}

// Where the characters of an entry go, so that a failure says what to shorten.
function largestParts(entry) {
  const parts = [['description', JSON.stringify(entry.description || '').length]];
  const labels = [];
  (function walk(node, key) {
    if (!node || typeof node !== 'object') return;
    for (const [k, v] of Object.entries(node)) {
      if ((k === 'title' || k === 'description') && typeof v === 'string') labels.push([key, v.length]);
      else walk(v, k === 'properties' || k === 'items' || k === '$defs' ? key : `${key}.${k}`.replace(/^\./, ''));
    }
  })(entry.inputSchema, '');
  const titleChars = labels.reduce((s, [, n]) => s + n, 0);
  parts.push(['field titles', titleChars], ['inputSchema rules and names', entrySize(entry.inputSchema) - titleChars]);
  const longest = labels.sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, n]) => `${k} (${n})`).join(', ');
  return parts.sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${formatCount(n)}`).join(', ')
    + (longest ? `; longest field titles: ${longest}` : '');
}

/** One message per tool entry that breaks rule 1 or 2; [] when all pass. */
function toolProblems(entries) {
  const problems = [];
  for (const entry of entries) {
    const size = entrySize(entry);
    const limit = toolLimit(entry.name);
    const excepted = Object.hasOwn(EXCEPTIONS, entry.name);
    if (size > limit) {
      problems.push(`${entry.name} uses ${formatCount(size)} characters in tools/list, above its ${excepted ? 'recorded size' : 'limit'} `
        + `of ${formatCount(limit)}: shorten it by ${formatCount(size - limit)}. Largest parts: ${largestParts(entry)}. `
        + 'Shorten listDescription, drop words a field title repeats from the description or the server instructions, '
        + 'or share identical field rules with a $anchor; keep every unit, range, stated default, warning and edition.');
    } else if (excepted && size <= PER_TOOL_LIMIT) {
      problems.push(`${entry.name} is now ${formatCount(size)} characters, within ${formatCount(PER_TOOL_LIMIT)}: `
        + 'delete its line from EXCEPTIONS in tests/mcp-acceptance/list-limit.js.');
    } else if (excepted && size < limit) {
      problems.push(`${entry.name} shrank to ${formatCount(size)} characters: lower its EXCEPTIONS size from `
        + `${formatCount(limit)} to ${formatCount(size)} in tests/mcp-acceptance/list-limit.js.`);
    }
  }
  const names = new Set(entries.map(e => e.name));
  for (const name of Object.keys(EXCEPTIONS)) {
    if (!names.has(name)) problems.push(`${name} is in EXCEPTIONS but not in tools/list: delete its line.`);
  }
  return problems;
}

/** Message when tools/list plus instructions break rule 3, else ''. */
function totalProblem(entries, total, label = 'tools/list plus instructions') {
  const limit = listLimit(entries.map(e => e.name));
  if (total <= limit) return '';
  const fixed = total - entries.reduce((s, e) => s + entrySize(e) + 1, 0);
  return `${label} uses ${formatCount(total)} of ${formatCount(limit)} characters. The tool entries are within their limits only if `
    + `rule 1 passes; the wrapper, protocol metadata and instructions use ${formatCount(fixed)} of ${formatCount(FIXED_ALLOWANCE)}.`;
}

module.exports = {
  PER_TOOL_LIMIT, FIXED_ALLOWANCE, EXCEPTIONS, BASE_COMMIT, BASE_TOOLS,
  formatCount, entrySize, toolLimit, listLimit, toolProblems, totalProblem,
};
