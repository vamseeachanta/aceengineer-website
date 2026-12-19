/**
 * Public read-only MCP endpoint (api/mcp.js -> mcp-server/server.js).
 *
 * The fixture records the digitalmodel baseline and independent reference
 * calculations for the corrected engineering cases.
 */
const fs = require('fs');
const path = require('path');
const { Readable } = require('stream');
const {
  createHandler, nodeHandler, TOOLS, NOTICE, ENDPOINT, MAX_BODY_BYTES, LEGACY_VERSIONS,
} = require('../../mcp-server/server');
const { pyRound, fsum, percentile } = require('../../mcp-server/numeric');

const ROOT = path.join(__dirname, '..', '..');
const golden = require('./fixtures/mcp-golden.json');

const JSON_HEADERS = { 'content-type': 'application/json' };
const MODERN_META = {
  'io.modelcontextprotocol/protocolVersion': '2026-07-28',
  'io.modelcontextprotocol/clientCapabilities': {},
  'io.modelcontextprotocol/clientInfo': { name: 'test', version: '1' },
};

function server(options = {}) {
  const handle = createHandler({ env: {}, ...options });
  const post = (message, headers = {}) => {
    const reply = handle({ method: 'POST', headers: { ...JSON_HEADERS, ...headers }, body: JSON.stringify(message) });
    return { ...reply, json: reply.body ? JSON.parse(reply.body) : null };
  };
  const call = (name, args, id = 1) => post({ jsonrpc: '2.0', id, method: 'tools/call', params: { name, arguments: args } }).json.result;
  return { handle, post, call };
}

function expectClose(actual, expected, where) {
  if (typeof expected === 'number') {
    expect(Number.isFinite(actual)).toBe(true);
    if (Number.isInteger(expected) && Math.abs(expected) < 2 ** 53 && Number.isInteger(actual) && !where.includes('_bopd')) {
      // integers that are counts or volumes must match exactly
      if (/(oil_bbl|gas_mcf|water_bbl|year|months|number_of|cycles|mass|initial_current|final_current)$/.test(where)) {
        expect([where, actual]).toEqual([where, expected]);
        return;
      }
    }
    if (Math.abs(actual - expected) > 1e-9 * Math.abs(expected)) {
      throw new Error(`${where}: ${actual} differs from ${expected}`);
    }
    return;
  }
  if (Array.isArray(expected)) {
    expect([where, Array.isArray(actual) && actual.length]).toEqual([where, expected.length]);
    expected.forEach((item, i) => expectClose(actual[i], item, `${where}.${i}`));
    return;
  }
  if (expected && typeof expected === 'object') {
    expect([where, Object.keys(actual).sort()]).toEqual([where, Object.keys(expected).sort()]);
    for (const key of Object.keys(expected)) expectClose(actual[key], expected[key], `${where}.${key}`);
    return;
  }
  expect([where, actual]).toEqual([where, expected]);
}

// Strings reworded in the port (they named the Python library); numbers unchanged.
const REWORDED = new Set(['r_squared_basis']);

function stripReworded(result) {
  return JSON.parse(JSON.stringify(result, (key, value) => (REWORDED.has(key) ? undefined : value)));
}

describe('golden parity with the documented reference calculations', () => {
  const { call } = server();
  test('the fixture covers every tool with good and refused inputs', () => {
    expect(golden.notice).toBe(NOTICE);
    for (const tool of TOOLS) {
      const cases = golden.cases.filter(c => c.tool === tool.name);
      expect(cases.filter(c => c.outcome).length).toBeGreaterThanOrEqual(2);
      // weather_window refuses only on schema checks (covered below), never in its calculation.
      if (tool.name !== 'weather_window') expect(cases.filter(c => c.refused).length).toBeGreaterThanOrEqual(1);
    }
  });

  test.each(golden.cases.map(c => [c.tool, c.label, c]))('%s: %s', (tool, label, c) => {
    const result = call(tool, c.arguments);
    if (c.refused) {
      expect(result.isError).toBe(true);
      expect(result.content[0].text).toBe(c.refused);
      return;
    }
    expect(result.isError).toBe(false);
    const envelope = result.structuredContent;
    expectClose(stripReworded(envelope.result), stripReworded(c.outcome.result), 'result');
    // Preserve the adjacent floating-point ratios around 15 even within the pressure tolerance.
    if (tool === 'pipe_burst') expect(envelope.result.d_over_t).toBe(c.outcome.result.d_over_t);
    expect(envelope.warnings).toEqual(c.outcome.warnings);
    expect(envelope.method.references).toEqual(c.outcome.references);
    expect(JSON.parse(result.content[0].text)).toEqual(envelope);
  });
});

describe('numeric helpers reproduce Python and numpy', () => {
  test('round half to even on exact ties, exact binary value otherwise', () => {
    expect(pyRound(2.25, 1)).toBe(2.2);
    expect(pyRound(2.35, 1)).toBe(2.4); // 2.35 is stored above the tie
    expect(pyRound(0.15, 1)).toBe(0.1); // 0.15 is stored below the tie
    expect(pyRound(97333.3333, 2)).toBe(97333.33);
    expect(pyRound(-1.5, 0)).toBe(-2);
    expect(pyRound(9.96, 1)).toBe(10);
  });

  test('fsum is exact where naive summation is not', () => {
    expect(fsum([0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1])).toBe(1);
    expect(fsum([1e100, 1, -1e100])).toBe(1);
  });

  test('percentile uses numpy linear interpolation', () => {
    expect(percentile([3, 1, 2, 4], 10)).toBeCloseTo(1.3, 12);
    expect(percentile([6, 12], 90)).toBeCloseTo(11.4, 12);
    expect(percentile([5], 90)).toBe(5);
  });
});

describe('legacy protocol (2025-11-25 and earlier)', () => {
  const { post } = server();

  test('initialize echoes a supported version and states the server', () => {
    const { status, json } = post({
      jsonrpc: '2.0', id: 1, method: 'initialize',
      params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'c', version: '1' } },
    });
    expect(status).toBe(200);
    expect(json.id).toBe(1);
    expect(json.result.protocolVersion).toBe('2025-06-18');
    expect(json.result.capabilities).toEqual({ tools: { listChanged: false } });
    expect(json.result.serverInfo).toMatchObject({ name: 'aceengineer', version: '1.0.0' });
    expect(json.result.instructions).toContain(NOTICE);
    expect(json.result.instructions).toContain('pipe collapse pressure without ovality');
    expect(json.result.instructions).toContain('DNV-RP-F101 Part B remaining burst capacity');
    expect(json.result.instructions).toContain('workability from wave scatter diagrams');
    expect(json.result.instructions).toContain('required submerged weight for static stability');
    expect(json.result.instructions).toContain('instantaneous Morison pipe loads');
    expect(json.result.instructions).toContain('pipe wall thickness compared across ASME B31.1, B31.3, B31.4 and B31.8');
    expect(json.result.instructions).toContain('unfactored collapse pressure with initial ovality');
    expect(json.result.instructions).toContain('S-lay overbend and sagbend bending strain');
    expect(json.result.instructions).toContain('free thermal growth of an unrestrained length');
    expect(json.result.instructions).toContain('seabed or bottom pressure of a static fluid column');
    expect(json.result.instructions).toContain('two-leg sling tension for a centered load');
  });

  test('initialize with an unknown version gets the latest legacy version', () => {
    const { json } = post({ jsonrpc: '2.0', id: 'a', method: 'initialize', params: { protocolVersion: '1999-01-01' } });
    expect(json.result.protocolVersion).toBe(LEGACY_VERSIONS[0]);
    expect(json.id).toBe('a');
  });

  test('notifications are accepted with 202 and no body', () => {
    const reply = post({ jsonrpc: '2.0', method: 'notifications/initialized' });
    expect(reply.status).toBe(202);
    expect(reply.body).toBe('');
  });

  test('ping answers an empty result', () => {
    expect(post({ jsonrpc: '2.0', id: 9, method: 'ping' }).json).toEqual({ jsonrpc: '2.0', id: 9, result: {} });
  });

  test('tools/list offers the nineteen read-only tools with schemas and annotations', () => {
    const { json } = post({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
    const tools = json.result.tools;
    expect(tools.map(t => t.name)).toEqual([
      'sn_fatigue_life', 'weather_window', 'cathodic_protection_anode_design', 'decline_and_eur', 'bsee_production_lookup',
      'pipe_burst', 'submerged_pipe_weight', 'mooring_catenary', 'scatter_workability', 'stability_weight',
      'pipe_collapse', 'corrosion_capacity', 'sling_tension', 'morison_pipe_loads', 'pipe_wall_thickness', 'ovality_collapse', 'slay_strain', 'thermal_growth', 'seabed_pressure',
    ]);
    for (const tool of tools) {
      expect(tool.inputSchema.type).toBe('object');
      expect(tool.inputSchema.additionalProperties).toBe(false);
      expect(tool.annotations).toMatchObject({ readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false });
      expect(tool.description).toMatch(/notice in the result word for word/);
    }
    const byName = Object.fromEntries(tools.map(t => [t.name, t.description]));
    expect(byName.sn_fatigue_life).toMatch(/DNV-RP-C203/);
    expect(byName.weather_window).toMatch(/300 Hs points/);
    expect(byName.cathodic_protection_anode_design).toMatch(/DNV-RP-B401/);
    expect(byName.decline_and_eur).toMatch(/Arps/);
    expect(byName.bsee_production_lookup).toMatch(/BSEE OGOR-A/);
    expect(byName.pipe_burst).toMatch(/unfactored.*burst pressure/i);
    expect(byName.pipe_collapse).toMatch(/unfactored.*collapse pressure.*MPa.*API RP 1111 Equation \(10\).*ovality/i);
    const collapse = tools.find(t => t.name === 'pipe_collapse').inputSchema;
    const units = {
      outside_diameter_m: 'm', wall_thickness_m: 'm', smys_mpa: 'MPa', youngs_modulus_mpa: 'MPa', poisson_ratio: 'dimensionless',
    };
    expect(collapse.required).toEqual(Object.keys(units));
    for (const [key, unit] of Object.entries(units)) {
      expect(collapse.properties[key].description).toContain(`[${unit}]`);
    }
    expect(byName.corrosion_capacity).toMatch(/remaining burst capacity.*psi.*DNV-RP-F101 Part B.*0\.85/i);
    const corrosion = tools.find(t => t.name === 'corrosion_capacity').inputSchema;
    expect(corrosion.required).toEqual([
      'outside_diameter_in', 'wall_thickness_in', 'defect_depth_in', 'defect_length_in', 'smts_psi',
    ]);
    for (const key of corrosion.required) {
      expect(corrosion.properties[key].description).toContain(key === 'smts_psi' ? '[psi]' : '[in]');
    }
    expect(byName.submerged_pipe_weight).toMatch(/DNV-RP-F109.*N\/m/);
    expect(byName.morison_pipe_loads).toMatch(/instantaneous.*drag.*inertia.*lift.*N\/m.*Morison/i);
    const morison = tools.find(t => t.name === 'morison_pipe_loads').inputSchema;
    const morisonUnits = {
      coated_diameter_m: 'm', water_velocity_m_s: 'm/s', water_acceleration_m_s2: 'm/s2', water_density_kg_m3: 'kg/m3',
      cd: 'dimensionless', cm: 'dimensionless', cl: 'dimensionless',
    };
    expect(morison.required).toEqual(Object.keys(morisonUnits));
    for (const [key, unit] of Object.entries(morisonUnits)) {
      expect(morison.properties[key].description).toContain(`[${unit}]`);
    }
    expect(byName.pipe_wall_thickness).toMatch(/wall thickness in mm.*B31\.1, B31\.3, B31\.4 and B31\.8/);
    const wall = tools.find(t => t.name === 'pipe_wall_thickness').inputSchema;
    expect(wall.required).toEqual(['design_pressure_mpa', 'outside_diameter_mm', 'corrosion_allowance_mm', 'mill_undertolerance_fraction']);
    const wallUnits = {
      design_pressure_mpa: 'MPa', outside_diameter_mm: 'mm', corrosion_allowance_mm: 'mm',
      mill_undertolerance_fraction: 'dimensionless', smys_mpa: 'MPa', smts_mpa: 'MPa',
    };
    for (const [key, unit] of Object.entries(wallUnits)) expect(wall.properties[key].description).toContain(`[${unit}]`);
    for (const code of ['b31_1', 'b31_3', 'b31_4', 'b31_8']) {
      const block = wall.properties[code];
      expect(block.additionalProperties).toBe(false);
      for (const [key, sub] of Object.entries(block.properties)) {
        expect(block.required).toContain(key);
        expect(sub.description).toContain(key === 'allowable_stress_mpa' ? '[MPa]' : '[dimensionless]');
      }
    }
    expect(byName.ovality_collapse).toMatch(/unfactored.*collapse pressure in MPa.*ovality.*EPRG 2022/i);
    const ovality = tools.find(t => t.name === 'ovality_collapse').inputSchema;
    const ovalityUnits = {
      outside_diameter_m: 'm', wall_thickness_m: 'm', smys_mpa: 'MPa', youngs_modulus_mpa: 'MPa',
      poisson_ratio: 'dimensionless', ovality: 'dimensionless',
    };
    expect(ovality.required).toEqual(Object.keys(ovalityUnits));
    for (const [key, unit] of Object.entries(ovalityUnits)) expect(ovality.properties[key].description).toContain(`[${unit}]`);
    expect(byName.slay_strain).toMatch(/S-lay.*overbend and sagbend.*assumed 0\.5 % allowable/);
    const slay = tools.find(t => t.name === 'slay_strain').inputSchema;
    expect(slay.required).toEqual(['outside_diameter_m', 'sagbend_radius_m', 'overbend_radius_m']);
    for (const key of slay.required) expect(slay.properties[key].description).toContain('[m]');
    expect(byName.thermal_growth).toMatch(/free thermal growth.*unrestrained.*L α ΔT/);
    const growth = tools.find(t => t.name === 'thermal_growth').inputSchema;
    const growthUnits = { length_m: 'm', expansion_coefficient_per_c: '1/°C', temperature_change_c: '°C' };
    expect(growth.required).toEqual(Object.keys(growthUnits));
    for (const [key, unit] of Object.entries(growthUnits)) expect(growth.properties[key].description).toContain(`[${unit}]`);
    expect(byName.seabed_pressure).toMatch(/bottom of a static fluid column.*Pa, MPa, bar and psi.*SI inputs/);
    const seabed = tools.find(t => t.name === 'seabed_pressure').inputSchema;
    const seabedUnits = { density_kg_m3: 'kg/m3', height_m: 'm', gravity_m_s2: 'm/s2', surface_pressure_pa: 'Pa' };
    expect(seabed.required).toEqual(Object.keys(seabedUnits));
    for (const [key, unit] of Object.entries(seabedUnits)) expect(seabed.properties[key].description).toContain(`[${unit}]`);
    expect(byName.sling_tension).toMatch(/centered.*from vertical.*kN/i);
    const sling = tools.find(t => t.name === 'sling_tension').inputSchema;
    expect(sling.required).toEqual(['load_kn', 'angle_from_vertical_deg']);
    expect(sling.properties.load_kn).toMatchObject({ type: 'number', exclusiveMinimum: 0 });
    expect(sling.properties.load_kn.description).toContain('[kN]');
    expect(sling.properties.angle_from_vertical_deg).toMatchObject({ type: 'number', minimum: 0, exclusiveMaximum: 90 });
    expect(sling.properties.angle_from_vertical_deg.description).toContain('[degrees]');
    expect(byName.mooring_catenary).toMatch(/inextensible.*LibreTexts §19\.3/);
    expect(byName.scatter_workability).toMatch(/percentage.*wave scatter diagram/i);
    expect(byName.stability_weight).toMatch(/DNV-RP-F109 §3\.6\.2.*static.*N\/m/i);
    const stability = tools.find(t => t.name === 'stability_weight').inputSchema;
    expect(stability.required).toEqual([
      'submerged_weight_n_per_m', 'horizontal_peak_n_per_m', 'lift_peak_n_per_m', 'mu_soil', 'gamma_sc',
    ]);
    for (const key of [...stability.required, 'passive_resistance_n_per_m']) {
      expect(stability.properties[key].description).toContain(key.endsWith('_n_per_m') ? '[N/m]' : '[dimensionless]');
    }
    expect(stability.properties.passive_resistance_basis.enum).toEqual(['initial_penetration', 'prior_loading']);
    const scatter = tools.find(t => t.name === 'scatter_workability').inputSchema;
    expect(scatter.required).toEqual(['Hs', 'Tp', 'counts', 'limits']);
    for (const [key, unit] of Object.entries({ Hs: 'm', Tp: 's', counts: 'dimensionless', limits: 'm' })) {
      expect(scatter.properties[key].description).toContain(`[${unit}]`);
    }
    const schema = tools.find(t => t.name === 'mooring_catenary').inputSchema;
    expect(schema.required).toEqual(['H', 'height', 'length', 'weight']);
    for (const [key, unit] of Object.entries({ H: 'kN', height: 'm', length: 'm', weight: 'kg/m' })) {
      expect(schema.properties[key].description).toContain(`[${unit}]`);
    }
  });

  test('unknown method is a JSON-RPC method-not-found error', () => {
    expect(post({ jsonrpc: '2.0', id: 3, method: 'resources/list' }).json.error.code).toBe(-32601);
  });

  test('an unknown MCP-Protocol-Version header is refused with 400', () => {
    const reply = post({ jsonrpc: '2.0', id: 4, method: 'tools/list' }, { 'mcp-protocol-version': '1900-01-01' });
    expect(reply.status).toBe(400);
    expect(reply.json.error.code).toBe(-32022);
  });
});

