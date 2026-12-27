/**
 * pipeline_wall_check (issue #583, P199): the first Deckhand workflow. Shared checks run in mcp-server.test.js.
 */
const { createHandler } = require('../../mcp-server/server');
const { server, TOOLS } = require('./mcp-tools/_helpers');

const tool = TOOLS.find(t => t.name === 'pipeline_wall_check');
const STEPS = ['pipe_pressure_containment_dnv', 'pipe_collapse', 'propagating_buckle', 'submerged_pipe_weight'];

// Worked cases. X65: SMYS 65 ksi = 448.16 MPa, SMTS 77 ksi = 530.9 MPa. Grade A: 30 ksi = 206.8 MPa, 48 ksi = 330.9 MPa.
const X65 = {
  outside_diameter_m: 0.32385, wall_thickness_m: 0.0127, smys_mpa: 448.16, smts_mpa: 530.9, safety_class: 'normal',
  manufacturing: 'seamless', steel_density_kg_m3: 7850, coating_density_kg_m3: 900, coating_thickness_m: 0.003, contents_density_kg_m3: 800,
};
const CASES = [
  ['burst governs: 35 MPa in 20 m of water', { ...X65, design_pressure_mpa: 35, water_depth_m: 20 }, 'burst', 'FAIL'],
  ['propagating buckle governs: 10 MPa in 1500 m', { ...X65, design_pressure_mpa: 10, water_depth_m: 1500 }, 'propagating_buckle', 'FAIL'],
  ['collapse governs: 4.5 in OD, 1 in wall, Grade A, DSAW, 4000 m', {
    ...X65, outside_diameter_m: 0.1143, wall_thickness_m: 0.0254, smys_mpa: 206.8, smts_mpa: 330.9, manufacturing: 'DSAW',
    design_pressure_mpa: 1, water_depth_m: 4000, coating_density_kg_m3: 0, coating_thickness_m: 0, contents_density_kg_m3: 1000,
  }, 'collapse', 'PASS'],
];

