/**
 * pipeline_wall_check (issue #583, P199): the first Deckhand workflow. Shared checks run in mcp-server.test.js.
 */
const fs = require('node:fs');
const path = require('node:path');
const { RefusedInput } = require('../../mcp-server/tools/common');
const fixture = require('./fixtures/mcp-golden/pipeline_wall_check.json');
const page = fs.readFileSync(path.join(__dirname, '../../docs/mcp/tools/pipeline_wall_check.md'), 'utf8');
const { calculate, createHandler } = require('../../mcp-server/server');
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
  // At D/t 4.5 the example lies below the thick-wall crossover.
  ['collapse governs: 4.5 in OD, 1 in wall, Grade A, DSAW, 4000 m', {
    ...X65, outside_diameter_m: 0.1143, wall_thickness_m: 0.0254, smys_mpa: 206.8, smts_mpa: 330.9, manufacturing: 'DSAW',
    design_pressure_mpa: 1, water_depth_m: 4000, coating_density_kg_m3: 0, coating_thickness_m: 0, contents_density_kg_m3: 1000,
  }, 'collapse', 'PASS'],
];

describe('pipeline_wall_check', () => {
  const check = args => server().call(tool.name, { ...tool.example, ...args }).structuredContent;

  test('a suspect density withholds only a passing SG, retaining the weight warning', () => {
    const args = { wall_thickness_m: 0.010, coating_density_kg_m3: 9000 };
    const { result, warnings, steps } = check(args);
    expect(result.checks[3].specific_gravity).toBeCloseTo(1.2002102054, 9);
    expect(result.checks[3].pass_fail).toBe('CHECK_UNITS');
    expect(result.overall).toBe('CHECK_UNITS');
    expect(warnings).toContain(`submerged_pipe_weight: ${steps[3].warnings[0]}`);
    expect(warnings.join(' ')).toContain('coating_density_kg_m3');
    const ordinary = check({ wall_thickness_m: 0.010 }).result.checks[3];
    expect(ordinary.specific_gravity).toBeCloseTo(0.9153328611, 9);
    expect(ordinary.pass_fail).toBe('FAIL');
    expect(check({ ...args, coating_density_kg_m3: 0.9 }).result.checks[3].pass_fail).toBe('FAIL');
    for (const change of [{ steel_density_kg_m3: 9000 }, { contents_density_kg_m3: 0.8 }]) {
      expect(check(change).result.checks[3].pass_fail).toBe('CHECK_UNITS');
    }
  });

  test('burst failure takes priority over both withheld depth checks', () => {
    const { result, warnings } = check({ design_pressure_mpa: 35, water_depth_m: 0.5 });
    expect(result.checks[0].utilisation).toBeCloseTo(1.2424051066, 9);
    expect(result.checks.map(r => r.pass_fail)).toEqual(['FAIL', 'CHECK_UNITS', 'CHECK_UNITS', 'PASS']);
    expect(warnings.filter(w => w.includes('water_depth_m'))).toHaveLength(2);
    expect(result.overall).toBe('FAIL');
  });

  test('a depth warning withholds a pass below the buckle limit but keeps the failure at equality', () => {
    const args = { wall_thickness_m: 0.001, design_pressure_mpa: 0, contents_density_kg_m3: 1500 };
    const water_depth_m = check(args).steps[2].result.arrestor_water_depth_limit_m;
    const below = check({ ...args, water_depth_m: water_depth_m * (1 - 1e-6) });
    expect(below.steps[2].result.depth_exceeds_arrestor_limit).toBeNull();
    expect(below.result.checks[2].pass_fail).toBe('CHECK_UNITS');
    const { result, steps } = check({ ...args, water_depth_m });
    expect(steps[2].result.depth_exceeds_arrestor_limit).toBe(true);
    expect(result.checks[2].pass_fail).toBe('FAIL');
    expect(result.overall).toBe('FAIL');
  });

  test('the published thick-wall crossover agrees with both pressures and adjacent depths', () => {
    const gradeA = CASES[2][1];
    const ratio = 7.251699638;
    const pc = 0.6 / Math.hypot(ratio / (2 * gradeA.smys_mpa), 0.91 * ratio ** 3 / (2 * 207000));
    const pp = 0.80 * 24 * gradeA.smys_mpa / ratio ** 2.4;
    expect(pc).toBeCloseTo(pp, 8);
    const depth = pc * 1e6 / (1025 * 9.81);
    expect([Math.floor(depth), Math.ceil(depth)].map(water_depth_m =>
      check({ ...gradeA, water_depth_m }).result.governing_check)).toEqual(['propagating_buckle', 'collapse']);
    for (const text of [page, fixture.review_basis]) {
      expect(text).toContain(ratio.toFixed(4));
      expect(text).toContain(`${pc.toFixed(3)} MPa`);
    }
  });

  test('the burst edition follows the first step and clause attributions are assumed', () => {
    const { result, steps, method } = check({});
    expect(steps[0].method.edition_basis).toMatch(/^Follows DNV-OS-F101 2013-10/);
    for (const text of [result.checks[0].criterion, tool.catalog.page.basis, page, fixture.review_basis]) {
      expect(text).toMatch(/DNV-OS-F101.*(2013-10|October 2013)/);
      expect(text).not.toContain('DNV-ST-F101');
      expect(text).toMatch(/assumed/i);
    }
    for (const row of result.checks) expect(row.criterion).toMatch(/assumed/i);
    for (const ref of method.references) expect(ref).toMatch(/assumed/i);
    for (const c of method.citations.filter(c => ['DNV', 'API'].includes(c.publisher))) expect(c.note).toMatch(/assumed/i);
  });

  test('each required field rejects missing and malformed data even on direct computation', () => {
    const bad = [true, false, null, NaN, Infinity, -Infinity, '', 'about 1.5', 'NaN', '1+2j', 'P1D',
      '2026-12-29', '2026-12-29T12:00:00Z', new Date(0), { real: 1, imag: 0 }, { mask: true }, [null]];
    for (const field of tool.inputSchema.required) {
      const { [field]: omitted, ...partial } = tool.example;
      for (const args of [partial, ...bad.map(value => ({ ...partial, [field]: value }))]) {
        expect(calculate({ name: tool.name, arguments: args }, {}).state).toBe('invalid_input');
        expect(() => tool.compute(args)).toThrow(RefusedInput);
      }
    }
    expect(() => tool.compute({ ...tool.example, extra: true })).toThrow(RefusedInput);
  });

  test('the arrestor limit triggers assessment and the proposed wall clears it', () => {
    const water_depth_m = 360.2840320061017;
    const { result } = check({ water_depth_m });
    expect(result.checks[2].utilisation).toBeCloseTo(1, 14);
    expect(result.checks[2].pass_fail).toBe('FAIL');
    expect(result.overall).toBe('FAIL');
    const wall = result.governing_required_wall_thickness_m;
    expect(wall).toBeGreaterThan(0.0127);
    expect(check({ water_depth_m, wall_thickness_m: wall }).result.overall).toBe('PASS');
  });

  test('zero submerged weight fails even when SG rounds just above one', () => {
    const { result, steps } = check({
      outside_diameter_m: 0.35, wall_thickness_m: 0.007, coating_thickness_m: 0.049,
      coating_density_kg_m3: 1450, contents_density_kg_m3: 150, design_pressure_mpa: 8, water_depth_m: 35,
    });
    expect(steps[3].result.submerged_weight_n_per_m).toBe(0);
    expect(result.checks[3].pass_fail).toBe('FAIL');
    expect(result.overall).toBe('FAIL');
  });

  test('the empty bare pipe sinks at the returned governing wall', () => {
    const args = { outside_diameter_m: 0.2731, wall_thickness_m: 0.008, coating_thickness_m: 0,
      design_pressure_mpa: 8, water_depth_m: 35 };
    const wall = check(args).result.governing_required_wall_thickness_m;
    expect(wall).toBeGreaterThan(0.2731 / 2 * (1 - Math.sqrt(1 - 1025 / 7850)));
    expect(wall).toBeLessThan(0.00923);
    expect(check({ ...args, wall_thickness_m: wall }).result.overall).toBe('PASS');
  });

  test('a propagation pressure above collapse warns in the step and the workflow', () => {
    const { steps, warnings } = check({ outside_diameter_m: 0.0603, design_pressure_mpa: 70 });
    expect(steps[2].result.propagating_buckle_pressure_mpa).toBeCloseTo(255.865, 3);
    expect(steps[1].result.collapse_pressure_mpa).toBeCloseTo(188.591, 3);
    expect(steps[2].warnings.join(' ')).toMatch(/extrapolat.*collapse/i);
    expect(warnings).toContain(`propagating_buckle: ${steps[2].warnings[0]}`);
  });

  test('a thicker wall is an alternative to arrestors at 400 m', () => {
    const { result } = check({ water_depth_m: 400 });
    expect(result.checks[2].criterion).toMatch(/assess buckle arrestors or (?:a )?thicker wall/i);
    expect(check({ water_depth_m: 400, wall_thickness_m: 0.01456 }).result.overall).toBe('PASS');
  });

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
