'use strict';

// Issue #768: each Deckhand tool states what it was checked against and its known limits, tool_details shows
// both, and a new tool without them fails here. Tools that predate #768 are listed in EVIDENCE_PENDING until their
// entries are written from their golden-case review basis; the list may only shrink.

const { loadTools } = require('../../mcp-server/catalog');
const { CHECK_KINDS, EVIDENCE_PENDING, evidenceOf, evidenceProblems } = require('../../mcp-server/evidence');
const catalogue = require('../../mcp-server/catalogue.json');
const { server } = require('./mcp-tools/_helpers');

const tools = loadTools();

test('every tool not on the pending list states checked_against and known_limits', () => {
  expect(evidenceProblems(tools)).toEqual([]);
});

test('a new tool without the two fields is refused', () => {
  const bare = { name: 'new_tool_768', compute: () => ({}) };
  expect(evidenceProblems([bare])).toEqual([
    'new_tool_768: evidence.checked_against missing (one of published example, independent code, hand calculation only)',
    'new_tool_768: evidence.known_limits missing (one line each)',
  ]);
});

test('a kind outside the three and an empty limit line are refused', () => {
  const tool = {
    name: 'new_tool_768',
    compute: () => ({}),
    evidence: { checked_against: { check_kind: 'reviewed', comparator: 'x' }, known_limits: [' '] },
  };
  expect(evidenceProblems([tool])).toEqual([
    'new_tool_768: evidence.checked_against.check_kind reviewed is not one of published example, independent code, hand calculation only',
    'new_tool_768: evidence.known_limits[0] is empty',
  ]);
});

test('a pending tool that gains its fields must leave the pending list, and the list names only tools', () => {
  const names = new Set(tools.map(t => t.name));
  for (const name of EVIDENCE_PENDING) expect(names.has(name)).toBe(true);
  const done = { name: EVIDENCE_PENDING[0], compute: () => ({}), evidence: {
    checked_against: { check_kind: 'hand calculation only', comparator: 'x' }, known_limits: ['y'],
  } };
  expect(evidenceProblems([done])).toEqual([`${done.name}: has its evidence; remove it from EVIDENCE_PENDING`]);
});

test('the three kinds are the ones issue #768 names', () => {
  expect(CHECK_KINDS).toEqual(['published example', 'independent code', 'hand calculation only']);
});

test('the catalogue entry and tool_details carry the two fields', () => {
  const { call } = server();
  for (const name of ['fault_current_point_to_point', 'slack_tank_free_surface', 'wave_number']) {
    const tool = tools.find(t => t.name === name);
    const entry = catalogue.tools.find(e => e.name === name);
    expect(entry.checked_against).toEqual(tool.evidence.checked_against);
    expect(entry.known_limits).toEqual(tool.evidence.known_limits);
    const { result } = call('tool_details', { tool: name }).structuredContent;
    expect(result.entry.checked_against).toEqual(evidenceOf(tool).checked_against);
    expect(result.entry.known_limits).toEqual(evidenceOf(tool).known_limits);
  }
  const pending = catalogue.tools.find(e => e.name === EVIDENCE_PENDING[0]);
  expect(pending.checked_against).toBeNull();
  expect(pending.known_limits).toBeNull();
});

test('the first entries say what they were checked against', () => {
  const kind = name => tools.find(t => t.name === name).evidence.checked_against.check_kind;
  expect(kind('fault_current_point_to_point')).toBe('published example');
  expect(kind('slack_tank_free_surface')).toBe('hand calculation only');
});

test('the second batch is off the pending list with the kind of its golden-case review basis', () => {
  const kinds = {
    tank_sloshing_period: 'published example',
    pipe_collapse: 'published example',
    pipe_burst: 'hand calculation only',
    current_drag: 'hand calculation only',
  };
  for (const [name, kind] of Object.entries(kinds)) {
    expect(EVIDENCE_PENDING).not.toContain(name);
    expect(tools.find(t => t.name === name).evidence.checked_against.check_kind).toBe(kind);
    expect(catalogue.tools.find(e => e.name === name).checked_against.check_kind).toBe(kind);
  }
});