describe('2026-07-28 protocol (per-request _meta, no handshake)', () => {
  const { post } = server();
  const request = (method, params = {}, id = 1) => ({ jsonrpc: '2.0', id, method, params: { ...params, _meta: MODERN_META } });

  test('server/discover lists versions, capabilities and server info', () => {
    const { status, json } = post(request('server/discover'));
    expect(status).toBe(200);
    expect(json.result.resultType).toBe('complete');
    expect(json.result.supportedVersions).toContain('2026-07-28');
    expect(json.result.supportedVersions).toContain('2025-11-25');
    expect(json.result.capabilities.tools).toBeDefined();
    expect(json.result.instructions).toContain('DNV-RP-F109 submerged pipe weight');
    expect(json.result.instructions).toContain('DNV-RP-F101 Part B remaining burst capacity');
    expect(json.result.instructions).toContain('pipe collapse pressure without ovality');
    expect(json.result.instructions).toContain('required submerged weight for static stability');
    expect(json.result.instructions).toContain('instantaneous Morison pipe loads');
    expect(json.result.instructions).toContain('pipe wall thickness compared across ASME B31.1, B31.3, B31.4 and B31.8');
    expect(json.result.instructions).toContain('unfactored collapse pressure with initial ovality');
    expect(json.result.instructions).toContain('S-lay overbend and sagbend bending strain');
    expect(json.result.instructions).toContain('free thermal growth of an unrestrained length');
    expect(json.result.instructions).toContain('seabed or bottom pressure of a static fluid column');
    expect(json.result.instructions).toContain('mooring catenary');
    expect(json.result.instructions).toContain('two-leg sling tension for a centered load');
    expect(json.result.instructions).toContain('workability from wave scatter diagrams');
    expect(json.result._meta['io.modelcontextprotocol/serverInfo'].name).toBe('aceengineer');
    expect(json.result.cacheScope).toBe('public');
    expect(json.result.ttlMs).toBeGreaterThan(0);
  });

  test('tools/list and tools/call carry resultType', () => {
    const list = post(request('tools/list'), { 'mcp-protocol-version': '2026-07-28', 'mcp-method': 'tools/list' }).json.result;
    expect(list.resultType).toBe('complete');
    expect(list.tools).toHaveLength(19);
    expect(list.tools.map(t => t.name)).toContain('seabed_pressure');
    expect(list.tools.map(t => t.name)).toContain('thermal_growth');
    expect(list.tools.map(t => t.name)).toContain('slay_strain');
    expect(list.tools.map(t => t.name)).toContain('ovality_collapse');
    expect(list.tools.map(t => t.name)).toContain('pipe_wall_thickness');
    expect(list.tools.map(t => t.name)).toContain('morison_pipe_loads');
    expect(list.tools.map(t => t.name)).toContain('sling_tension');
    expect(list.tools.map(t => t.name)).toContain('corrosion_capacity');
    expect(list.tools.map(t => t.name)).toContain('pipe_collapse');
    expect(list.tools.map(t => t.name)).toContain('scatter_workability');
    expect(list.tools.map(t => t.name)).toContain('stability_weight');
    const tool = TOOLS[4];
    const reply = post(request('tools/call', { name: tool.name, arguments: tool.example }),
      { 'mcp-protocol-version': '2026-07-28', 'mcp-method': 'tools/call', 'mcp-name': tool.name }).json.result;
    expect(reply.resultType).toBe('complete');
    expect(reply.isError).toBe(false);
    expect(reply.structuredContent.result.total.oil_bbl).toBe(10010908);
  });

  test('an unsupported version is refused with 400 and the supported list', () => {
    const message = { jsonrpc: '2.0', id: 5, method: 'tools/list', params: { _meta: { ...MODERN_META, 'io.modelcontextprotocol/protocolVersion': '2099-01-01' } } };
    const reply = post(message);
    expect(reply.status).toBe(400);
    expect(reply.json.error.code).toBe(-32022);
    expect(reply.json.error.data.supported).toContain('2026-07-28');
    expect(reply.json.error.data.requested).toBe('2099-01-01');
  });

  test('headers that disagree with the body are refused', () => {
    const missingMeta = post({ jsonrpc: '2.0', id: 5, method: 'tools/list' }, { 'mcp-protocol-version': '2026-07-28' });
    expect(missingMeta.status).toBe(400);
    expect(missingMeta.json.error.code).toBe(-32020);
    expect(post(request('tools/list'), { 'mcp-protocol-version': '2025-11-25' }).json.error.code).toBe(-32020);
    expect(post(request('tools/list'), { 'mcp-method': 'tools/call' }).json.error.code).toBe(-32020);
    const reply = post(request('tools/call', { name: 'weather_window', arguments: {} }), { 'mcp-name': 'sn_fatigue_life' });
    expect(reply.status).toBe(400);
    expect(reply.json.error.code).toBe(-32020);
  });

  test('missing client capabilities is an invalid-params error', () => {
    const meta = { 'io.modelcontextprotocol/protocolVersion': '2026-07-28' };
    const reply = post({ jsonrpc: '2.0', id: 6, method: 'tools/list', params: { _meta: meta } });
    expect(reply.status).toBe(400);
    expect(reply.json.error.code).toBe(-32602);
  });

  test('unknown method answers 404 with method-not-found', () => {
    const reply = post(request('resources/list'));
    expect(reply.status).toBe(404);
    expect(reply.json.error.code).toBe(-32601);
  });
});