describe('pipeline_wall_check', () => {
  test('is listed with its inputs in units', () => {
    const { json } = server().post({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
    const listed = json.result.tools.find(t => t.name === 'pipeline_wall_check');
    expect(listed.description).toMatch(/Counts as 4 calls/);
    expect(listed.inputSchema.required).toEqual(expect.arrayContaining(['design_pressure_mpa', 'water_depth_m', 'contents_density_kg_m3']));
  });

  test.each(CASES)('%s', (label, args, governing, overall) => {
    const { call } = server();
    const envelope = call(tool.name, args).structuredContent;
    const r = envelope.result;
    expect(r.governing_check).toBe(governing);
    expect(r.overall).toBe(overall);
    expect(r.checks.map(row => row.tool)).toEqual(STEPS);
    // Parity: each step envelope equals the individual tool's envelope for the same inputs.
    const steps = tool.stepCalls(args);
    envelope.steps.forEach((step, i) => {
      expect(step).toEqual(call(steps[i].tool.name, steps[i].args).structuredContent);
    });
    // The governing check needs the thickest wall.
    const walls = r.checks.map(row => row.required_wall_thickness_m);
    expect(r.governing_required_wall_thickness_m).toBe(Math.max(...walls));
    // At each required wall above the tool minimum, the tool itself gives utilisation 1.
    for (const [i, row] of r.checks.entries()) {
      if (row.required_wall_thickness_m <= 0.001) continue;
      const at = call(STEPS[i], { ...steps[i].args, wall_thickness_m: row.required_wall_thickness_m }).structuredContent.result;
      const u = { burst: at.design_pressure_to_maop, collapse: at.utilisation, propagating_buckle: at.external_to_arrestor_limit_ratio }[row.check];
      if (u !== undefined) expect(u).toBeCloseTo(1, 6);
    }
    expect(envelope.notice).toMatch(/Verify with a qualified engineer/);
  });

  test('neutral buoyancy fails even when the mass ratio rounds above one', () => {
    const args = { ...X65, outside_diameter_m: 0.762, wall_thickness_m: 0.0105, coating_thickness_m: 0.0325,
      coating_density_kg_m3: 800, contents_density_kg_m3: 675, design_pressure_mpa: 5, water_depth_m: 10 };
    const { steps, result } = tool.compute(args);
    expect(steps[3].result.submerged_weight_n_per_m).toBe(0);
    expect(result.checks[3].specific_gravity).toBeCloseTo(1, 14);
    expect(result.checks[3].pass_fail).toBe('FAIL');
    expect(result.overall).toBe('FAIL');
    expect(tool.compute({ ...args, wall_thickness_m: 0.010501 }).result.overall).toBe('PASS');
  });

  test('the buckle limit triggers assessment at equality, with a strict margin for a pass', () => {
    const args = { ...X65, design_pressure_mpa: 15, water_depth_m: 1500, wall_thickness_m: 0.02300945451152373 };
    const { steps, result } = tool.compute(args);
    const step = tool.stepCalls(args)[2];
    expect(steps[2]).toEqual(server().call(step.tool.name, step.args).structuredContent);
    expect(steps[2].result.external_pressure_mpa).toBeCloseTo(15.082875, 10);
    expect(result.checks[2]).toMatchObject({ utilisation: 1, pass_fail: 'FAIL' });
    expect(result.overall).toBe('FAIL');
    expect(result.checks[2].criterion).toMatch(/< 0\.80 p_p.*assess/i);
    expect(result.checks[2].required_wall_basis).toMatch(/thicker wall/i);
    const at = scale => tool.compute({ ...args, water_depth_m: 1500 * scale }).result.overall;
    expect(at(1 - 1e-10)).toBe('FAIL');
    expect(at(1 - 1e-6)).toBe('PASS');
  });

  test('the published Grade A DSAW crossover gives equal pressure limits', () => {
    const page = require('fs').readFileSync(require.resolve('../../docs/mcp/tools/pipeline_wall_check.md'), 'utf8');
    const { review_basis } = require('./fixtures/mcp-golden/pipeline_wall_check.json');
    for (const text of [page, review_basis]) {
      const dt = Number(/D\/t (?:= )?([\d.]+)/.exec(text)[1]);
      const py = 2 * 206.8 / dt;
      const pe = 2 * 207000 / (1 - 0.3 ** 2) / dt ** 3;
      const collapse = 0.6 * py * pe / Math.hypot(py, pe);
      expect(collapse).toBeCloseTo(0.8 * 24 * 206.8 / dt ** 2.4, 5);
      expect(collapse).toBeCloseTo(34.181902, 5);
    }
  });

  test('the burst criterion and catalogue name the pressure containment edition used', () => {
    expect(tool.compute(tool.example).result.checks[0].criterion).toContain('DNV-OS-F101');
    expect(tool.catalog.page.basis).toContain('DNV-OS-F101');
  });

  test('required walls match the hand-solved closed forms for burst and propagating buckle', () => {
    const args = CASES[1][1];
    const r = tool.compute(args).result;
    // Propagating buckle: p_w = 0.80 × 24 SMYS (t/D)^2.4, so t = D (p_w / (19.2 SMYS))^(1 / 2.4).
    const pw = 1025 * 9.81 * 1500 / 1e6;
    const tBuckle = 0.32385 * (pw / (19.2 * 448.16)) ** (1 / 2.4);
    expect(r.checks[2].required_wall_thickness_m).toBeCloseTo(tBuckle, 8);
    // Burst, normal class: p_b = p_d × 1.1 × 1.15 × 1.138 and t = p_b D / (2 f_cb 2 / sqrt(3) + p_b), no tolerance.
    const fcb = Math.min(448.16 * 0.96, 530.9 * 0.96 / 1.15);
    const pb = 10 * 1.1 * 1.15 * 1.138;
    const tBurst = pb * 0.32385 / (2 * fcb * 2 / Math.sqrt(3) + pb);
    expect(r.checks[0].required_wall_thickness_m).toBeCloseTo(tBurst, 8);
  });

  test('a step refusal names the step', () => {
    const { call } = server();
    const reply = call(tool.name, { ...CASES[0][1], design_pressure_mpa: 500 });
    expect(reply.isError).toBe(true);
    expect(reply.content[0].text).toMatch(/step pipe_pressure_containment_dnv: design_pressure_mpa: must be at most 200/);
  });

  test('one call spends one rate-limit count per step', () => {
    const handle = createHandler({ env: {}, callsPerMinute: 8 });
    const post = name => handle({
      method: 'POST', clientIp: '203.0.113.9', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: CASES[0][1] } }),
    });
    expect(post(tool.name).status).toBe(200);
    expect(post(tool.name).status).toBe(200);
    expect(post(tool.name).status).toBe(429);
  });

  test('the prompt pipeline_wall_check_steps walks through the four calls', () => {
    const { post } = server();
    const init = post({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-11-25' } }).json;
    expect(init.result.capabilities.prompts).toEqual({ listChanged: false });
    const list = post({ jsonrpc: '2.0', id: 2, method: 'prompts/list' }).json.result.prompts;
    expect(list.map(p => p.name)).toEqual(['pipeline_wall_check_steps']);
    const got = post({ jsonrpc: '2.0', id: 3, method: 'prompts/get', params: { name: 'pipeline_wall_check_steps', arguments: { pipe: '12.75 in X65' } } }).json.result;
    const text = got.messages[0].content.text;
    let at = -1;
    for (const name of STEPS) {
      expect(text.indexOf(name)).toBeGreaterThan(at);
      at = text.indexOf(name);
    }
    expect(text).toContain('12.75 in X65');
    expect(text).toMatch(/Do not guess it/);
    const unknown = post({ jsonrpc: '2.0', id: 4, method: 'prompts/get', params: { name: 'nope' } }).json;
    expect(unknown.error.code).toBe(-32602);
  });
});
