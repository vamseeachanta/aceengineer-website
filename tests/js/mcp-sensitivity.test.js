'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { server, TOOLS, golden, toolNamed, ROOT } = require('./mcp-tools/_helpers');
const { resultDigest } = require('../../mcp-server/digest');

// Qualitative drivers in digitalmodel #5513, docs/domains/sensitivity-map.yaml.
// Check the engineering quantity, independently of the precise wording.
const qualitative = {
  pipe_burst: /wall thickness/,
  pipe_pressure_containment_dnv: /effective wall/,
  pipe_wall_thickness: /design pressure/,
  pipe_collapse: /wall thickness/,
  ovality_collapse: /ovality/,
  propagating_buckle: /wall thickness/,
  pipe_bending_external_pressure: /bending strain/,
  pipe_combined_loading: /net internal pressure/,
  slay_strain: /bend radi/,
  corrosion_capacity: /defect depth/,
  thermal_growth: /temperature change/,
  submerged_pipe_weight: /wall thickness/,
  morison_pipe_loads: /water velocity/,
  current_drag: /current speed/,
  seabed_pressure: /water column height/,
  wave_number: /wave period/,
  tank_sloshing_period: /liquid depth/,
  mooring_catenary: /horizontal tension/,
  pile_axial_capacity_clay: /undrained shear strength/,
  berthing_energy: /approach speed/,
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
  // write_report gives its Markdown as text (simulated test, 31 Dec 2026: the JSON text doubled a 55 to 86 KB reply).
  const tool = TOOLS.find(t => t.name === name);
  if (tool.replyText) {
    expect(reply.content[0].text).toBe(tool.replyText(envelope));
    expect(reply.content[0].text).toContain(`\n${envelope.sensitivity}\n`);
  } else expect(JSON.parse(reply.content[0].text)).toEqual(envelope);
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
  ['sn_fatigue_life', 'synthetic curve', 'stress_histogram[1].stress_range_mpa', 0.88285711693, 1.06524787047, 0.767296191937],
  ['semisub_heave', 'damped', 'members[2].z_bottom_m', 1.19131703435, 1.8201987536, 0.912913152936],
  ['semisub_stability', 'flooded', 'columns_m.spacing_trans', 3.56834146554, 2.28594413152, 4.9916601734],
  ['mudmat_bearing_capacity', 'drained', 'friction_angle_deg', 13239.9756952, 9189.18802609, 19471.7988941],
  ['mudmat_bearing_capacity', 'undrained', 'width_b_m', 6850.58211286, 5954.4660762, 7762.63116808],
  ['jtube_pull_in', 'installation', 'back_tension_kn', 64.6403919257, 59.346285329, 69.9344985225],
  ['scatter_workability', 'interpolated', 'limits.Tp[1]', 1100, 1600, 1100],
  ['scatter_workability', 'interpolated', 'limits.Hs[1]', 1100, 1100, 1600],
  ['weather_window', 'persistence', 'hs_limit_m', 6, 0, 8],
  ['weather_window', 'persistence', 'required_duration_hours', 6, 6, 0],
  ['casing_kick_tolerance', 'vertical', 'pore_emw_at_bottom_ppg', 75.1408587527, 164.206422099, 5.16077326598],
  ['decline_and_eur', 'exponential', 'monthly_oil_rate_bopd[7]', 973671.970766, 772763.712487, 1228166.59841],
  ['decline_and_eur', 'harmonic', 'monthly_oil_rate_bopd[7]', 1394558.06053, 1216409.86108, 1603037.29928],
  ['cash_flow_value', 'annual', 'cash_flows[0]', 120 - 100, 120 - 90, 120 - 110],
];

function argumentsFor(name, scenario) {
  const cases = golden.cases.filter(c => c.tool === name && c.outcome).map(c => c.arguments);
  if (name === 'mudmat_bearing_capacity') return cases.find(a => a.condition === scenario);
  if (name === 'decline_and_eur') return cases.find(a => a.model === scenario);
  if (name === 'cathodic_protection_anode_design') {
    return cases.find(a => a.anode_type === (scenario === 'flush' ? 'flush_mount' : 'stand_off'));
  }
  if (scenario === 'synthetic curve') {
    const { fields, ours } = toolNamed(name).codeValues;
    const own = ours(cases[0]);
    const values = fields.filter(f => !f.when || f.when(cases[0]))
      .map(({ field, unit }) => ({ field, unit, value: own[field] }));
    return { ...cases[0], code_values: { standard: 'Example', edition: 'A', clause: 'B', values } };
  }
  return cases[0];
}