test('the third batch is off the pending list with the kind of its golden-case review basis', () => {
  const kinds = {
    berthing_energy: 'hand calculation only',
    propagating_buckle: 'hand calculation only',
    riser_top_tension: 'hand calculation only',
    hole_stress_concentration: 'hand calculation only',
  };
  for (const [name, kind] of Object.entries(kinds)) {
    expect(EVIDENCE_PENDING).not.toContain(name);
    expect(tools.find(t => t.name === name).evidence.checked_against.check_kind).toBe(kind);
    expect(catalogue.tools.find(e => e.name === name).checked_against.check_kind).toBe(kind);
    expect(catalogue.tools.find(e => e.name === name).known_limits.length).toBeGreaterThan(0);
  }
});

test('berthing_energy states the one-fender bound the right way round (#774 review)', () => {
  // At fixed Cs, energy taken by the structure can only lower the demand on the fender.
  const [first] = catalogue.tools.find(e => e.name === 'berthing_energy').known_limits;
  expect(first).toMatch(/fender demand is not higher than this result/);
  expect(first).not.toMatch(/not lower than this result/);
});

test('tool_details explains when berthing energy credits hull deformation', () => {
  const { call } = server();
  const args = { displacement_t: 50000, approach_speed_m_s: 0.15, mass_coefficient: 1.7,
    eccentricity_coefficient: 0.5, fender_rated_energy_kj: 470 };
  const check = softness_coefficient => call('berthing_energy', { ...args, softness_coefficient }).structuredContent.result;
  expect(check(0.96)).toMatchObject({ berthing_energy_kj: 459, adequate: true });
  expect(check(1)).toMatchObject({ berthing_energy_kj: 478.125, adequate: false });
  const { entry } = call('tool_details', { tool: 'berthing_energy' }).structuredContent.result;
  const limits = entry.known_limits.join(' ');
  expect(limits).toMatch(/one fender absorbs the calculated energy after applying Cs/i);
  expect(limits).toMatch(/only Cs = 1 ignores hull absorption/i);
});

test('tool_details treats tug efficiency as a supplied input without a fixed size trend', () => {
  const { entry } = server().call('tool_details', { tool: 'bollard_pull_required' }).structuredContent.result;
  const limits = entry.known_limits.join(' ');
  expect(limits).toMatch(/tug efficiency is a supplied input.*tug characteristics, sea state and towing arrangement/i);
  expect(limits).not.toMatch(/falls with tug size/i);
});

test('the fourth batch is off the pending list with the kind of its golden-case review basis', () => {
  const kinds = {
    seabed_pressure: 'hand calculation only',
    mooring_catenary: 'hand calculation only',
    pipe_embedment: 'independent code',
  };
  for (const [name, kind] of Object.entries(kinds)) {
    expect(EVIDENCE_PENDING).not.toContain(name);
    expect(tools.find(t => t.name === name).evidence.checked_against.check_kind).toBe(kind);
    expect(catalogue.tools.find(e => e.name === name).checked_against.check_kind).toBe(kind);
    expect(catalogue.tools.find(e => e.name === name).known_limits.length).toBeGreaterThan(0);
  }
});

test('the fifth batch is off the pending list with the kind of its golden-case review basis', () => {
  const kinds = {
    thermal_growth: 'hand calculation only',
    sling_tension: 'hand calculation only',
    submerged_pipe_weight: 'hand calculation only',
  };
  for (const [name, kind] of Object.entries(kinds)) {
    expect(EVIDENCE_PENDING).not.toContain(name);
    expect(tools.find(t => t.name === name).evidence.checked_against.check_kind).toBe(kind);
    expect(catalogue.tools.find(e => e.name === name).checked_against.check_kind).toBe(kind);
    expect(catalogue.tools.find(e => e.name === name).known_limits.length).toBeGreaterThan(0);
  }
});