// One bad input of each kind per tool. SENTINEL never appears in a reply.
const SENTINEL = 98765.4321;
const BAD_INPUTS = {
  sn_fatigue_life: [
    ['missing field', a => { delete a.allowable_damage; }, /allowable_damage: field required/],
    ['unknown class', a => { a.detail_class = 'T'; }, /detail_class: must be one of/],
    ['text for a number', a => { a.thickness_mm = '25'; }, /thickness_mm: must be a number/],
    ['above range', a => { a.thickness_mm = SENTINEL; }, /thickness_mm: must be at most 200/],
    ['too many bins', a => { a.stress_histogram = Array(201).fill({ stress_range_mpa: 50, cycles: 1 }); }, /at most 200 items/],
    ['zero stress', a => { a.stress_histogram = [{ stress_range_mpa: 0, cycles: 5 }]; }, /stress_histogram.0.stress_range_mpa: must be greater than 0/],
    ['no cycles at all', a => { a.stress_histogram = [{ stress_range_mpa: 50, cycles: 0 }]; }, /at least one bin must have more than zero cycles/],
  ],
  weather_window: [
    ['series too long', a => { a.hs_series_m = Array(301).fill(1); }, /hs_series_m: must have at most 300 items/],
    ['negative Hs', a => { a.hs_series_m = [1, -SENTINEL, 1]; }, /hs_series_m.1: must be at least 0/],
    ['step not a multiple of 0.5', a => { a.time_step_hours = 0.7; }, /time_step_hours: must be a multiple of 0.5/],
    ['record shorter than the operation', a => { a.required_duration_hours = 25; }, /series is shorter than required_duration_hours/],
    ['boolean for a number', a => { a.hs_limit_m = true; }, /hs_limit_m: must be a number/],
  ],
  cathodic_protection_anode_design: [
    ['unknown edition', a => { a.b401_edition = '1993'; }, /b401_edition: must be one of/],
    ['resistivity out of range', a => { a.seawater_resistivity_ohm_m = SENTINEL; }, /seawater_resistivity_ohm_m: must be at most 1/],
    ['breakdown factors fall', a => { a.final_coating_breakdown_factor = 0.5; }, /must not fall from initial to mean to final/],
    ['flush dimensions on a stand-off', a => { a.anode_width_m = 0.2; }, /a stand_off anode needs anode_equivalent_radius_m/],
    ['unknown field', a => { a.client = 'x'; }, /unknown field: use only the fields in the tool's schema/],
  ],
  decline_and_eur: [
    ['bad month', a => { a.first_month = '2020-13'; }, /first_month: must match the pattern/],
    ['hyperbolic', a => { a.model = 'hyperbolic'; }, /model: must be one of "exponential", "harmonic"/],
    ['too few months', a => { a.monthly_oil_rate_bopd = [100, 90, 80]; }, /at least 6 items/],
    ['fraction of a month', a => { a.max_forecast_months = 12.5; }, /max_forecast_months: must be a whole number/],
    ['constant rates', a => { a.monthly_oil_rate_bopd = Array(8).fill(100); }, /the rates are constant/],
  ],
  bsee_production_lookup: [
    ['lower-case code', a => { a.code = 'gc478'; }, /code: must match the pattern/],
    ['years reversed', a => { a.first_year = 2025; a.last_year = 2024; }, /first_year must not be after last_year/],
    ['unknown lookup kind', a => { a.lookup_by = 'well'; }, /lookup_by: must be one of/],
    ['year as text', a => { a.first_year = '2024'; }, /first_year: must be a whole number/],
  ],
  pipe_burst: [
    ['missing strength', a => { delete a.smts_mpa; }, /smts_mpa: field required/],
    ['design factor', a => { a.df_burst = 0.72; }, /unknown field/],
    ['diameter above range', a => { a.outside_diameter_m = SENTINEL; }, /outside_diameter_m: must be at most 5/],
    ['zero wall', a => { a.wall_thickness_m = 0; }, /wall_thickness_m: must be at least 0.001/],
    ['negative bore', a => { a.outside_diameter_m = 0.3; a.wall_thickness_m = 0.2; }, /must exceed twice wall_thickness_m/],
    ['yield above tensile', a => { a.smts_mpa = 400; }, /smts_mpa must be at least smys_mpa/],
    ['strength above range', a => { a.smts_mpa = SENTINEL; }, /smts_mpa: must be at most 2000/],
    ['text strength', a => { a.smys_mpa = '448'; }, /smys_mpa: must be a number/],
    ['boolean strength', a => { a.smys_mpa = true; }, /smys_mpa: must be a number/],
    ['null thickness', a => { a.wall_thickness_m = null; }, /wall_thickness_m: must not be null/],
  ],
  pipe_collapse: [
    ['missing modulus', a => { delete a.youngs_modulus_mpa; }, /youngs_modulus_mpa: field required/],
    ['missing Poisson ratio', a => { delete a.poisson_ratio; }, /poisson_ratio: field required/],
    ['ovality', a => { a.ovality = 0.01; }, /unknown field/],
    ['diameter above range', a => { a.outside_diameter_m = SENTINEL; }, /outside_diameter_m: must be at most 5/],
    ['zero wall', a => { a.wall_thickness_m = 0; }, /wall_thickness_m: must be at least 0.001/],
    ['negative bore', a => { a.wall_thickness_m = 0.2; }, /must exceed twice wall_thickness_m/],
    ['zero yield strength', a => { a.smys_mpa = 0; }, /smys_mpa: must be at least 1/],
    ['excessive yield strength', a => { a.smys_mpa = SENTINEL; }, /smys_mpa: must be at most 2000/],
    ['modulus in GPa', a => { a.youngs_modulus_mpa = 207; }, /youngs_modulus_mpa: must be at least 100000/],
    ['modulus in Pa', a => { a.youngs_modulus_mpa = 207e9; }, /youngs_modulus_mpa: must be at most 300000/],
    ['negative Poisson ratio', a => { a.poisson_ratio = -0.1; }, /poisson_ratio: must be at least 0/],
    ['incompressible limit', a => { a.poisson_ratio = 0.5; }, /poisson_ratio: must be less than 0.5/],
    ['text ratio', a => { a.poisson_ratio = '0.3'; }, /poisson_ratio: must be a number/],
  ],
  corrosion_capacity: [
    ['missing depth', a => { delete a.defect_depth_in; }, /defect_depth_in: field required/],
    ['usage factor', a => { a.usage_factor = 0.72; }, /unknown field/],
    ['diameter above range', a => { a.outside_diameter_in = SENTINEL; }, /outside_diameter_in: must be at most/],
    ['zero wall', a => { a.wall_thickness_in = 0; }, /wall_thickness_in: must be at least/],
    ['zero bore', a => { a.outside_diameter_in = 2 * a.wall_thickness_in; }, /must exceed twice wall_thickness_in/],
    ['negative depth', a => { a.defect_depth_in = -1; }, /defect_depth_in: must be at least 0/],
    ['through wall', a => { a.defect_depth_in = a.wall_thickness_in; }, /d\/t.*at most 0\.85/],
    ['negative length', a => { a.defect_length_in = -1; }, /defect_length_in: must be at least 0/],
    ['depth without length', a => { a.defect_length_in = 0; }, /defect_length_in must be positive/],
    ['excessive length', a => { a.defect_length_in = SENTINEL; }, /defect_length_in: must be at most/],
    ['text strength', a => { a.smts_psi = '66700'; }, /smts_psi: must be a number/],
    ['zero strength', a => { a.smts_psi = 0; }, /smts_psi: must be at least/],
    ['excessive strength', a => { a.smts_psi = 1e7; }, /smts_psi: must be at most/],
  ],
  submerged_pipe_weight: [
    ['missing contents', a => { delete a.contents_density_kg_m3; }, /contents_density_kg_m3: field required/],
    ['extra layer', a => { a.inner_coating_m = 0.01; }, /unknown field/],
    ['zero diameter', a => { a.outside_diameter_m = 0; }, /outside_diameter_m: must be at least/],
    ['zero wall', a => { a.wall_thickness_m = 0; }, /wall_thickness_m: must be at least/],
    ['zero bore', a => { a.wall_thickness_m = a.outside_diameter_m / 2; }, /must exceed twice wall_thickness_m/],
    ['negative bore', a => { a.outside_diameter_m = 0.03; }, /must exceed twice wall_thickness_m/],
    ['zero steel density', a => { a.steel_density_kg_m3 = 0; }, /steel_density_kg_m3: must be greater than 0/],
    ['zero water density', a => { a.water_density_kg_m3 = 0; }, /water_density_kg_m3: must be greater than 0/],
    ['negative coating', a => { a.coating_thickness_m = -1; }, /coating_thickness_m: must be at least 0/],
    ['negative coating density', a => { a.coating_density_kg_m3 = -1; }, /coating_density_kg_m3: must be at least 0/],
    ['massless coating', a => { a.coating_density_kg_m3 = 0; }, /coating_density_kg_m3 must be positive/],
    ['negative contents density', a => { a.contents_density_kg_m3 = -1; }, /contents_density_kg_m3: must be at least 0/],
    ['density above range', a => { a.steel_density_kg_m3 = SENTINEL; }, /steel_density_kg_m3: must be at most/],
    ['text density', a => { a.water_density_kg_m3 = '1025'; }, /water_density_kg_m3: must be a number/],
  ],
  mooring_catenary: [
    ['missing length', a => { delete a.length; }, /length: field required/],
    ['extra field', a => { a.stiffness = 1; }, /unknown field/],
    ['text tension', a => { a.H = '500'; }, /H: must be a number/],
    ['zero tension', a => { a.H = 0; }, /H: must be at least/],
    ['excessive tension', a => { a.H = 1e6; }, /H: must be at most/],
    ['zero span', a => { a.height = 0; }, /height: must be at least/],
    ['excessive span', a => { a.height = SENTINEL; }, /height: must be at most/],
    ['negative length', a => { a.length = -1; }, /length: must be at least/],
    ['excessive length', a => { a.length = SENTINEL; }, /length: must be at most/],
    ['length equals height', a => { a.length = a.height; }, /length must exceed height/],
    ['too short for touchdown', a => { a.length = 125; }, /length must be at least the suspended arc length/],
    ['buoyant line', a => { a.weight = -10; }, /weight: must be at least/],
    ['weight below 1e-6 kN/m', a => { a.weight = 0.0001; }, /weight: must be at least/],
    ['excessive weight', a => { a.weight = SENTINEL; }, /weight: must be at most/],
  ],
  scatter_workability: [
    ['missing limits', a => { delete a.limits; }, /limits: field required/],
    ['empty axis', a => { a.Tp = []; }, /Tp: must have at least 1 item/],
    ['too many bins', a => { a.Hs = Array(101).fill(1); }, /Hs: must have at most 100 items/],
    ['negative height', a => { a.Hs[0] = -1; }, /Hs.0: must be at least 0/],
    ['high wave', a => { a.Hs[1] = SENTINEL; }, /Hs.1: must be at most 30/],
    ['duplicate height', a => { a.Hs = [1, 1]; }, /Hs must be strictly increasing/],
    ['zero period', a => { a.Tp[0] = 0; }, /Tp.0: must be greater than 0/],
    ['long period', a => { a.Tp[2] = SENTINEL; }, /Tp.2: must be at most 60/],
    ['reversed periods', a => { a.Tp.reverse(); }, /Tp must be strictly increasing/],
    ['missing row', a => { a.counts.pop(); }, /one row per Hs/],
    ['extra column', a => { a.counts[1].push(1); }, /one column per Tp/],
    ['text count', a => { a.counts[0][0] = '2'; }, /counts.0.0: must be a number/],
    ['negative occurrence', a => { a.counts[0][1] = -SENTINEL; }, /counts.0.1: must be at least 0/],
    ['excessive count', a => { a.counts[0][0] = 1e11; }, /counts.0.0: must be at most/],
    ['negative limit', a => { a.limits = -1; }, /limits: must be at least 0/],
    ['high column limit', a => { a.limits[0] = SENTINEL; }, /limits.0: must be at most 100/],
    ['missing column limit', a => { a.limits.pop(); }, /one Hs limit per Tp/],
    ['missing curve heights', a => { a.limits = { Tp: [6, 8] }; }, /limits.Hs: field required/],
    ['unpaired curve', a => { a.limits = { Tp: [6, 8], Hs: [1] }; }, /equal lengths/],
    ['repeated curve period', a => { a.limits = { Tp: [8, 8], Hs: [1, 2] }; }, /limits.Tp must be strictly increasing/],
    ['extra curve field', a => { a.limits = { Tp: [8], Hs: [1], alpha: 1 }; }, /unknown field/],
  ],
  stability_weight: [
    ['missing safety factor', a => { delete a.gamma_sc; }, /gamma_sc: field required/],
    ['extra field', a => { a.velocity = 1; }, /unknown field/],
    ['neutral buoyancy', a => { a.submerged_weight_n_per_m = 0; }, /submerged_weight_n_per_m: must be greater than 0/],
    ['upward weight', a => { a.submerged_weight_n_per_m = -1; }, /submerged_weight_n_per_m: must be greater than 0/],
    ['negative horizontal peak', a => { a.horizontal_peak_n_per_m = -SENTINEL; }, /horizontal_peak_n_per_m: must be at least 0/],
    ['negative lift peak', a => { a.lift_peak_n_per_m = -1; }, /lift_peak_n_per_m: must be at least 0/],
    ['excessive peak', a => { a.lift_peak_n_per_m = 1e8; }, /lift_peak_n_per_m: must be at most/],
    ['text friction', a => { a.mu_soil = '0.5'; }, /mu_soil: must be a number/],
    ['zero friction', a => { a.mu_soil = 0; }, /mu_soil: must be greater than 0/],
    ['excessive friction', a => { a.mu_soil = SENTINEL; }, /mu_soil: must be at most/],
    ['zero safety factor', a => { a.gamma_sc = 0; }, /gamma_sc: must be greater than 0/],
    ['excessive safety factor', a => { a.gamma_sc = SENTINEL; }, /gamma_sc: must be at most/],
    ['negative resistance', a => { a.passive_resistance_n_per_m = -1; }, /passive_resistance_n_per_m: must be at least 0/],
    ['unqualified resistance', a => { a.passive_resistance_n_per_m = 50; }, /requires passive_resistance_basis/],
    ['motion-generated resistance', a => {
      a.passive_resistance_n_per_m = 50;
      a.passive_resistance_basis = 'movement';
    }, /passive_resistance_basis: must be one of/],
    ['basis without resistance', a => { a.passive_resistance_basis = 'prior_loading'; }, /requires positive passive_resistance/],
    ['overflowing weight', a => { a.mu_soil = Number.MIN_VALUE; }, /numeric range/],
    ['lift demand underflows to zero', a => { a.lift_peak_n_per_m = Number.MIN_VALUE; a.gamma_sc = 0.25; }, /numeric range/],
  ],
  sling_tension: [
    ['missing load', a => { delete a.load_kn; }, /load_kn: field required/],
    ['missing angle', a => { delete a.angle_from_vertical_deg; }, /angle_from_vertical_deg: field required/],
    ['unequal leg angles', a => { a.right_angle_deg = 45; }, /unknown field/],
    ['text load', a => { a.load_kn = '100'; }, /load_kn: must be a number/],
    ['zero load', a => { a.load_kn = 0; }, /load_kn: must be greater than 0/],
    ['negative load', a => { a.load_kn = -1; }, /load_kn: must be greater than 0/],
    ['negative angle', a => { a.angle_from_vertical_deg = -1; }, /angle_from_vertical_deg: must be at least 0/],
    ['past horizontal', a => { a.angle_from_vertical_deg = 91; }, /angle_from_vertical_deg: must be less than 90/],
    ['underflowing tension', a => { a.load_kn = Number.MIN_VALUE; }, /numeric range/],
    ['overflowing tension', a => { a.load_kn = Number.MAX_VALUE; a.angle_from_vertical_deg = 89; }, /numeric range/],
  ],
  morison_pipe_loads: [
    ['missing lift coefficient', a => { delete a.cl; }, /cl: field required/],
    ['extra coating thickness', a => { a.coating_thickness_m = 0.05; }, /unknown field/],
    ['zero diameter', a => { a.coated_diameter_m = 0; }, /coated_diameter_m: must be at least 0.01/],
    ['diameter above range', a => { a.coated_diameter_m = SENTINEL; }, /coated_diameter_m: must be at most 6/],
    ['zero density', a => { a.water_density_kg_m3 = 0; }, /water_density_kg_m3: must be greater than 0/],
    ['high density', a => { a.water_density_kg_m3 = SENTINEL; }, /water_density_kg_m3: must be at most 2000/],
    ['text velocity', a => { a.water_velocity_m_s = '1'; }, /water_velocity_m_s: must be a number/],
    ['excessive reverse flow', a => { a.water_velocity_m_s = -SENTINEL; }, /water_velocity_m_s: must be at least -20/],
    ['high acceleration', a => { a.water_acceleration_m_s2 = SENTINEL; }, /water_acceleration_m_s2: must be at most 100/],
    ['negative drag coefficient', a => { a.cd = -1; }, /cd: must be at least 0/],
    ['negative inertia coefficient', a => { a.cm = -1; }, /cm: must be at least 0/],
    ['high lift coefficient', a => { a.cl = SENTINEL; }, /cl: must be at most 10/],
    ['underflowing drag and lift', a => { a.water_velocity_m_s = Number.MIN_VALUE; }, /numeric range/],
  ],
  pipe_wall_thickness: [
    ['missing pressure', a => { delete a.design_pressure_mpa; }, /design_pressure_mpa: field required/],
    ['unknown top-level field', a => { a.design_temperature_c = 100; }, /unknown field/],
    ['unknown code field', a => { a.b31_8.location_class = 3; }, /unknown field/],
    ['missing B31.8 derating factor', a => { delete a.b31_8.temperature_derating_factor; }, /b31_8.temperature_derating_factor: field required/],
    ['zero pressure', a => { a.design_pressure_mpa = 0; }, /design_pressure_mpa: must be greater than 0/],
    ['diameter above range', a => { a.outside_diameter_mm = SENTINEL; }, /outside_diameter_mm: must be at most 2500/],
    ['negative corrosion allowance', a => { a.corrosion_allowance_mm = -1; }, /corrosion_allowance_mm: must be at least 0/],
    ['mill tolerance above range', a => { a.mill_undertolerance_fraction = 0.5; }, /mill_undertolerance_fraction: must be at most 0.3/],
    ['text pressure', a => { a.design_pressure_mpa = '10'; }, /design_pressure_mpa: must be a number/],
    ['B31.4 design factor above 0.72', a => { a.b31_4.design_factor = 0.8; }, /b31_4.design_factor: must be at most 0.72/],
    ['B31.8 design factor above 0.80', a => { a.b31_8.design_factor = 0.9; }, /b31_8.design_factor: must be at most 0.8/],
    ['joint efficiency above 1', a => { a.b31_1.joint_efficiency = 1.1; }, /b31_1.joint_efficiency: must be at most 1/],
    ['zero weld strength factor', a => { a.b31_3.weld_strength_factor = 0; }, /b31_3.weld_strength_factor: must be greater than 0/],
    ['negative y', a => { a.b31_3.y = -0.1; }, /b31_3.y: must be at least 0/],
    ['code block not an object', a => { a.b31_1 = 1; }, /b31_1: must be object/],
    ['no code block', a => { delete a.b31_1; delete a.b31_3; delete a.b31_4; delete a.b31_8; }, /at least one of b31_1/],
    ['SMTS missing with B31.3', a => { delete a.smts_mpa; }, /smts_mpa is required/],
    ['SMYS missing with B31.8', a => { delete a.smys_mpa; }, /smys_mpa is required/],
    ['SMYS above SMTS', a => { a.smys_mpa = 450; }, /smys_mpa must not exceed smts_mpa/],
    ['B31.3 stress above SMTS/3', a => { a.b31_3.allowable_stress_mpa = 139; }, /SMTS\/3, the B31.3 tensile basis/],
    ['B31.1 special consideration', a => { a.design_pressure_mpa = 50; delete a.b31_3; }, /B31.1: P\/\(SE\) above 0.385/],
    ['B31.4 wall at or above D/6', a => { a.corrosion_allowance_mm = 25; a.outside_diameter_mm = 168.3; delete a.b31_1; delete a.b31_3; }, /B31.4: ordered wall at or above D\/6/],
  ],
  ovality_collapse: [
    ['missing ovality', a => { delete a.ovality; }, /ovality: field required/],
    ['unknown design factor', a => { a.design_factor = 0.7; }, /unknown field/],
    ['negative ovality', a => { a.ovality = -0.001; }, /ovality: must be at least 0/],
    ['ovality above range', a => { a.ovality = SENTINEL; }, /ovality: must be at most 0.05/],
    ['diameter below range', a => { a.outside_diameter_m = 0.001; }, /outside_diameter_m: must be at least 0.01/],
    ['wall above range', a => { a.wall_thickness_m = SENTINEL; }, /wall_thickness_m: must be at most 0.25/],
    ['zero yield strength', a => { a.smys_mpa = 0; }, /smys_mpa: must be at least 1/],
    ['low modulus', a => { a.youngs_modulus_mpa = 1; }, /youngs_modulus_mpa: must be at least 10000/],
    ['Poisson ratio of 0.5', a => { a.poisson_ratio = 0.5; }, /poisson_ratio: must be less than 0.5/],
    ['text ovality', a => { a.ovality = '0.005'; }, /ovality: must be a number/],
    ['wall at half the diameter', a => { a.outside_diameter_m = 0.1; a.wall_thickness_m = 0.05; }, /must exceed twice wall_thickness_m/],
  ],
  slay_strain: [
    ['missing overbend radius', a => { delete a.overbend_radius_m; }, /overbend_radius_m: field required/],
    ['unknown allowable strain', a => { a.allowable_strain = 0.003; }, /unknown field/],
    ['zero sagbend radius', a => { a.sagbend_radius_m = 0; }, /sagbend_radius_m: must be at least 0.1/],
    ['negative overbend radius', a => { a.overbend_radius_m = -150; }, /overbend_radius_m: must be at least 0.1/],
    ['radius above range', a => { a.sagbend_radius_m = 1e6; }, /sagbend_radius_m: must be at most 100000/],
    ['diameter above range', a => { a.outside_diameter_m = SENTINEL; }, /outside_diameter_m: must be at most 5/],
    ['text radius', a => { a.overbend_radius_m = '150'; }, /overbend_radius_m: must be a number/],
    ['overbend radius below 10 D', a => { a.overbend_radius_m = 3; }, /at least 10 times outside_diameter_m/],
  ],
  thermal_growth: [
    ['missing coefficient', a => { delete a.expansion_coefficient_per_c; }, /expansion_coefficient_per_c: field required/],
    ['unknown restraint field', a => { a.anchored = true; }, /unknown field/],
    ['negative length', a => { a.length_m = -1; }, /length_m: must be at least 0/],
    ['length above range', a => { a.length_m = 1e6; }, /length_m: must be at most 100000/],
    ['negative coefficient', a => { a.expansion_coefficient_per_c = -1e-5; }, /expansion_coefficient_per_c: must be at least 0/],
    ['coefficient entered in 1e-6 units', a => { a.expansion_coefficient_per_c = 12; }, /expansion_coefficient_per_c: must be at most 0.0001/],
    ['temperature change above range', a => { a.temperature_change_c = SENTINEL; }, /temperature_change_c: must be at most 500/],
    ['text temperature change', a => { a.temperature_change_c = '50'; }, /temperature_change_c: must be a number/],
    ['growth that underflows', a => { a.length_m = 1e-300; a.expansion_coefficient_per_c = 1e-300; a.temperature_change_c = 1e-300; }, /numeric range/],
  ],
  seabed_pressure: [
    ['missing surface pressure', a => { delete a.surface_pressure_pa; }, /surface_pressure_pa: field required/],
    ['density in ppg field', a => { a.density_ppg = 18; }, /unknown field/],
    ['zero density', a => { a.density_kg_m3 = 0; }, /density_kg_m3: must be greater than 0/],
    ['density above range', a => { a.density_kg_m3 = SENTINEL; }, /density_kg_m3: must be at most 5000/],
    ['negative height', a => { a.height_m = -10; }, /height_m: must be at least 0/],
    ['height in feet above range', a => { a.height_m = 40000; }, /height_m: must be at most 12000/],
    ['gravity in ft/s2', a => { a.gravity_m_s2 = 32.2; }, /gravity_m_s2: must be at most 10/],
    ['negative surface pressure', a => { a.surface_pressure_pa = -1; }, /surface_pressure_pa: must be at least 0/],
    ['text density', a => { a.density_kg_m3 = '1025'; }, /density_kg_m3: must be a number/],
  ],
};

describe('tools/call refuses bad input with a clear tool error', () => {
  const { call } = server();
  for (const tool of TOOLS) {
    test(`${tool.name}: the example input is accepted`, () => {
      const result = call(tool.name, tool.example);
      expect(result.isError).toBe(false);
      expect(result.structuredContent.notice).toBe(NOTICE);
    });
    test.each(BAD_INPUTS[tool.name])(`${tool.name}: %s`, (label, mutate, pattern) => {
      const args = JSON.parse(JSON.stringify(tool.example));
      mutate(args);
      const result = call(tool.name, args);
      expect(result.isError).toBe(true);
      expect(result.content).toHaveLength(1);
      const text = result.content[0].text;
      expect(text.startsWith('Input refused. ')).toBe(true);
      expect(text).toMatch(pattern);
      expect(text).not.toContain(String(SENTINEL));
      expect(text).not.toMatch(/\bat \S+:\d+:\d+/); // no stack frames
    });
  }

  test.each([
    ['pipe_burst', 'smys_mpa'],
    ['pipe_collapse', 'youngs_modulus_mpa'],
    ['corrosion_capacity', 'defect_depth_in'],
    ['submerged_pipe_weight', 'outside_diameter_m'],
    ['mooring_catenary', 'H'],
    ['scatter_workability', 'limits'],
    ['stability_weight', 'gamma_sc'],
    ['sling_tension', 'load_kn'],
    ['sling_tension', 'angle_from_vertical_deg'],
    ['morison_pipe_loads', 'water_velocity_m_s'],
    ['pipe_wall_thickness', 'design_pressure_mpa'],
    ['ovality_collapse', 'ovality'],
    ['slay_strain', 'sagbend_radius_m'],
    ['thermal_growth', 'length_m'],
    ['seabed_pressure', 'surface_pressure_pa'],
  ])('%s refuses a JSON number that overflows binary64', (name, field) => {
    const args = golden.cases.find(c => c.tool === name).arguments;
    const body = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call',
      params: { name, arguments: { ...args, [field]: SENTINEL } } });
    const reply = server().handle({ method: 'POST', headers: JSON_HEADERS, body: body.replace(String(SENTINEL), '1e400') });
    expect(JSON.parse(reply.body).result.content[0].text).toContain(field + ': must be a finite number');
  });

  test('arguments that are not an object are refused', () => {
    const result = call('weather_window', [1, 2]);
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toBe('Input refused. arguments must be a JSON object');
  });

  test('an unknown tool is a JSON-RPC invalid-params error', () => {
    const { post } = server();
    const reply = post({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'delete_everything', arguments: {} } });
    expect(reply.json.error.code).toBe(-32602);
    expect(reply.body).not.toContain('delete_everything');
  });

  test('an unexpected failure returns a plain message, never the error text', () => {
    const tool = TOOLS.find(t => t.name === 'weather_window');
    const original = tool.compute;
    tool.compute = () => { throw new Error(`secret ${SENTINEL} at /var/task/x.js:1:1`); };
    try {
      const result = server().call(tool.name, tool.example);
      expect(result.isError).toBe(true);
      expect(result.content[0].text).toBe('The calculation could not be completed for these inputs.');
    } finally {
      tool.compute = original;
    }
  });
});

