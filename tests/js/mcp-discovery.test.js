'use strict';

const { createHandler, TOOLS } = require('../../mcp-server/server');
const { discover, fields } = require('../mcp-acceptance/discovery');
// Captured from the tools/list reply on main at d63432a; semisub_heave added with its tool (PRO-147). No Git history needed in CI.
const main = require('./fixtures/mcp-discovery.json');
const { tools } = discover(createHandler, false);

test('both protocols publish the same tools in the same order as main', () => {
  expect(discover(createHandler, true).tools).toEqual(tools);
  expect(tools.map(t => t.name)).toEqual(Object.keys(main));
});

test.each(tools)('$name keeps every field, unit, constraint and default from main', tool => {
  expect(fields(tool.inputSchema)).toStrictEqual(main[tool.name]);

  // Also check the entire field label against the validator, including shared definitions.
  const validator = TOOLS.find(t => t.name === tool.name).inputSchema;
  expect(fields(tool.inputSchema, { includeLabels: true })).toStrictEqual(fields(validator, { includeLabels: true }));
});

// These instructions and limits on main live in prose, outside JSON Schema's numeric bounds.
const guidance = {
  sn_fatigue_life: ['DNV-RP-C203', 'Miner', '25 mm', 'No tubular joints or low-cycle fatigue', 'code_values_needed', 'ksi × 6.895', '1/DFF'],
  weather_window: ['300 Hs points at fixed steps', 'Never trim, resample or fill', 'forecast margin', 'contingency', 'runs ≥ job duration'],
  cathodic_protection_anode_design: ['DNV-RP-B401', 'ambient seawater', 'breakdown 1 if bare', 'both flanges and bolts', 'No strength or leak check', 'code_values_needed'],
  semisub_stability: ['Four-column semisub', 'ballast with a tank out', 'flooded heel', 'Weights exclude ballast', 'x0 x1 y0 y1 z0 z1', 'length, width, x and y spacing, top'],
  cash_flow_value: ['NPV, IRR and payback', 'no IRR if none or several', 'not investment advice', 'first at time 0'],
  decline_and_eur: ['Arps (1945)', '≥6 positive months', '0 if shut in', 'No reserves estimate'],
  bsee_production_lookup: ['BSEE OGOR-A', 'bbl', 'Mcf', 'Last year partial', 'zero from no record'],
  pipe_burst: ['API RP 1111 (2009) §4.3.1', 'factor, net pressure and type together', 'No defaults', 'pipeline 0.90, riser 0.75', '0.80 design, 0.90 incidental'],
  submerged_pipe_weight: ['DNV-RP-F109 §§1.5, 2.3', '0 only if empty', 'Positive if coated'],
  mooring_catenary: ['LibreTexts §19.3', '>700 kg/m', 'low tension for tonnes', '≥ arc'],
  scatter_workability: ['Occurrence-weighted', 'Hs ≤ limit per Tp', 'Hold curve ends', 'weather_window'],
  stability_weight: ['DNV-RP-F109 §3.6.2', 'extreme-cycle peaks', 'Positive needs basis'],
  pipe_collapse: ['API RP 1111 Equation (10)', 'Excludes ovality', 'manufacture and depth together', 'No defaults', 'Seamless/ERW 0.7, DSAW 0.6'],
  corrosion_capacity: ['DNV-RP-F101 Part B', 'd/t ≤ 0.85', 'X80', '90650', 'Required above 50 degC, no default'],
  sling_tension: ['centered', 'from vertical', 'Half included angle'],
  morison_pipe_loads: ['Morison', 'No cycle peaks', 'Same axis and instant'],
  propagating_buckle: ['API RP 1111 Section 4.3.2', 'No design factor', '80% for arrestors'],
  current_drag: ['DNV-RP-C205', 'Re > 1e6', 'No waves, shielding or VIV'],
  tank_sloshing_period: ['API 650 Annex E.4.5.2', 'No wave height, freeboard or seismic loads'],
  wind_lcoe: ['NREL fixed charge rate', 'No defaults, subsidies, curtailment or sale price'],
  cost_escalation_factor: ['equal BLS', 'partial and provisional', 'whole US dollars'],
  berthing_energy: ['PIANC WG33 (2002)', 'No abnormal impact or WG211 factors'],
  bollard_pull_required: ['DNV-RP-H103 (2011)', 'Table 7-1', 'No tow speed or line strength'],
  bsee_lease_history: ['BOEM', '100 rows including holdings', 'through retrieval', 'No title opinion'],
  casing_kick_tolerance: ['One bubble', 'vertical', 'Zero tolerance fails', 'No casing plan or well-control approval', 'no default'],
  code_values_needed: ['Call first', 'Confirm every field and unit', 'Never send document text'],
  cost_scope_crosscheck: ['≥2 independent sources', '≥5 points', 'Never sum', 'No client, project or company names', 'Compare USD only'],
  jtube_pull_in: ['Bellmouth up', 'Match end angles', 'basis', 'No defaults', 'bend-end stiffness', 'ovalisation', 'winch/wire'],
  mudmat_bearing_capacity: ['Brinch Hansen (1970)', 'unfactored', 'one layer', 'no skirts or settlement'],
  ovality_collapse: ['EPRG 2022 Eq (3)', 'first positive root', '(Dmax−Dmin)/D'],
  pile_axial_capacity_clay: ['API RP 2GEO §8.1.3 alpha', 'One clay layer', 'lower tip resistance', 'No default'],
  pipe_bending_external_pressure: ['API RP 1111 (2009) §4.3.2.2 Eq (13)', 'D/t ≤ 50', 'No tension or propagation', 'Installation 3.33, in place 2'],
  pipe_combined_loading: ['API RP 1111 (2009) §4.3.1.2 Eq (8)', 'No bending', 'Operational 0.90, others 0.96'],
  pipe_pressure_containment_dnv: ['DNV-ST-F101 Section 5', 'No external pressure credit', '1.046, 1.138, 1.308', '1.07738', 'code_values_needed'],
  pipe_wall_thickness: ['ASME B31.1, B31.3, B31.4 and B31.8', 'E=1 if S includes it', 'B31.1/3 only'],
  seabed_pressure: ['static fluid column', 'gauge or absolute'],
  semisub_heave: ['natural, cancellation periods', 'RAO (m/m)', 'z up from still water', 'none near Tn undamped'],
  slay_strain: ['D/2R', 'API RP 1111 (2009) Section 4.3.2.2', 'No verdict', '≥ 10D', 'D/t ≤ 50', 'No default'],
  snapback_energy: ['Linear spring', 'No recoil speed, zone or safe distance', 'Quote warning verbatim'],
  thermal_growth: ['unrestrained', 'L α ΔT', 'No friction or buckling'],
  towline_load: ['DNV-ST-N001 (Dec 2023) §11.13.3 Table 11-18', 'One tug outside ice', 'No length, dynamic or class check', 'unless agreed benign'],
  wave_number: ['ω²=gk tanh(kh)', 'No height, current or breaking'],
};

test.each(tools)('$name retains method references and warnings', tool => {
  const text = JSON.stringify(tool).toLowerCase();
  for (const phrase of guidance[tool.name]) expect(text).toContain(phrase.toLowerCase());
});