test('the sixth batch is off the pending list with the kind of its golden-case review basis', () => {
  const kinds = {
    soft_string_torque_drag: 'hand calculation only',
    mattress_restraint_spacing: 'hand calculation only',
  };
  for (const [name, kind] of Object.entries(kinds)) {
    expect(EVIDENCE_PENDING).not.toContain(name);
    expect(tools.find(t => t.name === name).evidence.checked_against.check_kind).toBe(kind);
    expect(catalogue.tools.find(e => e.name === name).checked_against.check_kind).toBe(kind);
    expect(catalogue.tools.find(e => e.name === name).known_limits.length).toBeGreaterThan(0);
  }
});

test('mudmat evidence distinguishes both sides of the depth-factor crossover', () => {
  const { call } = server();
  const { entry } = call('tool_details', { tool: 'mudmat_bearing_capacity' }).structuredContent.result;
  expect(entry.known_limits).toContainEqual(expect.stringMatching(
    /overstate capacity for 1 < D\/B' < tan\(1\).*understate it for D\/B' > tan\(1\)/,
  ));
});

test('stability evidence gives the zero default and the basis for positive resistance', () => {
  const { call } = server();
  const args = tools.find(t => t.name === 'stability_weight').example;
  const weight = inputs => call('stability_weight', inputs).structuredContent.result.required_weight_n_per_m;
  expect(weight(args)).toBe(625);
  expect(weight({ ...args, passive_resistance_n_per_m: 0 })).toBe(625);
  const { entry } = call('tool_details', { tool: 'stability_weight' }).structuredContent.result;
  expect(entry.known_limits).toContainEqual(expect.stringMatching(
    /Passive resistance R defaults to zero.*positive.*initial penetration or prior loading/i,
  ));
});

test('stability evidence allows for uplift governing even with lateral displacement', () => {
  const { call } = server();
  const { result } = call('stability_weight', {
    submerged_weight_n_per_m: 600, horizontal_peak_n_per_m: 10, lift_peak_n_per_m: 90,
    mu_soil: 0.5, gamma_sc: 1.25, passive_resistance_n_per_m: 50, passive_resistance_basis: 'prior_loading',
  }).structuredContent;
  expect(result).toMatchObject({ required_lateral_weight_n_per_m: 37.5, required_weight_n_per_m: 112.5, governing_check: 'uplift' });
  const { entry } = call('tool_details', { tool: 'stability_weight' }).structuredContent.result;
  expect(entry.known_limits).toContainEqual(expect.stringMatching(/may need less weight.*uplift/i));
});

test('the seventh batch is off the pending list with the kind of its golden-case review basis', () => {
  const kinds = {
    mudmat_bearing_capacity: 'published example',
    stability_weight: 'hand calculation only',
    towline_load: 'hand calculation only',
  };
  for (const [name, kind] of Object.entries(kinds)) {
    expect(EVIDENCE_PENDING).not.toContain(name);
    expect(tools.find(t => t.name === name).evidence.checked_against.check_kind).toBe(kind);
    expect(catalogue.tools.find(e => e.name === name).checked_against.check_kind).toBe(kind);
    expect(catalogue.tools.find(e => e.name === name).known_limits.length).toBeGreaterThan(0);
  }
});

test('the eighth batch is off the pending list with the kind of its golden-case review basis', () => {
  const kinds = {
    semisub_stability: 'hand calculation only',
    hs_persistence: 'independent code',
    sn_fatigue_life: 'hand calculation only',
  };
  for (const [name, kind] of Object.entries(kinds)) {
    expect(EVIDENCE_PENDING).not.toContain(name);
    expect(tools.find(t => t.name === name).evidence.checked_against.check_kind).toBe(kind);
    expect(catalogue.tools.find(e => e.name === name).checked_against.check_kind).toBe(kind);
    expect(catalogue.tools.find(e => e.name === name).known_limits.length).toBeGreaterThan(0);
  }
});