test.each(sweeps)('%s, %s example, %s changes the primary result', (name, scenario, input, base, low, high) => {
  const line = answer(name, argumentsFor(name, scenario));
  const percent = x => (100 * (x - base) / base).toLocaleString('en-US', {
    minimumFractionDigits: 2, maximumFractionDigits: 2, signDisplay: 'always',
  }) + '%';
  expect(line).toContain(`(${scenario} synthetic example, not your inputs; -10%/+10% input)`);
  expect(line).toContain(`${input} ${percent(low)}/${percent(high)}`);
  const leaders = sweeps.filter(([tool, example]) => tool === name && example === scenario);
  expect(line.match(/[+-]\d+\.\d\d%/g)).toHaveLength(2 * leaders.length);
});

// Round 2 of PR #485: a published leader must be an input this server accepts
// at every swept value. Use the pinned synthetic case, not the worked example.
const { sweeps: published } = require('../../mcp-server/data/sensitivity.json');
const sweepInputs = require('./fixtures/mcp-sensitivity-inputs.json');
const { check } = require('../../scripts/mcp/sweep_acceptance');
const leaders = Object.entries(published).flatMap(([name, { cases }]) =>
  Object.entries(cases).flatMap(([scenario, changes]) => Object.keys(changes).map(input => [name, scenario, input])));

function valueAt(target, path) {
  return path.match(/[^.[\]]+/g).reduce((node, key) => node[key], target);
}

test('the input snapshot is from the same digitalmodel revision as the lines', () => {
  expect(sweepInputs.digitalmodel_revision).toBe(require('../../mcp-server/data/sensitivity.json').digitalmodel_revision);
  expect(Object.keys(sweepInputs.cases)).toEqual(Object.keys(published));
});

test.each(leaders)('%s, %s example: the leader %s is accepted at every swept value', (name, scenario, input) => {
  const inputs = sweepInputs.cases[name][scenario];
  const base = valueAt(inputs, input);
  expect(typeof base).toBe('number');
  // The ten steps of the sweep, rounded like the sweep's input_value column.
  const perturb = [-10, -4, -3, -2, -1, 1, 2, 3, 4, 10]
    .map(step => [input, Number((base * (1 + step / 100)).toPrecision(12))]);
  expect(check([{ tool: name, case: scenario, inputs, perturb }])).toEqual([perturb.map(() => null)]);
});

test.each([
  ['weather_window', 'persistence', 'time_step_hours', /multiple of 0.5/],
  ['sn_fatigue_life', 'synthetic curve', 'code_values.values.log10_a2', /slopes do not meet/],
])('%s, %s example: %s is refused at -10%% and left out', (name, scenario, input, why) => {
  const inputs = sweepInputs.cases[name][scenario];
  const value = Number((valueAt(inputs, input) * 0.9).toPrecision(12));
  expect(check([{ tool: name, case: scenario, inputs, perturb: [[input, value]] }])[0][0]).toMatch(why);
  expect(published[name].cases[scenario]).not.toHaveProperty([input]);
});

test('the build helper refuses what the server refuses and rejects a broken mapping', () => {
  const weather = {
    hs_series_m: [1.1, 1.48, 1.2, 1.8, 1.05, 1.4, 1.1, 1.53, 1.35, 1.9],
    time_step_hours: 3, hs_limit_m: 1.5, required_duration_hours: 9, required_workability_pct: 58,
  };
  const [replies] = check([{
    tool: 'weather_window', case: 'persistence', inputs: weather,
    perturb: [['time_step_hours', 3.3], ['time_step_hours', 3.5], ['hs_limit_m', 1.65], ['hs_series_m[9]', 2.09]],
  }]);
  expect(replies[0]).toMatch(/multiple of 0.5/);
  expect(replies.slice(1)).toEqual([null, null, null]);
  expect(() => check([{ tool: 'weather_window', case: 'x', inputs: { ...weather, time_step_hours: 2.7 }, perturb: [] }]))
    .toThrow(/unperturbed case is refused/);
  expect(() => check([{ tool: 'weather_window', case: 'x', inputs: weather, perturb: [['nope[3]', 1]] }]))
    .toThrow(/No nope\[3\]/);
});

test.each([NaN, Infinity, null, true, 'about 3', [3], { value: 3 }, -0.5, 1e308])(
  'a swept value of %p is judged by the server validation, never accepted silently', value => {
    const inputs = sweepInputs.cases.weather_window.persistence;
    const [[reply]] = check([{ tool: 'weather_window', case: 'p', inputs, perturb: [['time_step_hours', value]] }]);
    expect(reply).toMatch(/^Input refused/);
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