describe('result envelope', () => {
  test('pipe_burst guards against non-finite results even when called directly', () => {
    const tool = TOOLS.find(t => t.name === 'pipe_burst');
    expect(() => tool.compute({ ...tool.example, wall_thickness_m: 0 })).toThrow(/numeric range/);
    expect(() => tool.compute({ ...tool.example, smts_mpa: Infinity })).toThrow(/numeric range/);
  });

  test('pipe_burst distinguishes burst pressure from the separate design check', () => {
    const args = golden.cases.find(c => c.tool === 'pipe_burst').arguments;
    const envelope = server().call('pipe_burst', args).structuredContent;
    expect(envelope.code.ported_from.functions).toEqual(['digitalmodel.subsea.pipeline.pipeline_pressure_workflow.api_burst_pressure']);
    expect(envelope.method.description).toContain('D/t <= 15');
    expect(envelope.assumptions.join(' ')).toContain('digitalmodel selects the thick-wall form at D/t = 15');
    expect(envelope.assumptions.join(' ')).toMatch(/no burst design factor.*api_internal_pressure_check.*0\.72/i);
    expect(envelope.validity_range.join(' ')).toContain('MPa');
  });

  test('pipe_collapse reports the unfactored interaction pressure and its limits', () => {
    const tool = TOOLS.find(t => t.name === 'pipe_collapse');
    const envelope = server().call(tool.name, tool.example).structuredContent;
    expect(envelope.code.ported_from.functions).toContain('digitalmodel.subsea.pipeline.pipeline_pressure.api_collapse_pressure');
    expect(envelope.method.citations[0]).toMatchObject({ code_id: 'api-rp-1111', section: 'Equation (10)', revision: null });
    expect(envelope.method.description).toMatch(/p_y.*p_e.*p_c/);
    expect(envelope.assumptions.join(' ')).toMatch(/ovality.*design factor/i);
    expect(envelope.validity_range.join(' ')).toMatch(/allowable pressure/i);
    const { collapse_pressure_mpa: pc, yield_pressure_mpa: py, elastic_collapse_pressure_mpa: pe } = envelope.result;
    expect(pc).toBeLessThan(Math.min(py, pe));
    expect(pc).toBeCloseTo(1 / Math.hypot(1 / py, 1 / pe), 12);
  });

  test('pipe_collapse refuses non-finite pressures even when called directly', () => {
    const tool = TOOLS.find(t => t.name === 'pipe_collapse');
    expect(() => tool.compute({ ...tool.example, youngs_modulus_mpa: Infinity })).toThrow(/numeric range/);
    expect(() => tool.compute({ ...tool.example, poisson_ratio: NaN })).toThrow(/numeric range/);
    expect(() => tool.compute({ ...tool.example, wall_thickness_m: 0 })).toThrow(/numeric range/);
  });

  test('corrosion_capacity reports unfactored capacity for a single isolated defect', () => {
    const tool = TOOLS.find(t => t.name === 'corrosion_capacity');
    const { call } = server();
    const envelope = call(tool.name, tool.example).structuredContent;
    expect(envelope.code.ported_from.functions).toContain('digitalmodel.asset_integrity.dnv_rp_f101.dnv_f101_single_defect');
    expect(envelope.method.citations[0]).toMatchObject({ code_id: 'dnv-rp-f101', section: 'Part B', revision: null });
    expect(envelope.method.description).toMatch(/Q.*0\.31.*SMTS/);
    expect(envelope.assumptions.join(' ')).toMatch(/isolated.*internal pressure/i);
    expect(envelope.validity_range.join(' ')).toMatch(/d\/t <= 0\.85.*allowable pressure/i);
    expect(envelope.result).not.toHaveProperty('allowable_pressure_psi');
    const capacity = overrides => call(tool.name, { ...tool.example, ...overrides }).structuredContent.result.capacity_pressure_psi;
    expect(capacity({ defect_depth_in: 0, defect_length_in: 0 })).toBe(envelope.result.intact_pressure_psi);
    expect(capacity({ defect_depth_in: 0.2 })).toBeLessThan(envelope.result.capacity_pressure_psi);
    expect(capacity({ defect_length_in: 16 })).toBeLessThan(envelope.result.capacity_pressure_psi);
  });

  test('corrosion_capacity refuses non-finite results even when called directly', () => {
    const tool = TOOLS.find(t => t.name === 'corrosion_capacity');
    expect(() => tool.compute({ ...tool.example, defect_length_in: Number.MAX_VALUE })).toThrow(/numeric range/);
    expect(() => tool.compute({ ...tool.example, smts_psi: Infinity })).toThrow(/numeric range/);
    expect(() => tool.compute({ ...tool.example, defect_depth_in: NaN })).toThrow(/numeric range/);
  });

  test('submerged_pipe_weight reports the steel and coated diameter conventions and the weight basis', () => {
    const tool = TOOLS.find(t => t.name === 'submerged_pipe_weight');
    const envelope = server().call(tool.name, tool.example).structuredContent;
    expect(envelope.code.ported_from.functions).toEqual([
      'digitalmodel.subsea.on_bottom_stability.dnv_rp_f109.submerged_weight_per_meter',
    ]);
    expect(envelope.method.description).toContain('9.81');
    expect(envelope.assumptions.join(' ')).toMatch(/steel outside diameter.*hydrodynamic.*coated diameter/i);
    expect(envelope.assumptions.join(' ')).toMatch(/zero.*empty/i);
    expect(envelope.validity_range.join(' ')).toMatch(/flotation/);
    expect(envelope.method.citations[0]).toMatchObject({ code_id: 'dnv-rp-f109', revision: null });
  });

  test('submerged_pipe_weight accepts a bare pipe with a supplied coating density', () => {
    const bare = golden.cases.find(c => c.tool === 'submerged_pipe_weight' && c.arguments.coating_thickness_m === 0);
    const args = { ...bare.arguments, coating_density_kg_m3: 2400 };
    const envelope = server().call(bare.tool, args).structuredContent;
    expect(envelope.inputs).toEqual(args);
    expectClose(envelope.result, bare.outcome.result, 'result');
  });

  test('submerged_pipe_weight preserves zero at neutral buoyancy and the sign on either side', () => {
    // With a bore of 15/16 of the steel diameter, (31 * 8000 + 225 * 64) / 256 = 1025.
    const { call } = server();
    const weight = density => call('submerged_pipe_weight', {
      outside_diameter_m: 0.5, wall_thickness_m: 0.015625, steel_density_kg_m3: 8000,
      coating_density_kg_m3: 0, coating_thickness_m: 0, contents_density_kg_m3: density, water_density_kg_m3: 1025,
    }).structuredContent.result.submerged_weight_n_per_m;
    expect(weight(63.999999)).toBeLessThan(0);
    expect(weight(64)).toBe(0);
    expect(weight(64.000001)).toBeGreaterThan(0);
  });

  test('submerged_pipe_weight rejects non-finite arithmetic even when called directly', () => {
    const tool = TOOLS.find(t => t.name === 'submerged_pipe_weight');
    expect(() => tool.compute({ ...tool.example, water_density_kg_m3: NaN })).toThrow(/numeric range/);
    expect(() => tool.compute({ ...tool.example, outside_diameter_m: 1e200 })).toThrow(/numeric range/);
  });

  test('mooring_catenary reports the touchdown geometry and weight convention', () => {
    const tool = TOOLS.find(t => t.name === 'mooring_catenary');
    const envelope = server().call(tool.name, tool.example).structuredContent;
    expect(envelope.code.ported_from.functions).toEqual([
      'digitalmodel.subsea.mooring_analysis.catenary.CatenaryAnalyzer.solve_catenary',
    ]);
    expect(envelope.method.description).toMatch(/kg\/m.*9\.81.*kN\/m/);
    expect(envelope.method.citations[0]).toMatchObject({ publisher: 'Physics LibreTexts', section: '19.3' });
    expect(envelope.assumptions.join(' ')).toMatch(/inextensible.*horizontal.*touchdown/i);
    expect(envelope.validity_range.join(' ')).toContain('suspended arc length');
  });

  test('mooring_catenary measures reach from touchdown and angle from horizontal', () => {
    const args = { H: 1962, height: 50, length: 500, weight: 1000 };
    const { result } = server().call('mooring_catenary', args).structuredContent;
    // At z/a = 1/4, cosh(x/a) = 5/4 and sinh(x/a) = 3/4.
    expect(result.horizontal_distance_m).toBeCloseTo(200 * Math.log(2), 10);
    expect(result.fairlead_angle_deg).toBeCloseTo(Math.atan(0.75) * 180 / Math.PI, 10);
    expect(result.fairlead_tension_kn).toBeCloseTo(args.H + 9.81 * args.height, 10);
    expect(result.arc_length_m + result.grounded_length_m).toBe(args.length);
  });

  test('mooring_catenary refuses non-finite arithmetic even when called directly', () => {
    const tool = TOOLS.find(t => t.name === 'mooring_catenary');
    expect(() => tool.compute({ ...tool.example, H: NaN })).toThrow(/numeric range/);
    expect(() => tool.compute({ ...tool.example, height: 1e200 })).toThrow(/numeric range/);
  });

  test.each([500, 5000])('mooring_catenary refuses loss of reach precision at %i kN', H => {
    // At a very small rise, 1 + z/a rounds up in the first case and down in the second.
    const reply = server().call('mooring_catenary', { H, height: 0.01, length: 12000, weight: 0.001 / 9.81 });
    expect(reply.isError).toBe(true);
    expect(reply.content[0].text).toMatch(/height.*too small.*reach/);
  });

  test('scatter_workability reports the weighted percentage and the limits of a scatter diagram', () => {
    const tool = TOOLS.find(t => t.name === 'scatter_workability');
    const envelope = server().call(tool.name, tool.example).structuredContent;
    // All three counts in the 1 m row and only the middle count in the 2 m row.
    expect(envelope.result.operability_pct).toBe(100 * (12 + 3 + 5 + 7) / 30);
    expect(envelope.code.ported_from.functions).toEqual([
      'digitalmodel.marine_ops.installation.operability.weather_window_operability',
    ]);
    expect(envelope.method.description).toMatch(/linearly.*at or below.*total occurrence/);
    expect(envelope.method.citations[0]).toMatchObject({ code_id: 'digitalmodel', section: 'weather_window_operability' });
    expect(envelope.assumptions.join(' ')).toContain('bin centre');
    expect(envelope.validity_range.join(' ')).toContain('continuous weather window');
  });

  test('scatter_workability includes the interpolated limit and excludes the next higher bin', () => {
    const { call } = server();
    // numpy.interp gives 0.9 m at 8 s. Computing the period fraction first gives 0.8999999999999999 m.
    const args = {
      Hs: [0.9, 0.9000000000000001], Tp: [8], counts: [[3], [7]],
      limits: { Tp: [5, 14], Hs: [0.5, 1.7] },
    };
    expect(call('scatter_workability', args).structuredContent.result.operability_pct).toBe(30);
  });

  test('scatter_workability keeps a fully operable fractional weight at exactly 100 percent', () => {
    const args = { Hs: [0.5], Tp: [6], counts: [[0.69]], limits: 1 };
    expect(server().call('scatter_workability', args).structuredContent.result.operability_pct).toBe(100);
  });

  test('scatter_workability refuses non-finite arithmetic even when called directly', () => {
    const tool = TOOLS.find(t => t.name === 'scatter_workability');
    expect(() => tool.compute({ ...tool.example, limits: NaN })).toThrow(/numeric range/);
    expect(() => tool.compute({ ...tool.example, Hs: [NaN, 2] })).toThrow(/numeric range/);
    expect(() => tool.compute({ ...tool.example, counts: [[Infinity, 2, 3], [4, 5, 6]] })).toThrow(/numeric range/);
  });

  test('stability_weight states the static basis and reports the weight shortfall', () => {
    const tool = TOOLS.find(t => t.name === 'stability_weight');
    const envelope = server().call(tool.name, tool.example).structuredContent;
    expect(envelope.code.ported_from.functions).toEqual([
      'digitalmodel.subsea.on_bottom_stability.dnv_rp_f109.absolute_stability_margin',
    ]);
    expect(envelope.method.citations[0]).toMatchObject({ code_id: 'dnv-rp-f109', section: '3.6.2', revision: null });
    expect(envelope.method.description).toMatch(/lateral.*uplift/i);
    expect(envelope.assumptions.join(' ')).toMatch(/extreme.cycle.*passive resistance/i);
    expect(envelope.validity_range.join(' ')).toMatch(/static only.*dynamic/i);
    expect(envelope.result).toMatchObject({
      required_weight_n_per_m: 625, weight_margin_n_per_m: -25, governing_check: 'absolute_lateral', is_stable: false,
    });
  });

  test('stability_weight refuses non-finite intermediate values and margin ratios', () => {
    const tool = TOOLS.find(t => t.name === 'stability_weight');
    expect(() => tool.compute({ ...tool.example, mu_soil: NaN })).toThrow(/numeric range/);
    expect(() => tool.compute({ ...tool.example, passive_resistance_n_per_m: Infinity })).toThrow(/numeric range/);
    expect(() => tool.compute({ ...tool.example, horizontal_peak_n_per_m: 1e308, gamma_sc: 2 })).toThrow(/numeric range/);
    expect(() => tool.compute({ ...tool.example, horizontal_peak_n_per_m: 1e-310, lift_peak_n_per_m: 0 })).toThrow(/numeric range/);
  });

  test('sling_tension identifies its static basis and centered load restriction', () => {
    const tool = TOOLS.find(t => t.name === 'sling_tension');
    const envelope = server().call(tool.name, tool.example).structuredContent;
    expect(envelope.code.ported_from.functions).toEqual([
      'digitalmodel.specialized.rigging.statics.calculate_two_leg_sling_forces',
    ]);
    expect(envelope.method.citations[0]).toMatchObject({ code_id: 'digitalmodel', section: 'calculate_two_leg_sling_forces' });
    expect(envelope.method.description).toMatch(/from vertical/i);
    expect(envelope.assumptions.join(' ')).toMatch(/centered.*identical/i);
    expect(envelope.validity_range.join(' ')).toMatch(/dynamic.*capacity/i);
  });

  test.each([0, 30, 60, 89, 89.99999999999999])('sling_tension balances the load at %s degrees', angle => {
    const args = { load_kn: 80, angle_from_vertical_deg: angle };
    const { result } = server().call('sling_tension', args).structuredContent;
    expect(result.left_horizontal_force_kn + result.right_horizontal_force_kn).toBe(0);
    expect(2 * result.vertical_force_per_leg_kn).toBe(args.load_kn);
    expect(Math.hypot(result.right_horizontal_force_kn, result.vertical_force_per_leg_kn)
      / result.tension_per_leg_kn).toBeCloseTo(1, 12);
  });

  test('sling_tension accepts the largest finite vertical load', () => {
    const args = { load_kn: Number.MAX_VALUE, angle_from_vertical_deg: 0 };
    const { result } = server().call('sling_tension', args).structuredContent;
    expect(result.tension_per_leg_kn).toBe(Number.MAX_VALUE / 2);
  });

  test('sling_tension refuses angles outside the geometric domain even when called directly', () => {
    const tool = TOOLS.find(t => t.name === 'sling_tension');
    for (const angle of [-1, 90, 360]) {
      expect(() => tool.compute({ ...tool.example, angle_from_vertical_deg: angle })).toThrow(/angle_from_vertical_deg/);
    }
  });

  test('sling_tension refuses non-finite arithmetic even when called directly', () => {
    const tool = TOOLS.find(t => t.name === 'sling_tension');
    expect(() => tool.compute({ ...tool.example, load_kn: Infinity })).toThrow(/numeric range/);
    expect(() => tool.compute({ ...tool.example, angle_from_vertical_deg: NaN })).toThrow(/numeric range/);
  });

  test('pipe_wall_thickness reports each code with its basis and the reasons they differ', () => {
    const tool = TOOLS.find(t => t.name === 'pipe_wall_thickness');
    const envelope = server().call(tool.name, tool.example).structuredContent;
    expect(envelope.code.ported_from.functions).toEqual([
      'digitalmodel.process_piping.b31_wall_thickness.compare_b31_wall_thickness',
      'digitalmodel.process_piping.pressure.pressure_thickness',
    ]);
    const r = envelope.result;
    expect(r.codes.map(c => c.code)).toEqual(['ASME B31.1', 'ASME B31.3', 'ASME B31.4', 'ASME B31.8']);
    expect(r.governing_code).toBe('ASME B31.1');
    expect(r.why_they_differ.join(' ')).toMatch(/Allowable stress.*design factor.*Temperature.*Mill tolerance.*Joint efficiency/);
    expect(r.codes.map(c => c.mill_undertolerance_applied)).toEqual([true, true, false, false]);
    for (const c of envelope.method.citations) expect(c.revision).toBeNull();
    expect(envelope.method.references.join(' ')).not.toMatch(/\b(19|20)\d\d\b/);
    expect(envelope.warnings.join(' ')).toMatch(/stress table.*edition/);
  });

  test('pipe_wall_thickness matches each formula by hand and runs one code alone', () => {
    const tool = TOOLS.find(t => t.name === 'pipe_wall_thickness');
    const { call } = server();
    const byCode = args => Object.fromEntries(call(tool.name, args).structuredContent.result.codes.map(c => [c.code, c]));
    const r = byCode(tool.example);
    expect(r['ASME B31.1'].pressure_design_thickness_mm).toBeCloseTo(3239 / 244, 12);
    expect(r['ASME B31.3'].nominal_thickness_mm).toBeCloseTo((3239 / 284 + 3) / 0.875, 12);
    expect(r['ASME B31.4'].nominal_thickness_mm).toBeCloseTo(3239 / 347.04 + 3, 12);
    expect(r['ASME B31.8'].stress_basis_mpa).toBeCloseTo(173.52, 12);
    const gasOnly = { ...tool.example, b31_8: { design_factor: 0.5, joint_factor: 1, temperature_derating_factor: 0.9 } };
    delete gasOnly.b31_1; delete gasOnly.b31_3; delete gasOnly.b31_4; delete gasOnly.smts_mpa;
    const g = call(tool.name, gasOnly).structuredContent;
    expect(g.result.codes).toHaveLength(1);
    expect(g.result.codes[0].pressure_design_thickness_mm).toBeCloseTo(3239 / (241 * 0.9), 12);
    expect(g.warnings).toHaveLength(1);
    expect(() => tool.compute({ ...tool.example, design_pressure_mpa: NaN })).toThrow(/numeric range/);
  });

  test('ovality_collapse solves the cubic root and falls back to the lower component at zero ovality', () => {
    const tool = TOOLS.find(t => t.name === 'ovality_collapse');
    const { call } = server();
    const envelope = call(tool.name, tool.example).structuredContent;
    expect(envelope.code.ported_from.functions).toEqual(['digitalmodel.subsea.pipeline.pipeline_pressure_dnv.dnv_collapse_pressure']);
    expect(envelope.method.citations[0]).toMatchObject({ code_id: 'digitalmodel', section: 'dnv_collapse_pressure' });
    expect(envelope.warnings.join(' ')).toMatch(/Unfactored/);
    const r = envelope.result;
    // The root satisfies (p - p_el)(p^2 - p_p^2) = p p_el p_p f0 (D/t) and lies below both components.
    const lhs = (r.collapse_pressure_mpa - r.elastic_collapse_pressure_mpa)
      * (r.collapse_pressure_mpa ** 2 - r.plastic_collapse_pressure_mpa ** 2);
    const rhs = r.collapse_pressure_mpa * r.elastic_collapse_pressure_mpa * r.plastic_collapse_pressure_mpa * 0.005 * r.d_over_t;
    expect(Math.abs(lhs - rhs)).toBeLessThan(1e-9 * Math.abs(rhs));
    expect(r.collapse_pressure_mpa).toBeLessThan(Math.min(r.elastic_collapse_pressure_mpa, r.plastic_collapse_pressure_mpa));
    const round = call(tool.name, { ...tool.example, ovality: 0 }).structuredContent.result;
    expect(round.collapse_pressure_mpa).toBe(Math.min(round.elastic_collapse_pressure_mpa, round.plastic_collapse_pressure_mpa));
    const more = call(tool.name, { ...tool.example, ovality: 0.02 }).structuredContent.result;
    expect(more.collapse_pressure_mpa).toBeLessThan(r.collapse_pressure_mpa);
    expect(() => tool.compute({ ...tool.example, smys_mpa: NaN })).toThrow(/numeric range/);
  });

  test('slay_strain reports both regions, the governing one and the assumed limit', () => {
    const tool = TOOLS.find(t => t.name === 'slay_strain');
    const { call } = server();
    const envelope = call(tool.name, tool.example).structuredContent;
    expect(envelope.code.ported_from.functions).toEqual(['digitalmodel.subsea.pipeline.api_rp_1111_installation.slay_bending_check']);
    expect(envelope.method.citations[0]).toMatchObject({ code_id: 'api-rp-1111', revision: null, section: '6.2.1' });
    expect(envelope.assumptions.join(' ')).toMatch(/assumed 0\.5 %/);
    expect(envelope.warnings.join(' ')).toMatch(/assumed/);
    const r = envelope.result;
    expect(r.sagbend_strain).toBe(0.32385 / 400);
    expect(r.overbend_strain).toBe(0.32385 / 300);
    expect(r.governing_region).toBe('overbend');
    const atLimit = call(tool.name, { outside_diameter_m: 0.5, sagbend_radius_m: 50, overbend_radius_m: 60 }).structuredContent.result;
    expect([atLimit.sagbend_utilisation, atLimit.pass_fail, atLimit.governing_region]).toEqual([1, 'PASS', 'sagbend']);
    const over = call(tool.name, { ...tool.example, overbend_radius_m: 30 }).structuredContent.result;
    expect([over.pass_fail, over.governing_region]).toEqual(['FAIL', 'overbend']);
    expect(() => tool.compute({ ...tool.example, outside_diameter_m: NaN })).toThrow(/numeric range/);
  });

  test('thermal_growth is signed, linear and zero for zero inputs', () => {
    const tool = TOOLS.find(t => t.name === 'thermal_growth');
    const { call } = server();
    const envelope = call(tool.name, tool.example).structuredContent;
    expect(envelope.code.ported_from.functions).toEqual(['digitalmodel.subsea.pipeline.thermal_expansion.free_thermal_expansion']);
    expect(envelope.method.citations[0]).toMatchObject({ publisher: 'OpenStax', section: '1.3, Equation 1.2' });
    expect(envelope.result.free_growth_m).toBeCloseTo(0.6, 15);
    expect(envelope.warnings).toEqual([]);
    const cool = call(tool.name, { ...tool.example, temperature_change_c: -50 }).structuredContent;
    expect(cool.result.free_growth_m).toBe(-envelope.result.free_growth_m);
    expect(cool.warnings.join(' ')).toMatch(/shortens/);
    for (const key of Object.keys(tool.example)) {
      expect(call(tool.name, { ...tool.example, [key]: 0 }).structuredContent.result.free_growth_m).toBe(0);
    }
    expect(() => tool.compute({ ...tool.example, length_m: NaN })).toThrow(/numeric range/);
  });

  test('seabed_pressure adds the column rise to the surface pressure and converts units', () => {
    const tool = TOOLS.find(t => t.name === 'seabed_pressure');
    const { call } = server();
    const envelope = call(tool.name, tool.example).structuredContent;
    expect(envelope.code.ported_from.functions[0]).toBe('digitalmodel.hydrostatics.fluid_column.seabed_pressure');
    expect(envelope.method.citations[0]).toMatchObject({ code_id: 'digitalmodel', section: 'hydrostatics.fluid_column.seabed_pressure' });
    const r = envelope.result;
    expect(r.column_pressure_rise_pa).toBe(1025 * 9.81 * 1500);
    expect(r.seabed_pressure_pa).toBe(101325 + r.column_pressure_rise_pa);
    expect(r.seabed_pressure_bar).toBe(r.seabed_pressure_pa / 1e5);
    expect(r.seabed_pressure_psi).toBeCloseTo(r.seabed_pressure_pa / 6894.74482549401, 9);
    expect(envelope.warnings).toEqual([]);
    const gauge = call(tool.name, { ...tool.example, surface_pressure_pa: 0 }).structuredContent;
    expect(gauge.result.seabed_pressure_pa).toBe(r.column_pressure_rise_pa);
    expect(gauge.warnings.join(' ')).toMatch(/column pressure rise only/);
    expect(() => tool.compute({ ...tool.example, height_m: NaN })).toThrow(/numeric range/);
  });

  test('morison_pipe_loads distinguishes instantaneous forces from extreme-cycle peaks', () => {
    const tool = TOOLS.find(t => t.name === 'morison_pipe_loads');
    const envelope = server().call(tool.name, tool.example).structuredContent;
    expect(envelope.code.ported_from.functions).toEqual([
      'digitalmodel.subsea.on_bottom_stability.simplified.hydrodynamic_loads',
    ]);
    expect(envelope.method.citations[0]).toMatchObject({ code_id: 'digitalmodel', section: 'hydrodynamic_loads' });
    expect(envelope.method.description).toMatch(/drag.*inertia.*lift/i);
    expect(envelope.assumptions.join(' ')).toMatch(/same instant/i);
    expect(envelope.validity_range.join(' ')).toMatch(/instantaneous/i);
    expect(envelope.warnings.join(' ')).toContain('extreme-cycle peaks');
  });

  test('morison_pipe_loads reverses drag with velocity and inertia with acceleration, leaving lift unchanged', () => {
    const tool = TOOLS.find(t => t.name === 'morison_pipe_loads');
    const { call } = server();
    const load = (u, a) => call(tool.name, {
      ...tool.example, water_velocity_m_s: u, water_acceleration_m_s2: a,
    }).structuredContent.result;
    const forward = load(2, 0.5);
    const reverse = load(-2, -0.5);
    expect(reverse.drag_n_per_m).toBe(-forward.drag_n_per_m);
    expect(reverse.inertia_n_per_m).toBe(-forward.inertia_n_per_m);
    expect(reverse.total_horizontal_n_per_m).toBe(reverse.drag_n_per_m + reverse.inertia_n_per_m);
    expect(reverse.lift_n_per_m).toBe(forward.lift_n_per_m);
  });

  test('morison_pipe_loads accepts explicit zero coefficients and refuses non-finite arithmetic', () => {
    const tool = TOOLS.find(t => t.name === 'morison_pipe_loads');
    const args = { ...tool.example, cd: 0, cm: 0, cl: 0 };
    expect(server().call(tool.name, args).structuredContent.result).toEqual({
      drag_n_per_m: 0, inertia_n_per_m: 0, total_horizontal_n_per_m: 0, lift_n_per_m: 0,
    });
    expect(() => tool.compute({ ...tool.example, water_velocity_m_s: Number.MAX_VALUE })).toThrow(/numeric range/);
    expect(() => tool.compute({ ...tool.example, water_acceleration_m_s2: NaN })).toThrow(/numeric range/);
  });

  test('carries notice, inputs, hash, code provenance and links', () => {
    const sha = '0123456789abcdef0123456789abcdef01234567';
    const { call } = server({ env: { VERCEL_GIT_COMMIT_SHA: sha } });
    const tool = TOOLS[0];
    const envelope = call(tool.name, tool.example).structuredContent;
    expect(envelope.notice).toBe(NOTICE);
    expect(envelope.tool).toBe(tool.name);
    expect(envelope.inputs).toEqual(tool.example);
    expect(envelope.input_hash).toMatch(/^sha256:[0-9a-f]{64}$/);
    expect(envelope.code.commit).toBe(sha);
    expect(envelope.code.source).toBe(`https://github.com/vamseeachanta/aceengineer-website/blob/${sha}/mcp-server/tools/sn-fatigue-life.js`);
    expect(envelope.code.ported_from.functions[0]).toMatch(/^digitalmodel\./);
    expect(envelope.links.server_page).toBe('https://www.aceengineer.com/mcp/');
    expect(envelope.links.standards_page).toBe('https://www.aceengineer.com/standards/dnv-rp-c203-fatigue.html');
  });

  test('the same arguments in any key order give the same hash', () => {
    const { call } = server();
    const tool = TOOLS[4];
    const reversed = Object.fromEntries(Object.entries(tool.example).reverse());
    expect(call(tool.name, reversed).structuredContent.input_hash).toBe(call(tool.name, tool.example).structuredContent.input_hash);
  });

  test('publishes the engineering citations supplied by each calculation', () => {
    const { call } = server();
    for (const tool of TOOLS) {
      const citations = tool.compute(tool.example).citations;
      const method = call(tool.name, tool.example).structuredContent.method;
      if (['sn_fatigue_life', 'weather_window', 'cathodic_protection_anode_design',
        'pipe_burst', 'pipe_collapse', 'corrosion_capacity', 'submerged_pipe_weight', 'mooring_catenary',
        'scatter_workability', 'stability_weight', 'sling_tension', 'morison_pipe_loads',
        'pipe_wall_thickness', 'ovality_collapse', 'slay_strain', 'thermal_growth', 'seabed_pressure'].includes(tool.name)) {
        expect(citations.length).toBeGreaterThan(0);
        expect(method.citations).toEqual(citations);
      } else {
        expect(method).not.toHaveProperty('citations');
      }
    }
  });

  test('every link in the envelopes points at a page the site builds', () => {
    for (const tool of TOOLS) {
      for (const url of Object.values(tool.links)) {
        const page = url.replace('https://www.aceengineer.com/', '');
        expect([url, fs.existsSync(path.join(ROOT, 'content', page))]).toEqual([url, true]);
      }
    }
  });

  test('the shipped BSEE table matches its recorded sha256', () => {
    const table = TOOLS[4].loadTable();
    expect(table.byField.get('GC478').get(2024)).toEqual([10010908, 6516887, 693499]);
  });
});