test('the ninth batch is off the pending list with the kind of its golden-case review basis', () => {
  const kinds = {
    pipe_bending_external_pressure: 'published example',
    weight_budget: 'hand calculation only',
    weld_preheat: 'hand calculation only',
  };
  for (const [name, kind] of Object.entries(kinds)) {
    expect(EVIDENCE_PENDING).not.toContain(name);
    expect(tools.find(t => t.name === name).evidence.checked_against.check_kind).toBe(kind);
    expect(catalogue.tools.find(e => e.name === name).checked_against.check_kind).toBe(kind);
    expect(catalogue.tools.find(e => e.name === name).known_limits.length).toBeGreaterThan(0);
  }
});

test('the tenth batch is off the pending list with the kind of its golden-case review basis', () => {
  const kinds = {
    well_path: 'published example',
    snapback_energy: 'hand calculation only',
    casing_kick_tolerance: 'hand calculation only',
  };
  for (const [name, kind] of Object.entries(kinds)) {
    expect(EVIDENCE_PENDING).not.toContain(name);
    expect(tools.find(t => t.name === name).evidence.checked_against.check_kind).toBe(kind);
    expect(catalogue.tools.find(e => e.name === name).checked_against.check_kind).toBe(kind);
    expect(catalogue.tools.find(e => e.name === name).known_limits.length).toBeGreaterThan(0);
  }
});

test('the eleventh batch is off the pending list with the kind of its golden-case review basis', () => {
  const kinds = {
    ovality_collapse: 'hand calculation only',
    bollard_pull_required: 'hand calculation only',
    cost_escalation_factor: 'hand calculation only',
  };
  for (const [name, kind] of Object.entries(kinds)) {
    expect(EVIDENCE_PENDING).not.toContain(name);
    expect(tools.find(t => t.name === name).evidence.checked_against.check_kind).toBe(kind);
    expect(catalogue.tools.find(e => e.name === name).checked_against.check_kind).toBe(kind);
    expect(catalogue.tools.find(e => e.name === name).known_limits.length).toBeGreaterThan(0);
  }
});

test('the thirty-first batch is off the pending list with the kind of its golden-case review basis', () => {
  const kinds = {
    tolerance_stackup_1d: 'hand calculation only',
    jtube_pull_in: 'hand calculation only',
    line_pressure_drop: 'hand calculation only',
  };
  for (const [name, kind] of Object.entries(kinds)) {
    expect(EVIDENCE_PENDING).not.toContain(name);
    expect(tools.find(t => t.name === name).evidence.checked_against.check_kind).toBe(kind);
    expect(catalogue.tools.find(e => e.name === name).checked_against.check_kind).toBe(kind);
    expect(catalogue.tools.find(e => e.name === name).known_limits.length).toBeGreaterThan(0);
  }
});

test('the thirteenth batch is off the pending list with the kind of its golden-case review basis', () => {
  const kinds = {
    cash_flow_value: 'hand calculation only',
    nonstructural_seismic_force: 'hand calculation only',
    semisub_heave: 'hand calculation only',
  };
  for (const [name, kind] of Object.entries(kinds)) {
    expect(EVIDENCE_PENDING).not.toContain(name);
    expect(tools.find(t => t.name === name).evidence.checked_against.check_kind).toBe(kind);
    expect(catalogue.tools.find(e => e.name === name).checked_against.check_kind).toBe(kind);
    expect(catalogue.tools.find(e => e.name === name).known_limits.length).toBeGreaterThan(0);
  }
});

test('the fourteenth batch is off the pending list with the kind of its golden-case review basis', () => {
  const kinds = {
    wind_lcoe: 'published example',
    weather_window: 'hand calculation only',
    extreme_wave_height: 'hand calculation only',
  };
  for (const [name, kind] of Object.entries(kinds)) {
    expect(EVIDENCE_PENDING).not.toContain(name);
    expect(tools.find(t => t.name === name).evidence.checked_against.check_kind).toBe(kind);
    expect(catalogue.tools.find(e => e.name === name).checked_against.check_kind).toBe(kind);
    expect(catalogue.tools.find(e => e.name === name).known_limits.length).toBeGreaterThan(0);
  }
});

