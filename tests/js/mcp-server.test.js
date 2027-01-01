/**
 * Public read-only MCP endpoint (api/mcp.js -> mcp-server/server.js).
 *
 * The fixture records the digitalmodel baseline and independent reference
 * calculations for the corrected engineering cases.
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { Readable } = require('stream');
const {
  createHandler, nodeHandler, TOOLS, INSTRUCTIONS, NOTICE, ENDPOINT, MAX_BODY_BYTES, LEGACY_VERSIONS,
} = require('../../mcp-server/server');
const { pyRound, fsum, percentile, ulp } = require('../../mcp-server/numeric');
const { pageLocals } = require('../../mcp-server/catalog');
const { statedToolCount } = require('./fixtures/tool-count-text');
const { discover, fields } = require('../mcp-acceptance/discovery');
const { listLimit, formatCount, toolProblems, totalProblem } = require('../mcp-acceptance/list-limit');
const LIST_LIMIT = listLimit(discover(createHandler, false).tools);

const ROOT = path.join(__dirname, '..', '..');
const golden = require('./fixtures/mcp-golden');
const { residualTolerances, withinGoldenTolerance } = require('../../scripts/mcp-parity/tolerances');
const { followCatalogue } = require('../../scripts/mcp-live-check');

// tools/list order as published before the list was generated from the tool modules.
const FIRST_TOOLS = [
  'sn_fatigue_life', 'weather_window', 'cathodic_protection_anode_design', 'decline_and_eur', 'bsee_production_lookup',
  'pipe_burst', 'submerged_pipe_weight', 'mooring_catenary', 'scatter_workability', 'stability_weight',
  'pipe_collapse', 'corrosion_capacity', 'sling_tension', 'morison_pipe_loads', 'propagating_buckle',
  'current_drag', 'tank_sloshing_period', 'wind_lcoe', 'cost_escalation_factor',
];
// Per-tool input cases for tools added later: tests/js/mcp-tools/<tool>.js exports
// { badInputs: [[label, mutate, pattern], ...], overflowFields: [field, ...] }, and `uncited: true`
// when the method has no code clause to cite.
const TOOL_CASES_DIR = path.join(__dirname, 'mcp-tools');
const TOOL_CASES = Object.fromEntries(fs.readdirSync(TOOL_CASES_DIR).filter(f => f.endsWith('.js'))
  .map(f => [f.slice(0, -3), require(path.join(TOOL_CASES_DIR, f))]));
// Tools whose method has no code clause to cite. Every other tool must publish citations.
const UNCITED = ['cost_escalation_factor', 'semisub_stability',
  ...Object.keys(TOOL_CASES).filter(name => TOOL_CASES[name].uncited === true)];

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

function expectClose(actual, expected, where, residuals = {}) {
  if (typeof expected === 'number') {
    expect(Number.isFinite(actual)).toBe(true);
    if (Number.isInteger(expected) && Math.abs(expected) < 2 ** 53 && Number.isInteger(actual) && !where.includes('_bopd')) {
      // integers that are counts or volumes must match exactly
      if (/(oil_bbl|gas_mcf|water_bbl|year|months|number_of|cycles|mass|initial_current|final_current)$/.test(where)) {
        expect([where, actual]).toEqual([where, expected]);
        return;
      }
    }
    if (!withinGoldenTolerance(actual, expected, where, residuals)) {
      throw new Error(`${where}: ${actual} differs from ${expected}`);
    }
    return;
  }
  if (Array.isArray(expected)) {
    expect([where, Array.isArray(actual) && actual.length]).toEqual([where, expected.length]);
    expected.forEach((item, i) => expectClose(actual[i], item, `${where}.${i}`, residuals));
    return;
  }
  if (expected && typeof expected === 'object') {
    expect([where, Object.keys(actual).sort()]).toEqual([where, Object.keys(expected).sort()]);
    for (const key of Object.keys(expected)) expectClose(actual[key], expected[key], `${where}.${key}`, residuals);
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
  test('a pure head moment supplies both closure scales and leaves other fields strict', () => {
    const limits = residualTolerances('lateral_pile_response', {
      head_shear_kn: 0, head_moment_kn_m: -500, embedded_length_m: 25,
    });
    const expected = { moment_balance_kn_m: 0, force_balance_kn: 0, max_moment_depth_m: 0 };
    const check = changes => expectClose({ ...expected, ...changes }, expected, 'result', limits);
    check({ moment_balance_kn_m: 4e-7, force_balance_kn: 1e-8 });
    expect(() => check({ moment_balance_kn_m: 0.5 })).toThrow(/moment_balance_kn_m/);
    expect(() => check({ force_balance_kn: 3e-8 })).toThrow(/force_balance_kn/);
    expect(() => check({ max_moment_depth_m: 1e-15 })).toThrow(/max_moment_depth_m/);
  });

  // One server per tool keeps each tool's calls under the per-client rate limit
  // however many tools and cases there are.
  const servers = new Map();
  const call = (name, args) => {
    if (!servers.has(name)) servers.set(name, server());
    return servers.get(name).call(name, args);
  };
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
    // find_tool: the count follows catalogue.json and the matches are compared by order, not score.
    const [actual, expected, diffs] = followCatalogue(tool, envelope.result, c.outcome.result);
    expect(diffs).toEqual([]);
    expectClose(stripReworded(actual), stripReworded(expected), 'result', residualTolerances(tool, c.arguments));
    // Preserve the adjacent floating-point ratios around 15 even within the pressure tolerance.
    if (tool === 'pipe_burst') expect(envelope.result.d_over_t).toBe(c.outcome.result.d_over_t);
    expect(envelope.warnings).toEqual(c.outcome.warnings);
    expect(envelope.method.references).toEqual(c.outcome.references);
    expect(JSON.parse(result.content[0].text)).toEqual(envelope);
  });
});

describe('wiki citations in tools/call', () => {
  // Public identity fields from llm-wiki #1143, including the edition fixes in #1142.
  // The pinned values keep this check independent of the server in public CI.
  const digitalmodel = {
    code_id: 'digitalmodel', publisher: 'digitalmodel', revision: '5b20ebaf1636a11b0093d25e7dba196b20ca1df6',
    wiki_path: 'wikis/engineering/wiki/sources/digitalmodel-examples.md',
  };
  const website = {
    code_id: 'aceengineer-website', publisher: 'aceengineer-website', revision: '12e8cbbab535bcf4321e11b54e4619237cbd2b5e',
    wiki_path: 'wikis/engineering/wiki/sources/aceengineer-website-examples.md',
  };
  const api = {
    code_id: 'api-rp-1111-4t', publisher: 'API', revision: '2009',
    wiki_path: 'wikis/pipeline-engineering/wiki/standards/api-rp-1111-4t.md',
  };
  const b401 = {
    code_id: 'dnv-rp-b401', publisher: 'DNV', revision: '2010-10, amended 2011-04',
    wiki_path: 'wikis/engineering-standards/wiki/standards/dnv-rp-b401.md',
  };
  const c203 = {
    code_id: 'dnv-rp-c203', publisher: 'DNV', revision: '2011-10',
    wiki_path: 'wikis/engineering-standards/wiki/datasets/dnv-rp-c203-2011-sn/README.md',
  };
  const n001 = {
    code_id: 'dnvgl-st-n001', publisher: 'DNV GL (now DNV)', revision: '2016-06',
    wiki_path: 'wikis/engineering-standards/wiki/standards/dnvgl-st-n001.md',
  };

  // With LLM_WIKI_PATH set, also compare the three flat fields checked by
  // digitalmodel.citations.validate_citation and confirm each software heading.
  function checkPage(page, section) {
    const text = fs.readFileSync(path.join(process.env.LLM_WIKI_PATH, page.wiki_path), 'utf8');
    const header = /^---\r?\n([\s\S]*?)\r?\n---\r?\n/.exec(text);
    expect(header).not.toBeNull();
    const lines = header[1].split(/\r?\n/);
    for (const field of ['code_id', 'publisher', 'revision']) {
      const line = lines.find(s => s.startsWith(field + ':'));
      expect(line?.slice(field.length + 1).trim().replace(/^"(.*)"$/, '$1')).toBe(page[field]);
    }
    if (page === digitalmodel || page === website) {
      expect(text.split(/\r?\n/).includes('## ' + section)).toBe(true);
    }
  }

  // The software pages use the tool name as their section heading.
  test.each([
    ['submerged_pipe_weight', digitalmodel],
    ['stability_weight', digitalmodel],
    ['pipe_collapse', { ...api, section: '4.3.2.1, equation (10)' }, digitalmodel],
    ['corrosion_capacity', digitalmodel],
    ['mooring_catenary', digitalmodel],
    ['scatter_workability', digitalmodel],
    ['sling_tension', digitalmodel],
    ['morison_pipe_loads', digitalmodel],
    ['decline_and_eur', website],
    ['bsee_production_lookup', website],
    ['pipe_burst', { ...api, section: '4.3.1, equations (4) and (5)' }],
    ['sn_fatigue_life', { ...c203, section: 'Sec. 2.4, Table 2-1' }],
    ['weather_window', { ...n001, section: '2.6.7.1' }],
    ['cathodic_protection_anode_design',
      { ...b401, section: 'Sec. 7.7 to 7.9, 5.4.1; Tables 10-6 to 10-8' },
      { ...b401, section: 'Sec. 7.9.3 to 7.9.6 (depleted geometry)' }],
  ])('%s cites the expected pages and sections', (name, ...expected) => {
    const tool = TOOLS.find(t => t.name === name);
    const { method } = server().call(name, tool.example).structuredContent;
    const records = (method.citations || []).filter(c => 'wiki_path' in c);
    expect(records).toHaveLength(expected.length);
    expected.forEach((page, i) => {
      const section = page.section ?? name;
      expect(records[i]).toMatchObject({ ...page, section, source_sibling: 'generic' });
      if (process.env.LLM_WIKI_PATH) checkPage(page, section);
    });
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

  test('ulp matches Python math.ulp', () => {
    // Values from CPython 3.12 math.ulp.
    expect(ulp(1)).toBe(2 ** -52);
    expect(ulp(-2)).toBe(2 ** -51);
    expect(ulp(30700.8)).toBe(2 ** -38);
    expect(ulp(0)).toBe(5e-324);
    expect(ulp(Number.MAX_VALUE)).toBe(2 ** 971);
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
    expect(json.result.capabilities).toEqual({ tools: { listChanged: false }, prompts: { listChanged: false } });
    expect(json.result.serverInfo).toMatchObject({
      name: 'aceengineer', version: require('../../package.json').version, title: 'Deckhand',
      description: expect.stringMatching(/read-only.*screening/i),
    });
    expect(json.result.instructions).toBe(INSTRUCTIONS);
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

  // Each tool is judged by its own entry: the larger of 1,300 and its skeleton + 250 (at most 1,800), or its recorded
  // size if it is in EXCEPTIONS (list-limit.js).
  test('every tools/list entry stays within its own limit', () => {
    expect(toolProblems(discover(createHandler, false).tools)).toEqual([]);
  });

  // The whole reply: the sum of the per-tool limits plus a fixed allowance (list-limit.js). A new tool edits no limit.
  test.each([{}, { _meta: MODERN_META }])(`tools/list plus server instructions stay within ${formatCount(LIST_LIMIT)} characters (%j)`, params => {
    const response = post({ jsonrpc: '2.0', id: 1, method: 'tools/list', params });
    expect(response.json.result.tools.map(t => t.name)).toEqual(TOOLS.map(t => t.name));
    expect(response.body).not.toContain('undefined');
    const method = params._meta ? 'server/discover' : 'initialize';
    const { instructions } = post({ jsonrpc: '2.0', id: 1, method, params }).json.result;
    expect(totalProblem(response.json.result.tools, response.body.length + instructions.length)).toBe('');

    const tools = response.json.result.tools;
    // The order published before the list was generated is kept; later tools follow.
    expect(tools.slice(0, FIRST_TOOLS.length).map(t => t.name)).toEqual(FIRST_TOOLS);
    const files = fs.readdirSync(path.join(ROOT, 'mcp-server', 'tools')).filter(f => f.endsWith('.js') && f !== 'common.js');
    expect(tools).toHaveLength(files.length);
    expect(new Set(tools.map(tool => tool.title)).size).toBe(tools.length);
    for (const tool of tools) {
      expect(tool.title).toMatch(/^\S[^_\n]{1,30}\S$/);
      expect(tool.name.length).toBeLessThanOrEqual(64);
      expect(tool.inputSchema.type).toBe('object');
      expect(tool.inputSchema.additionalProperties).toBe(false);
      expect(tool.annotations).toEqual({ readOnlyHint: true, destructiveHint: false, openWorldHint: false });
      const source = TOOLS.find(t => t.name === tool.name);
      expect(tool.description).toBe(source.listDescription || source.description);
    }
  });

  test('tools/list shortens numeric bounds without changing text or the parsed pump limit', () => {
    const id = 'keep "maximum":100000 in text';
    const { body, json } = post({ jsonrpc: '2.0', id, method: 'tools/list' });
    expect(json.id).toBe(id);
    const fire = json.result.tools.find(t => t.name === 'fire_water_demand');
    expect(fields(fire.inputSchema)['$.pump_systems[].flow_m3_h'].maximum).toBe(100000);
    expect(body.length).toBeLessThan(JSON.stringify(json).length);
  });

  test('tools/list states tool limits and units', () => {
    const { json } = post({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
    const tools = json.result.tools;
    const byName = Object.fromEntries(tools.map(t => [t.name, t.description]));
    expect(byName.sn_fatigue_life).toMatch(/DNV-RP-C203/);
    expect(byName.weather_window).toMatch(/300 Hs points/);
    expect(byName.cathodic_protection_anode_design).toMatch(/DNV-RP-B401/);
    expect(byName.decline_and_eur).toMatch(/Arps/);
    expect(byName.bsee_production_lookup).toMatch(/BSEE OGOR-A/);
    expect(byName.pipe_burst).toMatch(/unfactored.*burst pressure/i);
    expect(byName.propagating_buckle).toMatch(/unfactored propagating buckle pressure.*MPa.*API RP 1111 Section 4\.3\.2.*No design factor/i);
    expect(byName.pipe_collapse).toMatch(/unfactored.*collapse pressure.*MPa.*API RP 1111 Equation \(10\).*ovality/i);
    const collapse = tools.find(t => t.name === 'pipe_collapse').inputSchema;
    const units = {
      outside_diameter_m: 'm', wall_thickness_m: 'm', smys_mpa: 'MPa', youngs_modulus_mpa: 'MPa', poisson_ratio: 'dimensionless',
    };
    expect(collapse.required).toEqual(Object.keys(units));
    for (const [key, unit] of Object.entries(units)) {
      expect(collapse.properties[key].title).toContain(`[${unit}]`);
    }
    expect(byName.corrosion_capacity).toMatch(/remaining burst capacity.*psi.*DNV-RP-F101 Part B.*0\.85/i);
    const corrosion = tools.find(t => t.name === 'corrosion_capacity').inputSchema;
    expect(corrosion.required).toEqual([
      'outside_diameter_in', 'wall_thickness_in', 'defect_depth_in', 'defect_length_in', 'smts_psi', 'pipe_temperature_c',
    ]);
    for (const key of corrosion.required) {
      expect(corrosion.properties[key].title).toContain({ smts_psi: '[psi]', pipe_temperature_c: '[degC]' }[key] || '[in]');
    }
    expect(byName.submerged_pipe_weight).toMatch(/DNV-RP-F109.*N\/m/);
    expect(byName.morison_pipe_loads).toMatch(/instantaneous.*drag.*inertia.*lift.*N\/m.*Morison/i);
    const morison = tools.find(t => t.name === 'morison_pipe_loads').inputSchema;
    const morisonUnits = {
      coated_diameter_m: 'm', water_velocity_m_s: 'm/s', water_acceleration_m_s2: 'm/s2', water_density_kg_m3: 'kg/m3',
      cd: 'dimensionless', cm: 'dimensionless', cl: 'dimensionless',
    };
    expect(morison.required).toEqual(Object.keys(morisonUnits));
    const morisonFields = fields(morison);
    for (const [key, unit] of Object.entries(morisonUnits)) {
      expect(morisonFields[`$.${key}`].unit).toBe(unit);
    }
    expect(byName.sling_tension).toMatch(/centered.*from vertical.*kN/i);
    const sling = tools.find(t => t.name === 'sling_tension').inputSchema;
    expect(sling.required).toEqual(['load_kn', 'angle_from_vertical_deg']);
    expect(sling.properties.load_kn).toMatchObject({ type: 'number', exclusiveMinimum: 0 });
    expect(sling.properties.load_kn.title).toContain('[kN]');
    expect(sling.properties.angle_from_vertical_deg).toMatchObject({ type: 'number', minimum: 0, exclusiveMaximum: 90 });
    expect(sling.properties.angle_from_vertical_deg.title).toContain('[degrees]');
    expect(byName.mooring_catenary).toMatch(/inextensible.*LibreTexts §19\.3/);
    expect(byName.scatter_workability).toMatch(/percentage.*wave scatter diagram/i);
    expect(byName.stability_weight).toMatch(/DNV-RP-F109 §3\.6\.2.*static.*N\/m/i);
    const stability = tools.find(t => t.name === 'stability_weight').inputSchema;
    expect(stability.required).toEqual([
      'submerged_weight_n_per_m', 'horizontal_peak_n_per_m', 'lift_peak_n_per_m', 'mu_soil', 'gamma_sc',
    ]);
    for (const key of [...stability.required, 'passive_resistance_n_per_m']) {
      expect(stability.properties[key].title).toContain(key.endsWith('_n_per_m') ? '[N/m]' : '[dimensionless]');
    }
    expect(stability.properties.passive_resistance_basis.enum).toEqual(['initial_penetration', 'prior_loading']);
    const scatter = tools.find(t => t.name === 'scatter_workability').inputSchema;
    expect(scatter.required).toEqual(['Hs', 'Tp', 'counts', 'limits']);
    for (const [key, unit] of Object.entries({ Hs: 'm', Tp: 's', counts: 'dimensionless', limits: 'm' })) {
      expect(scatter.properties[key].title).toContain(`[${unit}]`);
    }
    const schema = tools.find(t => t.name === 'mooring_catenary').inputSchema;
    expect(schema.required).toEqual(['horizontal_tension_kn', 'height_m', 'length_m', 'submerged_weight_kg_per_m']);
    for (const [key, unit] of Object.entries({ horizontal_tension_kn: 'kN', height_m: 'm', length_m: 'm', submerged_weight_kg_per_m: 'kg/m' })) {
      expect(schema.properties[key].title).toContain(`[${unit}]`);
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
    expect(json.result.instructions).toBe(INSTRUCTIONS);
    expect(json.result._meta['io.modelcontextprotocol/serverInfo']).toMatchObject({
      name: 'aceengineer', title: 'Deckhand', description: expect.stringMatching(/read-only.*screening/i),
    });
    expect(json.result.cacheScope).toBe('public');
    expect(json.result.ttlMs).toBeGreaterThan(0);
  });

  test('tools/list and tools/call carry resultType', () => {
    const list = post(request('tools/list'), { 'mcp-protocol-version': '2026-07-28', 'mcp-method': 'tools/list' }).json.result;
    expect(list.resultType).toBe('complete');
    expect(list.tools).toHaveLength(TOOLS.length);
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

  test('prompts/get rejects a conflicting Mcp-Name before returning the prompt', () => {
    const name = 'pipeline_wall_check_steps';
    const headers = { 'mcp-protocol-version': '2026-07-28', 'mcp-method': 'prompts/get' };
    const get = header => post(request('prompts/get', { name }), { ...headers, 'mcp-name': header });
    const reply = get('other');
    expect(reply.status).toBe(400);
    expect(reply.json.error.code).toBe(-32020);
    expect(reply.json.result).toBeUndefined();
    expect(get(name).json.result.resultType).toBe('complete');
    expect(get(`=?base64?${Buffer.from(name).toString('base64')}?=`).json.result.resultType).toBe('complete');
    expect(get('=?base64?%%%?=').status).toBe(400);
    expect(post(request('prompts/get', { name }), { ...headers, 'Mcp-Name': 'other' }).status).toBe(400);
    expect(get([name, 'other']).status).toBe(400);
    expect(post(request('prompts/get', { name }), headers).status).toBe(400);
  });

  test('prompt arguments must be an object of known text fields', () => {
    const name = 'pipeline_wall_check_steps';
    const get = args => post(request('prompts/get', { name, arguments: args }), { 'mcp-name': name }).json;
    for (const bad of [false, null, [], { pipe: 5 }, { site: true }, { unknown: 'field' }, { pipe: 'a'.repeat(501) }]) {
      expect(get(bad).error?.code).toBe(-32602);
    }
    expect(get({ pipe: 'a'.repeat(500) }).result.resultType).toBe('complete');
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

// One bad input of each kind per tool. An out-of-range SENTINEL is named back in the refusal.
const { SENTINEL } = require('./mcp-tools/_sentinel');
const BAD_INPUTS = {
  sn_fatigue_life: [
    ['missing field', a => { delete a.allowable_damage; }, /allowable_damage: field required/],
    ['unknown class', a => { a.detail_class = 'T'; }, /detail_class: must be one of/],
    ['text for a number', a => { a.thickness_mm = 'about 25'; }, /thickness_mm: must be a number/],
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
    ['unknown edition', a => { a.b401_edition = 'about 1993'; }, /b401_edition: must be one of/],
    ['resistivity out of range', a => { a.seawater_resistivity_ohm_m = SENTINEL; }, /seawater_resistivity_ohm_m: must be at most 1/],
    ['breakdown factors fall', a => { a.final_coating_breakdown_factor = 0.5; }, /must not fall from initial to mean to final/],
    ['flush dimensions on a stand-off', a => { a.anode_width_m = 0.2; }, /a stand_off anode needs anode_equivalent_radius_m/],
    ['unknown field', a => { a.client = 'x'; }, /unknown field "client": use only the fields in the tool's schema \(component, b401_edition, /],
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
    ['year as text', a => { a.first_year = 'about 2024'; }, /first_year: must be a whole number/],
  ],
  pipe_burst: [
    ['missing strength', a => { delete a.smts_mpa; }, /smts_mpa: field required/],
    ['design factor', a => { a.df_burst = 0.72; }, /unknown field/],
    ['pressure type not stated', a => { a.burst_design_factor = 0.9; a.net_internal_pressure_mpa = 25; }, /also needs pressure_type; it has no defaults/],
    ['unknown pressure type', a => { a.burst_design_factor = 0.9; a.net_internal_pressure_mpa = 25; a.pressure_type = 'operating'; }, /pressure_type: must be one of/],
    ['diameter above range', a => { a.outside_diameter_m = SENTINEL; }, /outside_diameter_m: must be at most 5/],
    ['zero wall', a => { a.wall_thickness_m = 0; }, /wall_thickness_m: must be at least 0.001/],
    ['negative bore', a => { a.outside_diameter_m = 0.3; a.wall_thickness_m = 0.2; }, /must exceed twice wall_thickness_m/],
    ['yield above tensile', a => { a.smts_mpa = 400; }, /smts_mpa must be at least smys_mpa/],
    ['strength above range', a => { a.smts_mpa = SENTINEL; }, /smts_mpa: must be at most 2000/],
    ['text strength', a => { a.smys_mpa = 'about 448'; }, /smys_mpa: must be a number/],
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
    ['text ratio', a => { a.poisson_ratio = 'about 0.3'; }, /poisson_ratio: must be a number/],
  ],
  corrosion_capacity: [
    ['missing depth', a => { delete a.defect_depth_in; }, /defect_depth_in: field required/],
    ['usage factor', a => { a.usage_factor = 0.72; }, /unknown field/],
    ['missing temperature', a => { delete a.pipe_temperature_c; }, /pipe_temperature_c: field required/],
    ['hot pipe without a reduction', a => { a.pipe_temperature_c = 80; }, /smts_reduction_psi above 0 is required/],
    ['hot pipe with a zero reduction', a => { a.pipe_temperature_c = 80; a.smts_reduction_psi = 0; }, /smts_reduction_psi above 0 is required/],
    ['reduction above the strength', a => { a.smts_reduction_psi = 70000; }, /smts_reduction_psi must be less than smts_psi/],
    ['grade X90', a => { a.smts_psi = 100800; }, /grades above X80/],
    ['diameter above range', a => { a.outside_diameter_in = SENTINEL; }, /outside_diameter_in: must be at most/],
    ['zero wall', a => { a.wall_thickness_in = 0; }, /wall_thickness_in: must be at least/],
    ['zero bore', a => { a.outside_diameter_in = 2 * a.wall_thickness_in; }, /must exceed twice wall_thickness_in/],
    ['negative depth', a => { a.defect_depth_in = -1; }, /defect_depth_in: must be at least 0/],
    ['through wall', a => { a.defect_depth_in = a.wall_thickness_in; }, /d\/t.*at most 0\.85/],
    ['negative length', a => { a.defect_length_in = -1; }, /defect_length_in: must be at least 0/],
    ['depth without length', a => { a.defect_length_in = 0; }, /defect_length_in must be positive/],
    ['excessive length', a => { a.defect_length_in = SENTINEL; }, /defect_length_in: must be at most/],
    ['text strength', a => { a.smts_psi = 'about 66700'; }, /smts_psi: must be a number/],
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
    ['text density', a => { a.water_density_kg_m3 = 'about 1025'; }, /water_density_kg_m3: must be a number/],
  ],
  mooring_catenary: [
    ['missing length', a => { delete a.length_m; }, /length_m: field required/],
    ['extra field', a => { a.stiffness = 1; }, /unknown field/],
    ['text tension', a => { a.horizontal_tension_kn = 'about 500'; }, /horizontal_tension_kn: must be a number/],
    ['zero tension', a => { a.horizontal_tension_kn = 0; }, /horizontal_tension_kn: must be at least/],
    ['excessive tension', a => { a.horizontal_tension_kn = 1e6; }, /horizontal_tension_kn: must be at most/],
    ['zero span', a => { a.height_m = 0; }, /height_m: must be at least/],
    ['excessive span', a => { a.height_m = SENTINEL; }, /height_m: must be at most/],
    ['negative length', a => { a.length_m = -1; }, /length_m: must be at least/],
    ['excessive length', a => { a.length_m = SENTINEL; }, /length_m: must be at most/],
    ['length equals height', a => { a.length_m = a.height_m; }, /length_m must exceed height_m/],
    ['too short for touchdown', a => { a.length_m = 125; }, /length_m must be at least the suspended arc length/],
    ['buoyant line', a => { a.submerged_weight_kg_per_m = -10; }, /submerged_weight_kg_per_m: must be at least/],
    ['weight below 1e-6 kN/m', a => { a.submerged_weight_kg_per_m = 0.0001; }, /submerged_weight_kg_per_m: must be at least/],
    ['excessive weight', a => { a.submerged_weight_kg_per_m = SENTINEL; }, /submerged_weight_kg_per_m: must be at most/],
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
    ['text count', a => { a.counts[0][0] = 'about 2'; }, /counts.0.0: must be a number/],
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
    ['text friction', a => { a.mu_soil = 'about 0.5'; }, /mu_soil: must be a number/],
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
    ['text load', a => { a.load_kn = 'about 100'; }, /load_kn: must be a number/],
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
    ['text velocity', a => { a.water_velocity_m_s = 'about 1'; }, /water_velocity_m_s: must be a number/],
    ['excessive reverse flow', a => { a.water_velocity_m_s = -SENTINEL; }, /water_velocity_m_s: must be at least -20/],
    ['high acceleration', a => { a.water_acceleration_m_s2 = SENTINEL; }, /water_acceleration_m_s2: must be at most 100/],
    ['negative drag coefficient', a => { a.cd = -1; }, /cd: must be at least 0/],
    ['negative inertia coefficient', a => { a.cm = -1; }, /cm: must be at least 0/],
    ['high lift coefficient', a => { a.cl = SENTINEL; }, /cl: must be at most 10/],
    ['underflowing drag and lift', a => { a.water_velocity_m_s = Number.MIN_VALUE; }, /numeric range/],
  ],
  propagating_buckle: [
    ['missing strength', a => { delete a.smys_mpa; }, /smys_mpa: field required/],
    ['design factor', a => { a.df_propagation = 1.3; }, /unknown field/],
    ['diameter above range', a => { a.outside_diameter_m = SENTINEL; }, /outside_diameter_m: must be at most 5/],
    ['zero wall', a => { a.wall_thickness_m = 0; }, /wall_thickness_m: must be at least 0.001/],
    ['negative bore', a => { a.outside_diameter_m = 0.3; a.wall_thickness_m = 0.2; }, /must exceed twice wall_thickness_m/],
    ['negative depth', a => { a.water_depth_m = -1; }, /water_depth_m: must be at least 0/],
    ['depth above range', a => { a.water_depth_m = SENTINEL; }, /water_depth_m: must be at most 4000/],
    ['fresh water density', a => { a.seawater_density_kg_m3 = 998; }, /seawater_density_kg_m3: must be at least 1000/],
    ['text strength', a => { a.smys_mpa = 'about 448'; }, /smys_mpa: must be a number/],
    ['null depth', a => { a.water_depth_m = null; }, /water_depth_m: must not be null/],
  ],
  current_drag: [
    ['missing speed', a => { delete a.current_speed_m_s; }, /current_speed_m_s: field required/],
    ['no coefficient or roughness', a => { delete a.roughness_ratio; }, /exactly one of drag_coefficient and roughness_ratio/],
    ['both coefficient and roughness', a => { a.drag_coefficient = 1; }, /exactly one of drag_coefficient and roughness_ratio/],
    ['wave height', a => { a.hs_m = 2; }, /unknown field/],
    ['negative speed', a => { a.current_speed_m_s = -1; }, /current_speed_m_s: must be at least 0/],
    ['zero diameter', a => { a.diameter_m = 0; }, /diameter_m: must be at least 0\.001/],
    ['roughness in millimetres', a => { a.roughness_ratio = 3; }, /roughness_ratio: must be at most 0\.1/],
    ['zero coefficient', a => { delete a.roughness_ratio; a.drag_coefficient = 0; }, /drag_coefficient: must be greater than 0/],
    ['density above range', a => { a.water_density_kg_m3 = SENTINEL; }, /water_density_kg_m3: must be at most 1100/],
    ['text diameter', a => { a.diameter_m = 'about 1.2'; }, /diameter_m: must be a number/],
    ['underflowing drag', a => { a.current_speed_m_s = Number.MIN_VALUE; }, /numeric range/],
  ],
  tank_sloshing_period: [
    ['missing diameter', a => { delete a.tank_diameter_m; }, /tank_diameter_m: field required/],
    ['tank length', a => { a.length_m = 10; }, /unknown field/],
    ['empty tank', a => { a.liquid_height_m = 0; }, /liquid_height_m: must be at least 0\.1/],
    ['negative diameter', a => { a.tank_diameter_m = -40; }, /tank_diameter_m: must be at least 1/],
    ['diameter in millimetres', a => { a.tank_diameter_m = SENTINEL; }, /tank_diameter_m: must be at most 200/],
    ['height above range', a => { a.liquid_height_m = 101; }, /liquid_height_m: must be at most 100/],
    ['text height', a => { a.liquid_height_m = 'about 20'; }, /liquid_height_m: must be a number/],
    ['null diameter', a => { a.tank_diameter_m = null; }, /tank_diameter_m: must not be null/],
  ],
  wind_lcoe: [
    ['missing charge rate', a => { delete a.fixed_charge_rate_percent; }, /fixed_charge_rate_percent: field required/],
    ['missing operating cost', a => { delete a.opex_usd_per_kw_yr; }, /opex_usd_per_kw_yr: field required/],
    ['discount rate', a => { a.discount_rate = 0.05; }, /unknown field/],
    ['no energy', a => { a.net_energy_mwh_per_mw_yr = 0; }, /net_energy_mwh_per_mw_yr: must be at least 1/],
    ['energy above full output', a => { a.net_energy_mwh_per_mw_yr = SENTINEL; }, /net_energy_mwh_per_mw_yr: must be at most 8760/],
    ['negative capital cost', a => { a.capex_usd_per_kw = -1; }, /capex_usd_per_kw: must be at least 0/],
    ['text capital cost', a => { a.capex_usd_per_kw = 'about 5411'; }, /capex_usd_per_kw: must be a number/],
    ['null operating cost', a => { a.opex_usd_per_kw_yr = null; }, /opex_usd_per_kw_yr: must not be null/],
  ],
  cost_escalation_factor: [
    ['missing amount', a => { delete a.amount_usd; }, /amount_usd: field required/],
    ['missing target year', a => { delete a.target_year; }, /target_year: field required/],
    ['currency', a => { a.currency = 'GBP'; }, /unknown field/],
    ['negative amount', a => { a.amount_usd = -1; }, /amount_usd: must be at least 0/],
    ['year before coverage', a => { a.base_year = 1997; }, /base_year: must be at least 1998/],
    ['year after coverage', a => { a.target_year = 2027; }, /target_year: must be at most 2026/],
    ['fraction of a year', a => { a.base_year = 2010.5; }, /base_year: must be a whole number/],
    ['year as text', a => { a.base_year = 'about 2010'; }, /base_year: must be a whole number/],
  ],
};
for (const [name, cases] of Object.entries(TOOL_CASES)) {
  if (name.startsWith('_')) continue;
  if (BAD_INPUTS[name]) throw new Error(`${name}: bad inputs are listed twice`);
  BAD_INPUTS[name] = cases.badInputs;
}

describe('tools/call refuses bad input with a clear tool error', () => {
  const { call } = server();
  test('every tool has refused-input cases', () => {
    for (const tool of TOOLS) expect([tool.name, (BAD_INPUTS[tool.name] || []).length > 0]).toEqual([tool.name, true]);
  });

  for (const tool of TOOLS) {
    // A server per tool: each has its own per-client rate budget.
    const { call } = server();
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
      // A number refused at the schema is named back with its unit, so that the caller can see what was read.
      if (/: must be (at least|at most|greater than|less than)/.test(text) && JSON.stringify(args).includes(String(SENTINEL))) {
        expect(text).toMatch(/received -?98765\.43\b/);
      }
      expect(text).not.toMatch(/\bat \S+:\d+:\d+/); // no stack frames
    });
  }

  test.each([
    ['pipe_burst', 'smys_mpa'],
    ['pipe_collapse', 'youngs_modulus_mpa'],
    ['corrosion_capacity', 'defect_depth_in'],
    ['submerged_pipe_weight', 'outside_diameter_m'],
    ['mooring_catenary', 'horizontal_tension_kn'],
    ['scatter_workability', 'limits'],
    ['stability_weight', 'gamma_sc'],
    ['sling_tension', 'load_kn'],
    ['sling_tension', 'angle_from_vertical_deg'],
    ['morison_pipe_loads', 'water_velocity_m_s'],
    ['tank_sloshing_period', 'tank_diameter_m'],
    ['current_drag', 'current_speed_m_s'],
    ['propagating_buckle', 'water_depth_m'],
    ['wind_lcoe', 'capex_usd_per_kw'],
    ['cost_escalation_factor', 'amount_usd'],
    ...Object.entries(TOOL_CASES).filter(([name]) => !name.startsWith('_'))
      .flatMap(([name, cases]) => (cases.overflowFields || []).map(field => [name, field])),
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
    expect(envelope.code.ported_from.functions).toEqual([
      'digitalmodel.subsea.pipeline.pipeline_pressure_workflow.api_burst_pressure',
      'digitalmodel.subsea.pipeline.pipeline_pressure_workflow.api_internal_pressure_check',
    ]);
    expect(envelope.method.description).toContain('D/t <= 15');
    expect(envelope.assumptions.join(' ')).toContain('digitalmodel selects the thick-wall form at D/t = 15');
    const checked = server().call('pipe_burst', { ...args, burst_design_factor: 0.9, net_internal_pressure_mpa: 28, pressure_type: 'design_pressure' }).structuredContent;
    expect(checked.method.description).toMatch(/f_d p_b for the hydrostatic test pressure, 0\.80 f_d p_b for the design pressure/);
    expect(checked.assumptions.join(' ')).toMatch(/weld joint factor.*1\.0.*without the corrosion allowance/);
    // Issue #373: the result names no default factor, so a client cannot pick one up from it.
    expect(envelope.assumptions.join(' ')).toMatch(/no burst design factor.*no default factor/i);
    expect(envelope.assumptions.join(' ')).not.toMatch(/0\.72/);
    expect(envelope.validity_range.join(' ')).toContain('MPa');
  });

  test('pipe_collapse reports the unfactored interaction pressure and its limits', () => {
    const tool = TOOLS.find(t => t.name === 'pipe_collapse');
    const envelope = server().call(tool.name, tool.example).structuredContent;
    expect(envelope.code.ported_from.functions).toContain('digitalmodel.subsea.pipeline.pipeline_pressure.api_collapse_pressure');
    expect(envelope.method.citations[0]).toMatchObject({ code_id: 'api-rp-1111', section: '4.3.2.1, equations (9) to (12)', revision: '2009' });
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
    expect(envelope.method.citations[0]).toMatchObject({ code_id: 'dnv-rp-f101', section: 'Part B, 8.2, step 1; 1.8; 2.6', revision: '2010-10' });
    expect(envelope.method.description).toMatch(/Q.*0\.31.*SMTS - smts_reduction_psi/);
    expect(envelope.assumptions.join(' ')).toMatch(/isolated.*internal pressure/i);
    expect(envelope.validity_range.join(' ')).toMatch(/d\/t <= 0\.85.*allowable pressure/i);
    expect(envelope.result).not.toHaveProperty('allowable_pressure_psi');
    const capacity = overrides => call(tool.name, { ...tool.example, ...overrides }).structuredContent.result.capacity_pressure_psi;
    expect(capacity({ defect_depth_in: 0, defect_length_in: 0 })).toBe(envelope.result.intact_pressure_psi);
    expect(capacity({ defect_depth_in: 0.2 })).toBeLessThan(envelope.result.capacity_pressure_psi);
    expect(capacity({ defect_length_in: 16 })).toBeLessThan(envelope.result.capacity_pressure_psi);
  });

  test('corrosion_capacity warns that the cold pipe calculation cannot qualify brittle fracture', () => {
    const tool = TOOLS.find(t => t.name === 'corrosion_capacity');
    const out = server().call(tool.name, {
      outside_diameter_in: 4.5, wall_thickness_in: 0.237, defect_depth_in: 0.1,
      defect_length_in: 6, smts_psi: 66700, pipe_temperature_c: -50,
    }).structuredContent;
    expect(out.result.capacity_pressure_psi).toBeCloseTo(4897.38, 2);
    expect(out.warnings.join(' ')).toMatch(/do not use.*brittle fracture/i);
    expect(out.assumptions.join(' ')).toMatch(/carbon steel.*plastic collapse/i);
    expect(tool.description).toMatch(/carbon steel.*plastic collapse/i);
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
    expect(envelope.method.citations[0]).toMatchObject({ code_id: 'dnv-rp-f109', revision: '2010-10, amended 2011-11' });
  });

  test('submerged_pipe_weight accepts a bare pipe with a supplied coating density', () => {
    const bare = golden.cases.find(c => c.tool === 'submerged_pipe_weight' && c.arguments.coating_thickness_m === 0);
    const args = { ...bare.arguments, coating_density_kg_m3: 2400 };
    const envelope = server().call(bare.tool, args).structuredContent;
    expect(envelope.inputs).toEqual(args);
    expectClose(envelope.result, bare.outcome.result, 'result');
  });

  test('submerged_pipe_weight distinguishes gas specific gravity from liquid density', () => {
    const { call } = server();
    const pipe = density => call('submerged_pipe_weight', {
      outside_diameter_m: 0.508, wall_thickness_m: 0.0127, steel_density_kg_m3: 7850,
      coating_density_kg_m3: 0, coating_thickness_m: 0, contents_density_kg_m3: density, water_density_kg_m3: 1025,
    }).structuredContent;
    const warning = pipe(0.6).warnings.find(w => w.includes('contents_density_kg_m3'));
    expect(warning).toMatch(/1000 only for densities in t\/m3 or liquid specific gravity relative to water/);
    expect(warning).toMatch(/gas specific gravity is relative to air.*density.*pressure and temperature/i);
    expect(pipe(0.6 * 1.2).result.submerged_weight_n_per_m).toBeCloseTo(-514.93, 2);
    expect(pipe(0.6 * 1000).result.submerged_weight_n_per_m).toBeCloseTo(560.46, 2);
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

  test('mooring_catenary warns when the weight looks like N/m typed as kg/m (#372)', () => {
    const warning = 'The submerged weight is above 700 kg/m, heavier than 200 mm studless chain. '
      + 'Check that it is in kg/m and not N/m. submerged_weight_kn_per_m gives the weight the calculation used.';
    const call = weight => server().call('mooring_catenary', { H: 900, height: 120, length: 900, weight });
    const slip = call(1197).structuredContent;
    expect(slip.warnings).toEqual([warning]);
    expect(slip.result.submerged_weight_kn_per_m).toBeCloseTo(1197 * 9.81 / 1000, 12);
    expect(slip.result.fairlead_tension_kn).toBeGreaterThan(0);
    expect(call(700).structuredContent.warnings).toEqual([]);
    expect(call(700.001).structuredContent.warnings).toEqual([warning]);
    expect(call(122.06).structuredContent.warnings).toEqual([]);
  });

  test('mooring_catenary refuses non-finite arithmetic even when called directly', () => {
    const tool = TOOLS.find(t => t.name === 'mooring_catenary');
    expect(() => tool.compute({ ...tool.example, horizontal_tension_kn: NaN })).toThrow(/numeric range/);
    expect(() => tool.compute({ ...tool.example, height_m: 1e200 })).toThrow(/numeric range/);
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

  test('scatter_workability includes the interpolated limit and excludes a bin just above it', () => {
    const { call } = server();
    // numpy.interp gives 0.9 m at 8 s. Computing the period fraction first gives 0.8999999999999999 m.
    const args = {
      Hs: [0.9, 0.9000009], Tp: [8], counts: [[3], [7]], // the next bin is 1e-6 (relative) above the limit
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
    expect(envelope.method.citations[0]).toMatchObject({ code_id: 'dnv-rp-f109', section: '3.6.2, equations (3.38) and (3.39)', revision: '2010-10, amended 2011-11' });
    expect(envelope.method.description).toMatch(/lateral.*uplift/i);
    expect(envelope.assumptions.join(' ')).toMatch(/extreme.cycle.*passive resistance/i);
    expect(envelope.validity_range.join(' ')).toMatch(/static only.*dynamic/i);
    expect(envelope.result).toMatchObject({
      required_weight_n_per_m: 625, weight_margin_n_per_m: -25, governing_check: 'absolute_lateral', is_stable: false,
    });
  });

  test.each([
    ['uplift', 50, 110, 70, 110],
    ['absolute_lateral', 60, 20, 0, 120],
  ])('stability_weight: a factor below one cannot mask %s failure', (governing, horizontal, lift, resistance, required) => {
    const args = {
      submerged_weight_n_per_m: 100, horizontal_peak_n_per_m: horizontal, lift_peak_n_per_m: lift,
      mu_soil: 0.6, gamma_sc: 0.8,
      ...(resistance && { passive_resistance_n_per_m: resistance, passive_resistance_basis: 'prior_loading' }),
    };
    const { result, warnings } = server().call('stability_weight', args).structuredContent;
    expect(result).toMatchObject({
      is_stable: false, governing_check: governing, required_weight_n_per_m: required, weight_margin_n_per_m: 100 - required,
    });
    expect(warnings.join(' ')).toMatch(/gamma_sc.*1.*static equilibrium/i);
  });

  test('stability_weight refuses non-finite intermediate values and margin ratios', () => {
    const tool = TOOLS.find(t => t.name === 'stability_weight');
    expect(() => tool.compute({ ...tool.example, mu_soil: NaN })).toThrow(/numeric range/);
    expect(() => tool.compute({ ...tool.example, passive_resistance_n_per_m: Infinity })).toThrow(/numeric range/);
    expect(() => tool.compute({ ...tool.example, horizontal_peak_n_per_m: 1e308, gamma_sc: 2 })).toThrow(/numeric range/);
    expect(() => tool.compute({ ...tool.example, horizontal_peak_n_per_m: 1e-310, lift_peak_n_per_m: 0 })).toThrow(/numeric range/);
  });

  test('current_drag states the coefficient used and is continuous across the DNV-RP-C205 branches', () => {
    const at = extra => server().call('current_drag', { current_speed_m_s: 2, diameter_m: 1, ...extra }).structuredContent;
    expect(at({ roughness_ratio: 0 }).result.drag_coefficient).toBe(0.65);
    expect(at({ roughness_ratio: 1e-4 }).result.drag_coefficient).toBeCloseTo(0.65, 12);
    expect(at({ roughness_ratio: 1e-3 }).result.drag_coefficient).toBeCloseTo(0.85, 12);
    expect(at({ roughness_ratio: 1e-2 }).result.drag_coefficient).toBeCloseTo(1.05, 12);
    expect(at({ roughness_ratio: 0.05 }).result).toMatchObject({ drag_coefficient: 1.05, drag_coefficient_source: 'dnv_rp_c205_roughness' });
    const supplied = at({ drag_coefficient: 1.05, diameter_m: 0.5 });
    expect(supplied.result.drag_n_per_m).toBeCloseTo(1076.25, 9); // 0.5 x 1025 x 1.05 x 0.5 x 4
    expect(supplied.result.drag_coefficient_source).toBe('supplied');
  });

  test('current_drag requires a supplied coefficient for positive flow at or below Re 1,000,000', () => {
    const { call } = server();
    const at = extra => call('current_drag', { current_speed_m_s: 1, diameter_m: 0.1, ...extra });
    const low = at({ roughness_ratio: 0 });
    expect(low.isError).toBe(true);
    expect(low.content[0].text).toMatch(/Reynolds.*1,000,000.*drag_coefficient/);
    expect(low.structuredContent).toBeUndefined();
    expect(at({ drag_coefficient: 1.2 }).structuredContent.result.drag_n_per_m).toBeCloseTo(61.5, 9);
    // Zero current: zero drag, but the roughness relation (Re > 1,000,000) gives no coefficient.
    for (const roughness_ratio of [0, 1e-3, 0.1]) {
      const still = at({ current_speed_m_s: 0, roughness_ratio }).structuredContent;
      expect(still.result).toMatchObject({ drag_n_per_m: 0, reynolds_number: 0, drag_coefficient: null,
        drag_coefficient_source: 'not_applicable_zero_current' });
      expect(still.warnings.join(' ')).toMatch(/zero current.*1,000,000.*no drag coefficient/i);
    }
    const stillSupplied = at({ current_speed_m_s: 0, drag_coefficient: 1.2 }).structuredContent;
    expect(stillSupplied.result).toMatchObject({ drag_n_per_m: 0, drag_coefficient: 1.2, drag_coefficient_source: 'supplied' });
    expect(stillSupplied.warnings).toEqual([]);
    // Input domain: JSON numbers, or text that is exactly a plain number (read as that number, coerce.js).
    // Booleans, other text, null, arrays and objects are refused for each field.
    for (const field of ['current_speed_m_s', 'diameter_m', 'roughness_ratio']) {
      for (const bad of [true, false, 'x', 'NaN', 'Infinity', '1,000', '0x10', '0.1 m', '2026-12-31', '', null, [0], {}]) {
        const reply = call('current_drag', { current_speed_m_s: 0, diameter_m: 0.1, roughness_ratio: 0, [field]: bad });
        expect(reply.isError).toBe(true);
        expect(reply.structuredContent).toBeUndefined();
      }
    }
    const asText = call('current_drag', { current_speed_m_s: '0', diameter_m: '0.1', roughness_ratio: '0' }).structuredContent;
    expect(asText.result).toMatchObject({ drag_n_per_m: 0, drag_coefficient: null });
    // A direct compute() call refuses the same domain, including NaN, null, BigInt and Date at zero current.
    const { compute: dragCompute } = require('../../mcp-server/tools/current-drag');
    const zero = { current_speed_m_s: 0, diameter_m: 0.1, roughness_ratio: 0 };
    for (const field of ['current_speed_m_s', 'diameter_m', 'roughness_ratio', 'water_density_kg_m3', 'kinematic_viscosity_m2_s']) {
      for (const bad of [NaN, Infinity, null, true, '0', 1n, new Date(0), [0], {}]) {
        expect(() => dragCompute({ ...zero, [field]: bad })).toThrow(/Input refused/);
      }
    }
    expect(() => dragCompute({ diameter_m: 0.1, roughness_ratio: 0 })).toThrow(/Input refused/);
    expect(() => dragCompute({ ...zero, drag_coefficient: 1.2 })).toThrow(/exactly one/);
    expect(dragCompute(zero).result).toMatchObject({ drag_n_per_m: 0, drag_coefficient: null });

    const limit = { diameter_m: 1, kinematic_viscosity_m2_s: 1e-6, roughness_ratio: 0 };
    expect(at(limit).isError).toBe(true);
    const above = at({ ...limit, diameter_m: 1.000001 }).structuredContent;
    expect(above.warnings).toEqual([]);
    expect(above.method.citations[0]).toMatchObject({ code_id: 'dnv-rp-c205', section: '6.7.1.5' });
  });

  test('tank_sloshing_period agrees with the printed API 650 example and cites the clause', () => {
    const tool = TOOLS.find(t => t.name === 'tank_sloshing_period');
    const { call } = server();
    // API 650 (2007) Annex EC: D = 100 ft, H = 40 ft, printed period 6.08 s.
    const printed = call(tool.name, { tank_diameter_m: 30.48, liquid_height_m: 12.192 }).structuredContent;
    expect(Math.abs(printed.result.convective_period_s / 6.08 - 1)).toBeLessThan(0.006);
    expect(printed.method.citations[0]).toMatchObject({ code_id: 'api-650', revision: '2007' });
    expect(printed.validity_range.join(' ')).toMatch(/wave height.*not calculated/i);
    // Deep liquid: tanh tends to 1, so Tc tends to 1.8 x 0.578 x sqrt(D).
    expect(call(tool.name, { tank_diameter_m: 4, liquid_height_m: 40 }).structuredContent.result.convective_period_s)
      .toBeCloseTo(1.8 * 0.578 * 2, 12);
    expect(() => tool.compute({ tank_diameter_m: NaN, liquid_height_m: 20 })).toThrow(/numeric range/);
  });

  test('wind_lcoe reproduces the six reference projects printed by NREL', () => {
    const tool = TOOLS.find(t => t.name === 'wind_lcoe');
    const { call } = server();
    // NREL/PR-5000-91775, slide 7: CapEx, OpEx, net MWh/MW/yr, real FCR [%], printed LCOE [USD/MWh].
    for (const [capex, opex, energy, rate, printed] of [
      [1968, 43, 4104, 6.5, 42], [5411, 135, 4295, 6.76, 117], [7349, 108, 3346, 6.76, 181],
      [8665, 41, 2580, 6.68, 240], [6800, 41, 2846, 6.68, 174], [3362, 41, 3326, 6.68, 80],
    ]) {
      const { result } = call(tool.name, {
        capex_usd_per_kw: capex, opex_usd_per_kw_yr: opex, net_energy_mwh_per_mw_yr: energy, fixed_charge_rate_percent: rate,
      }).structuredContent;
      expect(Math.round(result.lcoe_usd_per_mwh)).toBe(printed);
      expect(result.capital_part_usd_per_mwh + result.operating_part_usd_per_mwh).toBeCloseTo(result.lcoe_usd_per_mwh, 9);
    }
    const envelope = call(tool.name, tool.example).structuredContent;
    expect(envelope.result.net_capacity_factor_percent).toBeCloseTo(49.0, 1); // slide 36
    expect(envelope.method.citations[0]).toMatchObject({ publisher: 'NREL', revision: '2024' });
    expect(envelope.validity_range.join(' ')).toMatch(/not a strike price/);
    expect(() => tool.compute({ ...tool.example, capex_usd_per_kw: NaN })).toThrow(/numeric range/);
  });

  test('cost_escalation_factor is reciprocal, names its engine and uses only the two public series', () => {
    const { call } = server();
    const run = (amount_usd, base_year, target_year) => call('cost_escalation_factor', { amount_usd, base_year, target_year }).structuredContent;
    const forward = run(1000000, 2010, 2020);
    // Hand check with the 2010, 2020 and 2026 annual means of the machinery and drilling indices.
    const toReference = (machinery, drilling) => 0.5 * (336.447 / machinery) + 0.5 * (400.1825 / drilling);
    expect(forward.result.factor).toBeCloseTo(toReference(247.05, 325.9333) / toReference(269.5417, 313.95), 12);
    expect(forward.result.factor * run(1, 2020, 2010).result.factor).toBeCloseTo(1, 12);
    expect(forward.code.ported_from).toEqual({
      package: 'worldenergydata', functions: ['worldenergydata.cost.escalation_mcp.mcp_tool'],
    });
    expect(forward.result.source.series.map(s => s.series_id)).toEqual(['PCU333132333132', 'PCU213111213111']);
    expect(forward.warnings).toEqual([expect.stringMatching(/2026.*provisional/)]);
    const same = run(5, 2012, 2012);
    expect(same.result).toMatchObject({ factor: 1, amount_usd: 5 });
    expect(same.warnings).toEqual([]);
  });

  test('cost_escalation_factor refuses an altered or incomplete price index table', () => {
    const tool = TOOLS.find(t => t.name === 'cost_escalation_factor');
    const data = name => fs.readFileSync(path.join(ROOT, 'mcp-server', 'data', name), 'utf8').replace(/\r\n/g, '\n');
    const csv = data('cost_escalation_ppi_snapshot.csv');
    const sidecar = JSON.parse(data('cost_escalation_ppi_snapshot.json'));
    const hashed = text => ({ ...sidecar, csv_sha256: crypto.createHash('sha256').update(text).digest('hex') });
    expect(tool.parseTable(csv, sidecar).index.size).toBe(58);
    expect(csv).not.toMatch(/ucci/i); // licensed index, never bundled
    expect(() => tool.parseTable(csv.replace('154.6', '154.7'), sidecar)).toThrow(/sha256/);
    const lines = csv.trimEnd().split('\n');
    for (const [text, message] of [
      [lines.slice(0, -1).join('\n'), /cover every year/],
      [[...lines, lines[1]].join('\n'), /invalid or repeated/],
      [csv.replace('index_ppi_drilling', 'index_other'), /invalid or repeated/],
    ]) expect(() => tool.parseTable(text, hashed(text))).toThrow(message);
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
      if (!UNCITED.includes(tool.name)) {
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
    expect(body.name).toBe('Deckhand');
    expect(body.description).toMatch(/read-only.*screening/i);
    expect(body.support).toBe('support@aceengineer.com');
    expect(body.terms).toBe('https://www.aceengineer.com/mcp/terms/');
    expect(body.tools).toHaveLength(TOOLS.length);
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
      // One accepted call: the inputs, then the result for the review block.
      expect(hash).toHaveBeenCalledTimes(2);
    } finally {
      hash.mockRestore();
    }
  });

  test('log lines carry tool, tier, timing, status and a hashed client only', () => {
    const lines = [];
    const { call } = server({ log: entry => lines.push(entry) });
    const tool = TOOLS[3];
    call(tool.name, tool.example);
    expect(lines).toHaveLength(1);
    expect(Object.keys(lines[0]).sort()).toEqual(['duration_ms', 'event', 'ip_hash', 'ok', 'status', 'tier', 'tool']);
    expect(lines[0]).toMatchObject({ tier: 'free', ok: true });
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
    expect(JSON.parse(res.body).result.tools).toHaveLength(TOOLS.length);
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
    const limit = { callsPerMinute: 1, clock: () => 0, log: () => {} };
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
    expect(entry.source).toEqual({
      source: 'git-subdir', url: 'https://github.com/vamseeachanta/aceengineer-website.git',
      path: 'plugins/aceengineer', ref: 'main',
    });
    const plugin = readJson('plugins/aceengineer/.claude-plugin/plugin.json');
    expect(plugin.name).toBe('aceengineer');
    expect(plugin.documentationUrl).toBe('https://www.aceengineer.com/mcp/#add');
    for (const manifest of [entry, plugin]) {
      // The tool list is generated; the manifests point at it instead of repeating it.
      expect(manifest.description).toMatch(/read-only.*offshore, pipeline, mooring, fatigue, cost and production screening/i);
      expect(manifest.description).toContain('https://www.aceengineer.com/mcp/');
      for (const tool of TOOLS) expect(manifest.description).not.toContain(tool.name);
    }
    const mcp = readJson('plugins/aceengineer/.mcp.json');
    expect(mcp.mcpServers.aceengineer).toEqual({ type: 'http', url: ENDPOINT });
  });

  test('the Codex snippet names the endpoint', () => {
    const toml = fs.readFileSync(path.join(ROOT, 'plugins/aceengineer/codex-config.toml'), 'utf8');
    expect(toml).toMatch(/^\[mcp_servers\.aceengineer\]$/m);
    expect(toml).toContain(`url = "${ENDPOINT}"`);
  });

  test('the Deckhand page and setup guide give the same connector steps and checks', () => {
    const html = fs.readFileSync(path.join(ROOT, 'dist/mcp/index.html'), 'utf8');
    const guide = fs.readFileSync(path.join(ROOT, 'docs/mcp/INSTALL.md'), 'utf8');
    expect(html).toContain('<h1>Deckhand</h1>');
    expect(html).toContain('id="add"');
    expect(html).toContain('id="support"');
    for (const text of [html, guide]) {
      expect(text).toMatch(/claude\.ai\/customize\/connectors[\s\S]*Add custom connector[\s\S]*https:\/\/www\.aceengineer\.com\/api\/mcp[\s\S]*Deckhand[\s\S]*No sign-in/);
      for (const [client, command] of [
        ['claude', 'claude mcp add --scope user --transport http aceengineer'],
        ['codex', 'codex mcp add aceengineer --url'],
        ['gemini', 'gemini mcp add --scope user --transport http aceengineer'],
      ]) {
        expect(text).toContain(`${command} ${ENDPOINT}`);
        expect(text).toContain(`${client} mcp list`);
      }
      expect(text).toContain('mailto:support@aceengineer.com');
    }
    expect(guide).toContain('https://www.aceengineer.com/mcp/terms/');
    expect(html).toContain('href="terms/"');
  });

  test('the MCP terms link the MIT licence and carry the screening and mutual notices', () => {
    const html = fs.readFileSync(path.join(ROOT, 'dist/mcp/terms/index.html'), 'utf8');
    expect(html).toContain('<link rel="canonical" href="https://www.aceengineer.com/mcp/terms/">');
    expect(html).toContain('<a href="https://opensource.org/license/mit">MIT licence</a>');
    expect(html).toContain('mailto:support@aceengineer.com');
    const text = html.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ');
    expect(text).toContain('The MIT licence applies to the code. Keep the copyright and permission notices in all copies or substantial portions.');
    expect(text).toContain('The service and results are provided “as is” without warranty. Results are for screening only. Verify the inputs, assumptions and results with a qualified engineer before relying on them. Use at your own risk.');
    expect(text).toContain('To the extent permitted by law, you and AceEngineer agree to hold each other harmless from claims arising from use of the service or its results. Neither party is liable to the other for resulting losses or damages.');
  });

  test('the /mcp/ page gives the endpoint and the add commands for each client', () => {
    // The tool tables and counts are generated at build time (mcp-server/catalog.js).
    const html = fs.readFileSync(path.join(ROOT, 'dist/mcp/index.html'), 'utf8');
    expect(html).toContain(ENDPOINT);
    expect(html).toContain(`claude mcp add --scope user --transport http aceengineer ${ENDPOINT}`);
    expect(html).toContain('/plugin marketplace add vamseeachanta/aceengineer-website');
    expect(html).toContain('/plugin install aceengineer@aceengineer');
    expect(html).toContain('[mcp_servers.aceengineer]');
    expect(html).toContain('Model Context Protocol (MCP)');
    expect(html).toMatch(/<h3>ChatGPT<\/h3>[\s\S]*Developer mode is not needed[\s\S]*Add custom MCP server[\s\S]*needs no authentication[\s\S]*Create as a plugin/);
    expect(html).toMatch(/in a terminal/i);
    expect(html).toContain('inside a Claude Code session');
    expect(html).toContain('on a steel structure');
    expect(html).toContain('monthly average oil rates (bbl/day)');
    expect(html.indexOf('id="examples"')).toBeGreaterThan(html.indexOf('OpenAI Codex CLI'));
    // The test question and its answer are the sling example (issue #413).
    expect(html).toMatch(/id="test">Test question<\/h2>[\s\S]*centered 100 kN load at 30 degrees from vertical[\s\S]*<strong>57\.735 kN<\/strong>/);
    const sling = TOOLS.find(t => t.name === 'sling_tension');
    expect(sling.example).toEqual({ load_kn: 100, angle_from_vertical_deg: 30 });
    expect(sling.compute(sling.example).result.tension_per_leg_kn.toFixed(3)).toBe('57.735');
    for (const [page, href] of [['index.html', 'mcp/'], ['engineering.html', 'mcp/'], ['calculators/index.html', '../mcp/']]) {
      expect(fs.readFileSync(path.join(ROOT, 'content', page), 'utf8')).toContain(`<a href="${href}">Deckhand</a>`);
    }
    expect(html).toMatch(/<h2[^>]*>Example prompts<\/h2>/);
    expect(html).not.toMatch(/Use in articles|&lt;p&gt;|\bwe\b|[\u2013\u2014]/i);
    // The rendered page states no tool count, so a new tool never makes it stale and the build
    // never needs a word for the count; tools/list gives the current list. The check reads the
    // built page, not the source, where a {{{ placeholder }}} would hide a count. The generated rows
    // are each tool's own text and are left out.
    const { toolRows, exampleRows } = pageLocals(TOOLS);
    expect(html).toContain(toolRows);
    expect(statedToolCount(html.replace(toolRows, '').replace(exampleRows, ''))).toBeNull();
    expect(html).toContain('All tools are read-only and require no sign-in or API key; <code>tools/list</code> gives the current list.');
    expect(html).toContain('Check that it lists the Deckhand tools.');
    expect(html).toContain('Every tool declares read-only annotations.');
    const [tools, examples] = html.split('id="examples"');
    expect(tools).toMatch(/morison_pipe_loads.*instantaneous.*drag.*inertia.*lift.*N\/m.*Morison/i);
    expect(examples).toMatch(/morison_pipe_loads.*0\.4239 m.*1 m\/s.*0\.5 m\/s.*1025 kg.*0\.7.*3\.29.*0\.9/);
    expect(tools).toMatch(/sling_tension.*centered.*from vertical.*static equilibrium/i);
    expect(examples).toMatch(/sling_tension.*100 kN.*30 degrees from vertical/);
    expect(tools).toMatch(/corrosion_capacity.*remaining burst capacity.*0\.85.*DNV-RP-F101 Part B/i);
    expect(examples).toMatch(/corrosion_capacity.*0\.375 in.*0\.15 in.*8 in.*66700 psi/);
    expect(tools).toMatch(/pipe_collapse.*ovality.*API RP 1111 Equation \(10\)/);
    expect(examples).toMatch(/pipe_collapse.*207000 MPa.*0\.3/);
    expect(tools).toMatch(/propagating_buckle.*Unfactored propagating buckle pressure.*No design factor.*API RP 1111 Section 4\.3\.2/);
    expect(examples).toMatch(/propagating_buckle.*0\.32385 m.*0\.0127 m.*448\.16 MPa.*600 m/);
    for (const tool of TOOLS) {
      expect(tools).toContain(tool.name);
      expect(examples).toContain(tool.name);
    }
  });
});