describe('HTTP transport', () => {
  const { handle, post } = server();

  test('GET answers 405 with a short JSON description', () => {
    const reply = handle({ method: 'GET', headers: {} });
    expect(reply.status).toBe(405);
    expect(reply.headers.Allow).toBe('POST, OPTIONS');
    const body = JSON.parse(reply.body);
    expect(body.endpoint).toBe(ENDPOINT);
    expect(body.tools).toHaveLength(19);
    expect(body.tools).toContain('seabed_pressure');
    expect(body.tools).toContain('thermal_growth');
    expect(body.tools).toContain('slay_strain');
    expect(body.tools).toContain('ovality_collapse');
    expect(body.tools).toContain('pipe_wall_thickness');
    expect(body.tools).toContain('morison_pipe_loads');
    expect(body.tools).toContain('sling_tension');
    expect(body.tools).toContain('corrosion_capacity');
    expect(body.tools).toContain('pipe_collapse');
    expect(body.tools).toContain('stability_weight');
    expect(body.read_only).toBe(true);
  });

  test('DELETE answers 405 and OPTIONS answers 204 with CORS headers', () => {
    expect(handle({ method: 'DELETE', headers: {} }).status).toBe(405);
    const reply = handle({ method: 'OPTIONS', headers: {} });
    expect(reply.status).toBe(204);
    expect(reply.headers['Access-Control-Allow-Origin']).toBe('*');
    expect(reply.headers['Access-Control-Allow-Headers']).toMatch(/MCP-Protocol-Version/);
    expect(reply.headers['Access-Control-Allow-Methods']).toBe('POST, OPTIONS');
    expect(reply.headers['Content-Type']).toBeUndefined();
    expect(handle({ method: 'OPTIONS', headers: { origin: 'null' } }).status).toBe(403);
    expect(post({ jsonrpc: '2.0', method: 'notifications/initialized' }).headers['Content-Type']).toBeUndefined();
  });

  test('replies are application/json and not cached', () => {
    const reply = post({ jsonrpc: '2.0', id: 1, method: 'ping' });
    expect(reply.headers['Content-Type']).toMatch(/^application\/json/);
    expect(reply.headers['Cache-Control']).toBe('no-store');
  });

  test('Origin: https and loopback are accepted; others get 403', () => {
    const ping = { jsonrpc: '2.0', id: 1, method: 'ping' };
    expect(post(ping, { origin: 'https://claude.ai' }).status).toBe(200);
    expect(post(ping, { origin: 'https://chatgpt.com' }).status).toBe(200);
    expect(post(ping, { origin: 'http://localhost:6274' }).status).toBe(200);
    expect(post(ping, { origin: 'http://evil.example' }).status).toBe(403);
    expect(post(ping, { origin: 'null' }).status).toBe(403);
  });

  test('wrong content type, oversize body, bad JSON and batches are refused', () => {
    expect(handle({ method: 'POST', headers: { 'content-type': 'text/plain' }, body: '{}' }).status).toBe(415);
    const big = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping', params: { pad: 'x'.repeat(MAX_BODY_BYTES) } });
    expect(handle({ method: 'POST', headers: JSON_HEADERS, body: big }).status).toBe(413);
    const bad = handle({ method: 'POST', headers: JSON_HEADERS, body: '{"jsonrpc":' });
    expect(bad.status).toBe(400);
    expect(JSON.parse(bad.body).error.code).toBe(-32700);
    const batch = handle({ method: 'POST', headers: JSON_HEADERS, body: '[{"jsonrpc":"2.0","id":1,"method":"ping"}]' });
    expect(batch.status).toBe(400);
    expect(JSON.parse(batch.body).error.code).toBe(-32600);
  });

  test('malformed messages get invalid-request errors; client responses get 202', () => {
    expect(post({ id: 1, method: 'ping' }).json.error.code).toBe(-32600);
    expect(post({ jsonrpc: '2.0', id: {}, method: 'ping' }).json.error.code).toBe(-32600);
    expect(post({ jsonrpc: '2.0', id: 1, method: 'ping', params: [1] }).json.error.code).toBe(-32602);
    expect(post({ jsonrpc: '2.0', id: 1, result: {} }).status).toBe(202);
  });

  test('each client has a POST budget even for invalid JSON and discovery', () => {
    let time = 0;
    const { handle } = server({ callsPerMinute: 2, clock: () => time });
    const ping = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping' });
    const send = (clientIp, body) => handle({ method: 'POST', headers: JSON_HEADERS, clientIp, body });
    expect(send('192.0.2.1', '{').status).toBe(400);
    expect(send('192.0.2.1', JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list' })).status).toBe(200);
    const limited = send('192.0.2.1', ping);
    expect(limited.status).toBe(429);
    expect(limited.headers['Retry-After']).toBe('60');
    expect(limited.headers['Access-Control-Expose-Headers']).toContain('Retry-After');
    expect(send('192.0.2.2', ping).status).toBe(200);
    time = 60000;
    expect(send('192.0.2.1', ping).status).toBe(200);
  });

  test('requests exceeding the nesting limit are refused, including metadata', () => {
    const nested = Array.from({ length: 10 }).reduce(value => ({ child: value }), {});
    const reply = post({ jsonrpc: '2.0', id: 1, method: 'ping', params: { _meta: nested } });
    expect(reply.status).toBe(400);
    expect(reply.json.error.message).toMatch(/nesting/i);
  });

  test('numeric bounds require finite values and string length is checked before pattern', () => {
    const { validate } = require('../../mcp-server/validate');
    const schema = { type: 'object', properties: {
      n: { type: 'number' }, s: { type: 'string', maxLength: 2, pattern: '^a+$' },
    } };
    for (const n of [NaN, Infinity, -Infinity]) expect(validate(schema, { n })).toMatch(/finite/);
    expect(validate(schema, { s: 'bbb' })).toMatch(/at most 2 characters/);
  });

  test('only accepted tool inputs are hashed', () => {
    const tool = TOOLS.find(t => t.name === 'weather_window');
    const limited = server({ callsPerMinute: 2, clock: () => 0 });
    const hash = jest.spyOn(require('node:crypto'), 'createHash');
    try {
      expect(limited.call(tool.name, {}).isError).toBe(true);
      expect(hash).not.toHaveBeenCalled();
      expect(limited.call(tool.name, tool.example).structuredContent.input_hash).toMatch(/^sha256:/);
      expect(limited.post({ jsonrpc: '2.0', id: 1, method: 'tools/call',
        params: { name: tool.name, arguments: tool.example } }).status).toBe(429);
      expect(hash).toHaveBeenCalledTimes(1);
    } finally {
      hash.mockRestore();
    }
  });

  test('log lines carry tool, timing and status', () => {
    const lines = [];
    const { call } = server({ log: entry => lines.push(entry) });
    const tool = TOOLS[3];
    call(tool.name, tool.example);
    expect(lines).toHaveLength(1);
    expect(Object.keys(lines[0]).sort()).toEqual(['duration_ms', 'event', 'status', 'tool']);
    expect(lines[0].status).toBe('ok');
    expect(JSON.stringify(lines[0])).not.toContain('monthly_oil_rate_bopd');
  });
});

describe('Node adapter used by the Vercel function', () => {
  function fakeResponse() {
    return {
      headers: {},
      setHeader(name, value) { this.headers[name.toLowerCase()] = value; },
      end(body) { this.body = body; this.done = true; },
    };
  }
  const quiet = nodeHandler({ env: {}, log: () => {} });

  test('reads a streamed body', async () => {
    const req = Readable.from([Buffer.from(JSON.stringify({ jsonrpc: '2.0', id: 7, method: 'tools/list' }))]);
    req.method = 'POST';
    req.headers = JSON_HEADERS;
    const res = fakeResponse();
    await quiet(req, res);
    expect(res.statusCode).toBe(200);
    expect(JSON.parse(res.body).result.tools).toHaveLength(19);
    expect(res.headers['content-type']).toMatch(/^application\/json/);
  });

  test('prefers the raw stream without accessing a platform body getter', async () => {
    const req = Readable.from([Buffer.from(JSON.stringify({ jsonrpc: '2.0', id: 8, method: 'ping' }))]);
    req.method = 'POST';
    req.headers = JSON_HEADERS;
    const get = jest.fn(() => { throw new Error('Unexpected body parser'); });
    Object.defineProperty(req, 'body', { get });
    const res = fakeResponse();
    await quiet(req, res);
    expect(JSON.parse(res.body)).toEqual({ jsonrpc: '2.0', id: 8, result: {} });
    expect(get).not.toHaveBeenCalled();
  });

  test('rejects oversize content-length before opening the body', async () => {
    const req = { method: 'POST', headers: { ...JSON_HEADERS, 'content-length': String(MAX_BODY_BYTES + 1) } };
    const res = fakeResponse();
    await quiet(req, res);
    expect(res.statusCode).toBe(413);
  });

  test('rejects a chunked body over the byte limit before end of stream', async () => {
    const { PassThrough } = require('node:stream');
    const req = new PassThrough();
    req.method = 'POST';
    req.headers = JSON_HEADERS;
    const res = fakeResponse();
    const finished = quiet(req, res);
    try {
      req.write(Buffer.alloc(MAX_BODY_BYTES));
      req.write(Buffer.alloc(1));
      await new Promise(resolve => setImmediate(resolve));
      expect(res.statusCode).toBe(413);
    } finally {
      req.end();
      await finished;
    }
  });

  test('only Vercel-supplied client addresses are trusted behind its proxy', async () => {
    const ping = Buffer.from(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping' }));
    const limit = { callsPerMinute: 1, clock: () => 0 };
    const local = nodeHandler({ ...limit, env: {} });
    const vercel = nodeHandler({ ...limit, env: { VERCEL: '1' } });
    async function from(handler, forwarded) {
      const req = Readable.from([ping]);
      const read = jest.spyOn(req, 'iterator');
      req.method = 'POST';
      req.socket = { remoteAddress: '127.0.0.1' };
      req.headers = { ...JSON_HEADERS, 'x-vercel-forwarded-for': forwarded };
      const res = fakeResponse();
      await handler(req, res);
      if (res.statusCode === 429) expect(read).not.toHaveBeenCalled();
      return res.statusCode;
    }
    expect(await from(local, '192.0.2.1')).toBe(200);
    expect(await from(local, '192.0.2.2')).toBe(429);
    expect(await from(vercel, '192.0.2.1')).toBe(200);
    expect(await from(vercel, '192.0.2.2')).toBe(200);
    expect(await from(vercel, '192.0.2.1')).toBe(429);
    expect(await from(vercel, 'invalid')).toBe(200);
    expect(await from(vercel, '192.0.2.2, 192.0.2.3')).toBe(429);
  });

  test('the api/mcp.js entry point exports the handler', () => {
    expect(typeof require('../../api/mcp')).toBe('function');
    expect(require('../../api/mcp').config.api.bodyParser).toBe(false);
  });
});

describe('deployment and client configuration files', () => {
  const readJson = file => JSON.parse(fs.readFileSync(path.join(ROOT, file), 'utf8'));

  test('vercel.json bundles the data file with the function', () => {
    const vercel = readJson('vercel.json');
    expect(vercel.functions['api/mcp.js'].includeFiles).toBe('mcp-server/**');
    expect(vercel.build.env.NODEJS_HELPERS).toBe('0');
  });

  test('the Claude Code marketplace and plugin point at the endpoint', () => {
    const marketplace = readJson('.claude-plugin/marketplace.json');
    expect(marketplace.name).toBe('aceengineer');
    expect(marketplace.owner.name).toBeTruthy();
    const entry = marketplace.plugins.find(p => p.name === 'aceengineer');
    expect(entry.source).toBe('./plugins/aceengineer');
    const plugin = readJson('plugins/aceengineer/.claude-plugin/plugin.json');
    expect(plugin.name).toBe('aceengineer');
    for (const manifest of [entry, plugin]) {
      expect(manifest.description).toMatch(/nineteen read-only.*wave scatter.*collapse pressure.*DNV-RP-F101 Part B.*static stability.*mooring catenary/i);
      expect(manifest.description).toContain('instantaneous Morison pipe loads');
      expect(manifest.description).toContain('pipe wall thickness compared across ASME B31.1, B31.3, B31.4 and B31.8');
      expect(manifest.description).toContain('unfactored collapse pressure with initial ovality');
      expect(manifest.description).toContain('S-lay overbend and sagbend bending strain');
      expect(manifest.description).toContain('free thermal growth of an unrestrained length');
      expect(manifest.description).toContain('seabed or bottom pressure of a static fluid column');
      expect(manifest.description).toMatch(/two-leg sling tension/i);
    }
    const mcp = readJson('plugins/aceengineer/.mcp.json');
    expect(mcp.mcpServers.aceengineer).toEqual({ type: 'http', url: ENDPOINT });
  });

  test('the Codex snippet names the endpoint', () => {
    const toml = fs.readFileSync(path.join(ROOT, 'plugins/aceengineer/codex-config.toml'), 'utf8');
    expect(toml).toMatch(/^\[mcp_servers\.aceengineer\]$/m);
    expect(toml).toContain(`url = "${ENDPOINT}"`);
  });

  test('the /mcp/ page gives the endpoint and the add commands for each client', () => {
    const html = fs.readFileSync(path.join(ROOT, 'content/mcp/index.html'), 'utf8');
    expect(html).toContain(ENDPOINT);
    expect(html).toContain(`claude mcp add --scope user --transport http aceengineer ${ENDPOINT}`);
    expect(html).toContain('/plugin marketplace add vamseeachanta/aceengineer-website');
    expect(html).toContain('/plugin install aceengineer@aceengineer');
    expect(html).toContain('[mcp_servers.aceengineer]');
    expect(html).toContain('Model Context Protocol (MCP)');
    expect(html).toMatch(/At the time of writing[\s\S]*Settings[\s\S]*Apps and Connectors[\s\S]*Developer mode[\s\S]*No authentication/);
    expect(html).toMatch(/in a terminal/i);
    expect(html).toContain('inside a Claude Code session');
    expect(html).toContain('on a steel structure');
    expect(html).toContain('monthly average oil rates (bbl/day)');
    expect(html.indexOf('id="examples"')).toBeGreaterThan(html.indexOf('OpenAI Codex CLI'));
    expect(html).toMatch(/<h2[^>]*>Example prompts<\/h2>/);
    expect(html).not.toMatch(/Use in articles|&lt;p&gt;|\bwe\b|[\u2013\u2014]/i);
    expect(html).not.toMatch(/\b(five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen) (read-only )?(AceEngineer )?(MCP )?tools\b/i);
    expect(html).toContain('All nineteen tools are read-only');
    const [tools, examples] = html.split('id="examples"');
    expect(tools).toMatch(/morison_pipe_loads.*instantaneous.*drag.*inertia.*lift.*N\/m.*Morison/i);
    expect(examples).toMatch(/morison_pipe_loads.*0\.4239 m.*1 m\/s.*0\.5 m\/s.*1025 kg.*0\.7.*3\.29.*0\.9/);
    expect(tools).toMatch(/pipe_wall_thickness.*B31\.1, B31\.3, B31\.4 and B31\.8.*nominal wall.*No edition/);
    expect(examples).toMatch(/pipe_wall_thickness.*323\.9 mm.*10 MPa.*100 &deg;C.*3 mm.*118 MPa.*138 MPa/);
    expect(tools).toMatch(/ovality_collapse.*initial ovality.*first positive root.*No design factors.*EPRG 2022 Equation \(3\)/);
    expect(examples).toMatch(/ovality_collapse.*0\.3239 m.*0\.0159 m.*450 MPa.*207000 MPa.*0\.3.*0\.005/);
    expect(tools).toMatch(/slay_strain.*overbend and sagbend.*assumed allowable of 0\.5%.*PASS or FAIL/);
    expect(examples).toMatch(/slay_strain.*0\.32385 m.*200 m.*150 m.*0\.5%/);
    expect(tools).toMatch(/thermal_growth.*unrestrained length in m and mm.*buckling are excluded.*OpenStax/);
    expect(examples).toMatch(/thermal_growth.*12 km.*85 &deg;C.*1\.17e-5/);
    expect(tools).toMatch(/seabed_pressure.*static column.*Pa, MPa, bar and psi.*absolute only when/);
    expect(examples).toMatch(/seabed_pressure.*1500 m.*1025 kg.*9\.81.*101325 Pa/);
    expect(tools).toMatch(/sling_tension.*centered.*from vertical.*static equilibrium/i);
    expect(examples).toMatch(/sling_tension.*100 kN.*30 degrees from vertical/);
    expect(tools).toMatch(/corrosion_capacity.*remaining burst capacity.*0\.85.*DNV-RP-F101 Part B/i);
    expect(examples).toMatch(/corrosion_capacity.*0\.375 in.*0\.15 in.*8 in.*66700 psi/);
    expect(tools).toMatch(/pipe_collapse.*ovality.*API RP 1111 Equation \(10\)/);
    expect(examples).toMatch(/pipe_collapse.*207000 MPa.*0\.3/);
    for (const tool of TOOLS) {
      expect(tools).toContain(tool.name);
      expect(examples).toContain(tool.name);
    }
  });
});