test('the fifteenth batch is off the pending list with the kind of its golden-case review basis', () => {
  const kinds = {
    morison_pipe_loads: 'hand calculation only',
    pipe_combined_loading: 'hand calculation only',
    scatter_workability: 'hand calculation only',
  };
  for (const [name, kind] of Object.entries(kinds)) {
    expect(EVIDENCE_PENDING).not.toContain(name);
    expect(tools.find(t => t.name === name).evidence.checked_against.check_kind).toBe(kind);
    expect(catalogue.tools.find(e => e.name === name).checked_against.check_kind).toBe(kind);
    expect(catalogue.tools.find(e => e.name === name).known_limits.length).toBeGreaterThan(0);
  }
});

test('the sixteenth batch is off the pending list with the kind of its golden-case review basis', () => {
  const kinds = {
    arc_flash_incident_energy_lee: 'hand calculation only',
    cooling_redundancy_screen: 'hand calculation only',
    equipment_support_load_screen: 'hand calculation only',
  };
  for (const [name, kind] of Object.entries(kinds)) {
    expect(EVIDENCE_PENDING).not.toContain(name);
    expect(tools.find(t => t.name === name).evidence.checked_against.check_kind).toBe(kind);
    expect(catalogue.tools.find(e => e.name === name).checked_against.check_kind).toBe(kind);
    expect(catalogue.tools.find(e => e.name === name).known_limits.length).toBeGreaterThan(0);
  }
});

test('the seventeenth batch is off the pending list with the kind of its golden-case review basis', () => {
  const kinds = {
    microgrid_load_step_screen: 'independent code',
    package_thermal_resistance_stack: 'hand calculation only',
    package_warpage_screen: 'hand calculation only',
  };
  for (const [name, kind] of Object.entries(kinds)) {
    expect(EVIDENCE_PENDING).not.toContain(name);
    expect(tools.find(t => t.name === name).evidence.checked_against.check_kind).toBe(kind);
    expect(catalogue.tools.find(e => e.name === name).checked_against.check_kind).toBe(kind);
    expect(catalogue.tools.find(e => e.name === name).known_limits.length).toBeGreaterThan(0);
  }
});

test('the eighteenth batch is off the pending list with the kind of its golden-case review basis', () => {
  const kinds = {
    pipe_wall_thickness: 'hand calculation only',
    slay_strain: 'hand calculation only',
    tug_push_alongside: 'hand calculation only',
  };
  for (const [name, kind] of Object.entries(kinds)) {
    expect(EVIDENCE_PENDING).not.toContain(name);
    expect(tools.find(t => t.name === name).evidence.checked_against.check_kind).toBe(kind);
    expect(catalogue.tools.find(e => e.name === name).checked_against.check_kind).toBe(kind);
    expect(catalogue.tools.find(e => e.name === name).known_limits.length).toBeGreaterThan(0);
  }
});

test('the nineteenth batch is off the pending list with the kind of its golden-case review basis', () => {
  const kinds = {
    tug_rom31_bollard_pull: 'hand calculation only',
    tug_rom31_speed_thrust: 'hand calculation only',
    tug_rom31_beam_coefficients: 'hand calculation only',
  };
  for (const [name, kind] of Object.entries(kinds)) {
    expect(EVIDENCE_PENDING).not.toContain(name);
    expect(tools.find(t => t.name === name).evidence.checked_against.check_kind).toBe(kind);
    expect(catalogue.tools.find(e => e.name === name).checked_against.check_kind).toBe(kind);
    expect(catalogue.tools.find(e => e.name === name).known_limits.length).toBeGreaterThan(0);
  }
});

