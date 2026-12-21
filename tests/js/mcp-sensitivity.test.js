'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { server, TOOLS, golden, ROOT } = require('./mcp-tools/_helpers');
const { argumentsFor } = require('./mcp-tools/check-sensitivity');
const { resultDigest } = require('../../mcp-server/digest');

// Qualitative drivers in digitalmodel #5513, docs/domains/sensitivity-map.yaml.
// Check the engineering quantity, independently of the precise wording.
const qualitative = {
  pipe_burst: /wall thickness relative to outside diameter/,
  pipe_pressure_containment_dnv: /effective wall thickness after tolerance and corrosion/,
  pipe_wall_thickness: /design pressure/,
  pipe_collapse: /wall thickness relative to outside diameter/,
  ovality_collapse: /ovality/,
  propagating_buckle: /wall thickness relative to outside diameter/,
  pipe_bending_external_pressure: /bending strain and net external pressure/,
  pipe_combined_loading: /net internal pressure relative to burst and absolute effective tension relative to yield/,
  slay_strain: /bend radi/,
  corrosion_capacity: /defect depth relative to wall thickness/,
  thermal_growth: /temperature change/,
  submerged_pipe_weight: /wall thickness at fixed outside diameter/,
  morison_pipe_loads: /water velocity for drag and acceleration for inertia/,
  current_drag: /current speed/,
  seabed_pressure: /water column height/,
  wave_number: /wave period/,
  tank_sloshing_period: /liquid depth relative to tank diameter/,
  mooring_catenary: /horizontal tension relative to submerged weight per length/,
  pile_axial_capacity_clay: /undrained shear strength/,
  berthing_energy: /normal approach speed/,
  bollard_pull_required: /tug efficiency/,
  towline_load: /continuous bollard pull/,
  snapback_energy: /line load/,
  sling_tension: /angle from vertical/,
  cost_escalation_factor: /base and target years/,
  cost_scope_crosscheck: /development type/,
  wind_lcoe: /net annual energy/,
};

function answer(name, args) {
  const reply = server().call(name, args);
  expect(reply.isError).toBe(false);
  const envelope = reply.structuredContent;
  expect(JSON.parse(reply.content[0].text)).toEqual(envelope);
  expect(envelope.review.digest).toBe(resultDigest(envelope));
  expect(envelope.sensitivity).toMatch(/^Sensitivity: [^\r\n]+$/);
  return envelope.sensitivity;
}

test.each(TOOLS)('$name carries one sensitivity line in both reply forms', tool => {
  const { name } = tool;
  const line = answer(name, golden.cases.find(c => c.tool === name && c.outcome).arguments);
  if (qualitative[name]) {
    const prefix = `Sensitivity: based on past experience for ${tool.catalog.label.text}, `;
    expect(line.startsWith(prefix)).toBe(true);
    expect(line.slice(prefix.length)).toMatch(qualitative[name]);
    expect(line).toContain('not established');
    expect(line).not.toContain('%');
  } else if (sweeps.some(([toolName]) => name === toolName)) {
    expect(line).toContain('example');
    expect(line).toContain('-10%/+10%');
  } else {
    expect(line).toBe('Sensitivity: not established.');
  }
});

