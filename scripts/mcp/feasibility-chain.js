#!/usr/bin/env node
'use strict';
// One floating-platform feasibility chain through the MCP server's tools/call,
// in-process (the same handler that serves /api/mcp). ALL INPUTS ARE INVENTED.
// Prints each call, its main result, and every value carried by hand from one
// reply into a later call (docs/mcp/FEASIBILITY.md, PRO-138).
//
//   node scripts/mcp/feasibility-chain.js [--json]

const { createHandler } = require('../../mcp-server/server');

const handle = createHandler({ env: {} });
let id = 0;
function call(name, args) {
  id += 1;
  const reply = JSON.parse(handle({
    method: 'POST',
    headers: { 'content-type': 'application/json', 'mcp-protocol-version': '2025-11-25' },
    body: JSON.stringify({ jsonrpc: '2.0', id, method: 'tools/call', params: { name, arguments: args } }),
  }).body);
  const result = reply.result || {};
  if (result.isError || !result.structuredContent) {
    const text = (result.content || [{}])[0].text || JSON.stringify(reply.error);
    throw new Error(`${name} refused: ${text}`);
  }
  return result.structuredContent;
}

function runChain() {
  const steps = [];
  const handCopies = [];
  function step(stage, name, args, pick) {
    const out = call(name, args);
    const shown = pick(out.result || out);
    steps.push({ stage, tool: name, result: shown });
    return out.result || out;
  }
  function carry(value, from, to, note) {
    handCopies.push({ value, from, to, note });
    return value;
  }

  // Invented site and platform.
  const WATER_DEPTH_M = 1200;
  const FAIRLEAD_DEPTH_M = 20;
  const CURRENT_M_S = 1.0;
  const HS_LIMIT_M = 2.5;

  // 1. Site data
  const wave = step('site', 'wave_number', { period_s: 12, water_depth_m: WATER_DEPTH_M },
    r => ({ wavelength_m: r.wavelength_m, depth_regime: r.depth_regime }));
  const seabed = step('site', 'seabed_pressure', { density_kg_m3: 1025, height_m: WATER_DEPTH_M, gravity_m_s2: 9.80665, surface_pressure_pa: 0 },
    r => ({ seabed_pressure_mpa: r.seabed_pressure_mpa }));
  const scatter = step('site', 'scatter_workability', {
    Hs: [1, 2, 3, 4, 5], Tp: [6, 8, 10, 12],
    counts: [[40, 60, 30, 10], [20, 80, 60, 20], [5, 40, 50, 25], [0, 10, 30, 20], [0, 2, 10, 12]],
    limits: HS_LIMIT_M,
  }, r => ({ operability_pct: r.operability_pct }));

  // 2. Hull motions: no tool.
  // 3. Mooring: one line, horizontal tension supplied by hand (no system tool).
  const mooring = step('mooring', 'mooring_catenary', {
    horizontal_tension_kn: 1200,
    height_m: carry(WATER_DEPTH_M - FAIRLEAD_DEPTH_M, 'site water depth (input of wave_number) minus fairlead depth', 'mooring_catenary.height_m', 'no tool returns the rise; typed by hand'),
    length_m: 2400,
    submerged_weight_kg_per_m: 140,
  }, r => ({ fairlead_tension_kn: r.fairlead_tension_kn, horizontal_distance_m: r.horizontal_distance_m, grounded_length_m: r.grounded_length_m }));

  // 4. Risers: current drag, burst and collapse of a riser pipe; collapse compared with seabed pressure by hand.
  step('risers', 'current_drag', { current_speed_m_s: CURRENT_M_S, diameter_m: 0.6, drag_coefficient: 1.0 },
    r => ({ drag_n_per_m: r.drag_n_per_m }));
  step('risers', 'pipe_burst', { outside_diameter_m: 0.2731, wall_thickness_m: 0.0254, smys_mpa: 448, smts_mpa: 531 },
    r => ({ burst_pressure_mpa: r.burst_pressure_mpa }));
  const collapse = step('risers', 'pipe_collapse', { outside_diameter_m: 0.2731, wall_thickness_m: 0.0254, smys_mpa: 448, youngs_modulus_mpa: 207000, poisson_ratio: 0.3 },
    r => ({ collapse_pressure_mpa: r.collapse_pressure_mpa }));
  carry(seabed.seabed_pressure_mpa, 'seabed_pressure.seabed_pressure_mpa', 'comparison with pipe_collapse.collapse_pressure_mpa', 'no tool takes both; the external pressure is compared by hand');

  // 5. Stability and 6. weight: no tool.
  // 7. Installation weather and tow
  const ww = step('installation', 'weather_window', {
    hs_series_m: [1.2, 1.5, 2.1, 2.8, 2.4, 1.9, 1.4, 1.1, 1.0, 1.3, 1.7, 2.2, 2.9, 3.1, 2.6, 1.8, 1.2, 0.9, 1.0, 1.4],
    time_step_hours: 6, hs_limit_m: carry(HS_LIMIT_M, 'the Hs limit given to scatter_workability', 'weather_window.hs_limit_m', 'the same limit typed again'), required_duration_hours: 24,
  }, r => ({ workability_pct: r.workability_pct, number_of_windows_long_enough: r.number_of_windows_long_enough }));
  const bp = step('installation', 'bollard_pull_required', {
    wind_parts: [{ area_m2: 2500, shape_coefficient: 1.0, height_coefficient: 1.0 }],
    wind_speed_m_s: 20, current_speed_m_s: carry(CURRENT_M_S, 'the site current given to current_drag', 'bollard_pull_required.current_speed_m_s', 'the same current typed again'), bow_area_m2: 1800, drag_coefficient: 1.0,
    beam_m: 90, hs_m: 2.0, reflection_coefficient: 0.88, tug_efficiency: 0.75,
  }, r => ({ required_bollard_pull_tf: r.required_bollard_pull_tf }));
  const bpValue = bp.required_bollard_pull_tf;
  step('installation', 'towline_load', {
    continuous_bollard_pull_t: carry(Math.ceil(bpValue), 'bollard_pull_required (rounded up to a whole tug)', 'towline_load.continuous_bollard_pull_t', 'the tug pull is chosen by hand from the requirement'),
    towing_area: 'other',
  }, r => ({ required_towline_mbl_t: r.required_towline_mbl_t }));
  step('installation', 'sling_tension', { load_kn: 2000, angle_from_vertical_deg: 30 }, r => ({ tension_per_leg_kn: r.tension_per_leg_kn }));

  // 8. Cost
  const cost = step('cost', 'cost_scope_crosscheck', {
    development_type: 'new_host_semi',
    water_depth_m: carry(WATER_DEPTH_M, 'site water depth', 'cost_scope_crosscheck.water_depth_m', 'recorded only'),
    quantities: { wells: 12, risers: 14, host_tonnes: carry(40000, 'an invented weight; no weight tool', 'cost_scope_crosscheck.quantities.host_tonnes', 'typed by hand') },
  }, r => ({ with_range: r.summary.with_range, no_reference_range: r.summary.no_reference_range }));
  step('cost', 'cost_escalation_factor', { amount_usd: 1500000000, base_year: 2020, target_year: 2026 },
    r => ({ factor: r.factor, amount_usd: r.amount_usd }));

  // 9. Schedule: no tool.
  // 10. Field economics: decline only; no NPV tool.
  step('economics', 'decline_and_eur', {
    first_month: '2025-01',
    monthly_oil_rate_bopd: [42000, 41000, 39500, 38600, 37400, 36500, 35300, 34600, 33500, 32700, 31800, 31000],
    model: 'exponential', economic_limit_bopd: 2000, max_forecast_months: 360,
  }, r => ({ eur_bbl: r.eur_bbl, nominal_decline_di_per_year: r.nominal_decline_di_per_year }));
  carry('eur_bbl and the escalated amount_usd', 'decline_and_eur and cost_escalation_factor', 'an NPV', 'no economics tool: the values leave the server');
  return { steps, handCopies };
}

module.exports = { runChain };

if (require.main === module) {
  const { steps, handCopies } = runChain();
  if (process.argv.includes('--json')) {
    console.log(JSON.stringify({ steps, hand_copies: handCopies }, null, 1));
  } else {
    for (const s of steps) console.log(`${s.stage.padEnd(13)} ${s.tool.padEnd(24)} ${JSON.stringify(s.result)}`);
    console.log('\nvalues carried by hand:');
    for (const h of handCopies) console.log(`- ${h.value} from ${h.from} into ${h.to} (${h.note})`);
  }
}