test('the twentieth batch is off the pending list with the kind of its golden-case review basis', () => {
  const kinds = {
    mudmat_vhm_capacity: 'independent code',
    generation_capacity_reliability: 'hand calculation only',
    critical_power_capacity_screen: 'hand calculation only',
  };
  for (const [name, kind] of Object.entries(kinds)) {
    expect(EVIDENCE_PENDING).not.toContain(name);
    expect(tools.find(t => t.name === name).evidence.checked_against.check_kind).toBe(kind);
    expect(catalogue.tools.find(e => e.name === name).checked_against.check_kind).toBe(kind);
    expect(catalogue.tools.find(e => e.name === name).known_limits.length).toBeGreaterThan(0);
  }
});

test('the twenty-first batch is off the pending list with the kind of its golden-case review basis', () => {
  const kinds = {
    box_hydro_coefficients: 'independent code',
  };
  for (const [name, kind] of Object.entries(kinds)) {
    expect(EVIDENCE_PENDING).not.toContain(name);
    expect(tools.find(t => t.name === name).evidence.checked_against.check_kind).toBe(kind);
    expect(catalogue.tools.find(e => e.name === name).checked_against.check_kind).toBe(kind);
    expect(catalogue.tools.find(e => e.name === name).known_limits.length).toBeGreaterThan(0);
  }
});

test('the twenty-second batch is off the pending list with the kind of its golden-case review basis', () => {
  const kinds = {
    pipe_pressure_containment_dnv: 'hand calculation only',
    tug_beam_coefficients: 'published example',
  };
  for (const [name, kind] of Object.entries(kinds)) {
    expect(EVIDENCE_PENDING).not.toContain(name);
    expect(tools.find(t => t.name === name).evidence.checked_against.check_kind).toBe(kind);
    expect(catalogue.tools.find(e => e.name === name).checked_against.check_kind).toBe(kind);
    expect(catalogue.tools.find(e => e.name === name).known_limits.length).toBeGreaterThan(0);
  }
});

test('the twenty-third batch is off the pending list with the kind of its golden-case review basis', () => {
  const kinds = {
    pile_axial_capacity_clay: 'independent code',
    pile_axial_capacity_sand_cpt: 'independent code',
    pile_axial_capacity_sand_icp05: 'independent code',
  };
  for (const [name, kind] of Object.entries(kinds)) {
    expect(EVIDENCE_PENDING).not.toContain(name);
    expect(tools.find(t => t.name === name).evidence.checked_against.check_kind).toBe(kind);
    expect(catalogue.tools.find(e => e.name === name).checked_against.check_kind).toBe(kind);
    expect(catalogue.tools.find(e => e.name === name).known_limits.length).toBeGreaterThan(0);
  }
});

test('the twenty-fourth batch is off the pending list with the kind of its golden-case review basis', () => {
  const kinds = {
    energy_tech_screen: 'independent code',
  };
  for (const [name, kind] of Object.entries(kinds)) {
    expect(EVIDENCE_PENDING).not.toContain(name);
    expect(tools.find(t => t.name === name).evidence.checked_against.check_kind).toBe(kind);
    expect(catalogue.tools.find(e => e.name === name).checked_against.check_kind).toBe(kind);
    expect(catalogue.tools.find(e => e.name === name).known_limits.length).toBeGreaterThan(0);
  }
});

test('the twenty-fifth batch is off the pending list with the kind of its golden-case review basis', () => {
  const kinds = {
    power_path_availability: 'independent code',
    pipeline_wall_check: 'hand calculation only',
  };
  for (const [name, kind] of Object.entries(kinds)) {
    expect(EVIDENCE_PENDING).not.toContain(name);
    expect(tools.find(t => t.name === name).evidence.checked_against.check_kind).toBe(kind);
    expect(catalogue.tools.find(e => e.name === name).checked_against.check_kind).toBe(kind);
    expect(catalogue.tools.find(e => e.name === name).known_limits.length).toBeGreaterThan(0);
  }
});