// Independent reference: digitalmodel #5517 (82404f916), docs/domains/sensitivity/*.csv.
// Use raw baseline and result columns, not the reported percentage changes.
// For the scatter and weather examples the common denominator cancels, so use
// counts of operable observations. The three discounted inflows each equal 40.
const sweeps = [
  ['stability_weight', 'lateral', 'gamma_sc', 1.14285714286, 1.28617363344, 1.02827763496],
  ['cathodic_protection_anode_design', 'stand-off', 'design_driving_voltage_v', 137, 152, 124],
  ['cathodic_protection_anode_design', 'flush', 'design_driving_voltage_v', 195, 217, 178],
  ['sn_fatigue_life', 'library', 'stress_histogram[2].stress_range_mpa', 0.481646824755, 0.543852017608, 0.411481231951],
  ['sn_fatigue_life', 'synthetic curve', 'log10_a2', 0.88285711693, 0.0448670058924, 1.66310119288],
  ['semisub_heave', 'damped', 'members[2].z_bottom_m', 1.19131703435, 1.8201987536, 0.912913152936],
  ['semisub_stability', 'flooded', 'columns_m.spacing_trans', 3.56834146554, 2.28594413152, 4.9916601734],
  ['mudmat_bearing_capacity', 'drained', 'friction_angle_deg', 13239.9756952, 9189.18802609, 19471.7988941],
  ['mudmat_bearing_capacity', 'undrained', 'width_b_m', 6850.58211286, 5954.4660762, 7762.63116808],
  ['jtube_pull_in', 'installation', 'back_tension_kn', 64.6403919257, 59.346285329, 69.9344985225],
  ['scatter_workability', 'interpolated', 'limits.Tp[1]', 1100, 1600, 1100],
  ['scatter_workability', 'interpolated', 'limits.Hs[1]', 1100, 1100, 1600],
  ['weather_window', 'persistence', 'time_step_hours', 6, 0, 6],
  ['weather_window', 'persistence', 'hs_limit_m', 6, 0, 8],
  ['weather_window', 'persistence', 'required_duration_hours', 6, 6, 0],
  ['casing_kick_tolerance', 'vertical', 'pore_emw_at_bottom_ppg', 75.1408587527, 164.206422099, 5.16077326598],
  ['decline_and_eur', 'exponential', 'monthly_oil_rate_bopd[7]', 973671.970766, 772763.712487, 1228166.59841],
  ['decline_and_eur', 'harmonic', 'monthly_oil_rate_bopd[7]', 1394558.06053, 1216409.86108, 1603037.29928],
  ['cash_flow_value', 'annual', 'cash_flows[0]', 120 - 100, 120 - 90, 120 - 110],
];

// Primary result labels from the #5517 summary table, without the unit suffix.
const metrics = {
  stability_weight: 'Supplied / required weight',
  cathodic_protection_anode_design: 'Anode count',
  sn_fatigue_life: 'Life factor',
  semisub_heave: 'Peak heave RAO',
  semisub_stability: 'Damaged GM',
  mudmat_bearing_capacity: 'Vertical capacity',
  jtube_pull_in: 'Top tension',
  scatter_workability: 'Operable share',
  weather_window: 'Usable time',
  casing_kick_tolerance: 'Influx volume',
  decline_and_eur: 'Recovery',
  cash_flow_value: 'NPV',
};

test.each(sweeps)('%s, %s example, %s changes the primary result', (name, scenario, input, base, low, high) => {
  const line = answer(name, argumentsFor(name, scenario));
  const percent = x => (100 * (x - base) / base).toLocaleString('en-US', {
    minimumFractionDigits: 2, maximumFractionDigits: 2, signDisplay: 'always',
  }) + '%';
  const prefix = `Sensitivity: ${metrics[name]} change (${scenario} example, -10%/+10% input) — `;
  expect(line.startsWith(prefix)).toBe(true);
  expect(line.endsWith('.')).toBe(true);
  const pairs = line.slice(prefix.length, -1).split(', ');
  expect(pairs).toContain(`${input} ${percent(low)}/${percent(high)}`);
  const leaders = sweeps.filter(([tool, example]) => tool === name && example === scenario);
  expect(pairs).toHaveLength(leaders.length);
  expect(line.match(/[+-]\d+\.\d\d%/g)).toHaveLength(2 * leaders.length);
});

test('a refused call has no sensitivity claim', () => {
  const reply = server().call('pipe_burst', {});
  expect(reply.isError).toBe(true);
  expect(reply.content[0].text).not.toContain('Sensitivity:');
});

test('the documented examples match the sensitivity lines in successful replies', () => {
  const doc = fs.readFileSync(path.join(ROOT, 'docs/mcp/SENSITIVITY.md'), 'utf8');
  for (const name of ['pipe_burst', 'cash_flow_value']) {
    expect(doc).toContain(`> ${answer(name, argumentsFor(name))}`);
  }
});