test('the twenty-sixth batch is off the pending list with the kind of its golden-case review basis', () => {
  const kinds = {
    riser_viv_screen: 'independent code',
    gas_well_flowing_bhp: 'independent code',
  };
  for (const [name, kind] of Object.entries(kinds)) {
    expect(EVIDENCE_PENDING).not.toContain(name);
    expect(tools.find(t => t.name === name).evidence.checked_against.check_kind).toBe(kind);
    expect(catalogue.tools.find(e => e.name === name).checked_against.check_kind).toBe(kind);
    expect(catalogue.tools.find(e => e.name === name).known_limits.length).toBeGreaterThan(0);
  }
});

test('the twenty-seventh batch is off the pending list with the kind of its golden-case review basis', () => {
  const kinds = {
    landing_string_screen: 'independent code',
  };
  for (const [name, kind] of Object.entries(kinds)) {
    expect(EVIDENCE_PENDING).not.toContain(name);
    expect(tools.find(t => t.name === name).evidence.checked_against.check_kind).toBe(kind);
    expect(catalogue.tools.find(e => e.name === name).checked_against.check_kind).toBe(kind);
    expect(catalogue.tools.find(e => e.name === name).known_limits.length).toBeGreaterThan(0);
  }
});

test('the twenty-eighth batch is off the pending list with the kind of its golden-case review basis', () => {
  const kinds = {
    cathodic_protection_anode_design: 'independent code',
    decline_and_eur: 'independent code',
  };
  for (const [name, kind] of Object.entries(kinds)) {
    expect(EVIDENCE_PENDING).not.toContain(name);
    expect(tools.find(t => t.name === name).evidence.checked_against.check_kind).toBe(kind);
    expect(catalogue.tools.find(e => e.name === name).checked_against.check_kind).toBe(kind);
    expect(catalogue.tools.find(e => e.name === name).known_limits.length).toBeGreaterThan(0);
  }
});

test('the twenty-ninth batch is off the pending list with the kind of its golden-case review basis', () => {
  const kinds = {
    suction_caisson_installation: 'hand calculation only',
    static_dynamic_joint_rotation: 'independent code',
  };
  for (const [name, kind] of Object.entries(kinds)) {
    expect(EVIDENCE_PENDING).not.toContain(name);
    expect(tools.find(t => t.name === name).evidence.checked_against.check_kind).toBe(kind);
    expect(catalogue.tools.find(e => e.name === name).checked_against.check_kind).toBe(kind);
    expect(catalogue.tools.find(e => e.name === name).known_limits.length).toBeGreaterThan(0);
  }
});

test('the thirtieth batch is off the pending list with the kind of its golden-case review basis', () => {
  const kinds = {
    fatigue_margin_screen: 'hand calculation only',
    pile_axial_load_displacement: 'hand calculation only',
    production_profile: 'hand calculation only',
  };
  for (const [name, kind] of Object.entries(kinds)) {
    expect(EVIDENCE_PENDING).not.toContain(name);
    expect(tools.find(t => t.name === name).evidence.checked_against.check_kind).toBe(kind);
    expect(catalogue.tools.find(e => e.name === name).checked_against.check_kind).toBe(kind);
    expect(catalogue.tools.find(e => e.name === name).known_limits.length).toBeGreaterThan(0);
  }
});

test('the thirty-first batch is off the pending list with the kind of its golden-case review basis', () => {
  const kinds = {
    lateral_pile_response: 'hand calculation only',
    cad_feature_feasibility_check: 'hand calculation only',
    asset_class_value_anchor: 'hand calculation only',
  };
  for (const [name, kind] of Object.entries(kinds)) {
    expect(EVIDENCE_PENDING).not.toContain(name);
    expect(tools.find(t => t.name === name).evidence.checked_against.check_kind).toBe(kind);
    expect(catalogue.tools.find(e => e.name === name).checked_against.check_kind).toBe(kind);
    expect(catalogue.tools.find(e => e.name === name).known_limits.length).toBeGreaterThan(0);
  }
});
