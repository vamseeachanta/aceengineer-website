/**
 * pipe_corrosion_b31g: tests specific to this tool. Shared checks run in mcp-server.test.js.
 * Expected values are the worldenergydata engine (pipeline_safety.workflow._failure_pressure_b31g and
 * _determine_verdict at main 63fa67f) and the hand evaluation of the original B31G equations, not the tool.
 * The safe pressure cap is ORNL/TM-2019/1192 equations 5 and 6 (sections 2.4.1 and 3.5): P' may not exceed
 * P = 2 S t F T / D, here F = 1 / Fs and T = 1. For the example pipe 2t/D = 19.05 / 323.85 = 1/17 exactly.
 */
const { JSDOM } = require('jsdom');
const { server } = require('./mcp-tools/_helpers');
const { createHandler } = require('../../mcp-server/server');
const { renderReport } = require('../../scripts/mcp-report');

const BASE = { od_mm: 323.85, wall_mm: 9.525, depth_pct_wall: 45, length_mm: 150, smys_mpa: 358.5, maop_mpa: 9.0, safety_factor: 1.39 };
const call = changes => server().call('pipe_corrosion_b31g', { ...BASE, ...changes });
const result = changes => call(changes).structuredContent.result;

describe('pipe_corrosion_b31g', () => {
  test('the issue golden case: short flaw, z = 7.294, failure 18.343 MPa, safe 13.196 MPa, accept', () => {
    const r = result({});
    expect(r.length_parameter_z).toBeCloseTo(7.294132235323294, 12);
    expect(r.failure_pressure_mpa).toBeCloseTo(18.34271754553716, 12);
    expect(r.safe_pressure_mpa).toBeCloseTo(13.196199673048318, 12);
    expect(r.safe_pressure_capped).toBe(false);
    expect(r.branch).toBe('short flaw');
    expect(r.verdict).toBe('accept');
    expect(r.governing_condition).toBe('safe pressure');
  });

  test('long flaw, z > 20: failure = 1.1 SMYS 2t/D (1 - d/t) = 12.758 MPa; repair at MAOP 10 MPa', () => {
    const r = result({ length_mm: 400, maop_mpa: 10 });
    expect(r.length_parameter_z).toBeGreaterThan(20);
    expect(r.branch).toBe('long flaw');
    expect(r.folias_factor).toBeNull();
    expect(r.failure_pressure_mpa).toBeCloseTo(12.758382352941178, 12);
    expect(r.verdict).toBe('repair');
  });

  test('80 % depth is replace', () => {
    const r = result({ depth_pct_wall: 80 });
    expect(r.failure_pressure_mpa).toBeCloseTo(13.599532155411136, 12);
    expect(r.verdict).toBe('replace');
    expect(r.governing_condition).toBe('depth');
  });

  // Review point 1: a design factor entered as the safety factor must not give a safe pressure above failure.
  test.each([0.72, 0.999999, 0.5])('refuses a safety factor of %s, below 1', sf => {
    const r = call({ safety_factor: sf });
    expect(r.isError).toBe(true);
    expect(r.content[0].text).toMatch(/safety_factor: must be at least 1/);
  });

  test('a safety factor of 1 is accepted with a warning and never gives a safe pressure above failure', () => {
    const reply = call({ safety_factor: 1 }).structuredContent;
    expect(reply.result.safe_pressure_mpa).toBe(reply.result.failure_pressure_mpa);
    expect(reply.warnings).toEqual([expect.stringMatching(/safety factor of 1 leaves no margin/)]);
  });

  // Review point 2: ORNL equations 5 and 6 cap the safe pressure at 2 S t F T / D.
  test('5 % deep, 400 mm long: the cap 358.5 / 17 / 1.39 = 15.171 MPa binds, not 22.037 / 1.39 = 15.854 MPa', () => {
    const r = result({ depth_pct_wall: 5, length_mm: 400 });
    expect(r.failure_pressure_mpa).toBeCloseTo(358.5 * 1.1 * 0.95 / 17, 12); // 22.0372 MPa
    expect(r.pressure_cap_mpa).toBeCloseTo(358.5 / 17 / 1.39, 12); // 15.1714 MPa
    expect(r.safe_pressure_mpa).toBeCloseTo(15.171392297926367, 12);
    expect(r.safe_pressure_capped).toBe(true);
  });

  test('the cap turns accept into repair at MAOP 15.5 MPa, between 15.171 and 15.854 MPa', () => {
    expect(result({ depth_pct_wall: 5, length_mm: 400, maop_mpa: 15.5 }).verdict).toBe('repair');
  });

  test('the cap does not bind while the reduction factor is below 1 / 1.1', () => {
    const r = result({ depth_pct_wall: 9, length_mm: 400 }); // long flaw, R = 0.91 > 1/1.1 = 0.90909: capped
    expect(r.safe_pressure_capped).toBe(true);
    const s = result({ depth_pct_wall: 10, length_mm: 400 }); // R = 0.9 < 0.90909: not capped
    expect(s.safe_pressure_capped).toBe(false);
    expect(s.safe_pressure_mpa).toBeCloseTo(358.5 * 1.1 * 0.9 / 17 / 1.39, 12);
  });

  test('a failure pressure below MAOP is replace and governs', () => {
    const r = result({ depth_pct_wall: 70, length_mm: 600, maop_mpa: 8 });
    expect([r.verdict, r.governing_condition]).toEqual(['replace', 'failure pressure']);
  });

  test('a MAOP within 1e-9 relative of the safe pressure is at the limit: accept, not repair (limits.js)', () => {
    const safe = result({}).safe_pressure_mpa;
    expect(result({ maop_mpa: safe * (1 + 5e-10) }).verdict).toBe('accept');
    expect(result({ maop_mpa: safe * (1 + 1e-6) }).verdict).toBe('repair');
  });

  test.each([
    ['depth above 80 %', { depth_pct_wall: 81 }, /depth_pct_wall/],
    ['negative depth', { depth_pct_wall: -1 }, /depth_pct_wall/],
    ['zero length', { length_mm: 0 }, /length_mm/],
    ['zero SMYS', { smys_mpa: 0 }, /smys_mpa/],
    ['zero MAOP', { maop_mpa: 0 }, /maop_mpa/],
    ['zero safety factor', { safety_factor: 0 }, /safety_factor/],
    ['a wall that leaves no bore', { wall_mm: 200 }, /wall_mm must be less than half of od_mm/],
    ['NaN safety factor', { safety_factor: NaN }, /safety_factor/],
    ['a boolean safety factor', { safety_factor: true }, /safety_factor/],
    ['a malformed text safety factor', { safety_factor: 'about 1.39' }, /safety_factor/],
    ['a null MAOP', { maop_mpa: null }, /maop_mpa/],
    ['an array depth', { depth_pct_wall: [45] }, /depth_pct_wall/],
    ['a date-like length', { length_mm: '2026-12-31' }, /length_mm/],
  ])('refuses %s', (_, changes, message) => {
    const r = call(changes);
    expect(r.isError).toBe(true);
    expect(r.content[0].text).toMatch(message);
  });
});

// Review point 3: the report states the supplied factor, the actual screen and the governing condition.
describe('pipe_corrosion_b31g report', () => {
  const COMMIT = '0123456789abcdef0123456789abcdef01234567';
  const reply = args => {
    const body = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'pipe_corrosion_b31g', arguments: args } });
    const out = createHandler({ env: { VERCEL_GIT_COMMIT_SHA: COMMIT } })({ method: 'POST', headers: { 'content-type': 'application/json' }, body });
    return JSON.parse(out.body).result.structuredContent;
  };
  const summary = changes => {
    const html = renderReport(JSON.stringify(reply({ ...BASE, ...changes })), { local: { commit: COMMIT, sourceDigest: null } });
    const { document } = new JSDOM(html).window;
    const items = Object.fromEntries([...document.querySelectorAll('.summary dl > div')]
      .map(div => [div.querySelector('dt').textContent, div.querySelector('dd').textContent]));
    return { items, verdict: document.querySelector('.verdict').textContent, text: document.querySelector('main').textContent };
  };

  test('the example: a pass on the safe pressure, with the factor 1.39 stated and no claim of no factor', () => {
    const { items, verdict, text } = summary({});
    expect(verdict).toBe('Meets minimum');
    expect(text).not.toMatch(/applies no safety factor|No verdict given/);
    expect(items.Checked).toMatch(/safety factor of 1\.39/);
    expect(items.Result).toMatch(/screen accept/);
    expect(items.Governs).toMatch(/safe pressure governs: it meets MAOP, so the defect is accept/);
  });

  test('80 % deep: the depth limit governs and the verdict fails, not "the MAOP is the only limit"', () => {
    const { items, verdict, text } = summary({ depth_pct_wall: 80 });
    expect(verdict).toBe('Limit not met');
    expect(text).not.toMatch(/only limit this tool checks|No verdict given/);
    expect(items.Governs).toMatch(/depth limit governs/);
    expect(items.Margin).toMatch(/at the limit and must be below 80/);
  });

  test('repair: the safe pressure is below MAOP and the verdict fails', () => {
    const { items, verdict } = summary({ length_mm: 400, maop_mpa: 10 });
    expect(verdict).toBe('Below minimum');
    expect(items.Governs).toMatch(/below MAOP, so the defect is repair/);
  });

  test('a capped safe pressure is named as set by the cap', () => {
    const { items } = summary({ depth_pct_wall: 5, length_mm: 400 });
    expect(items.Result).toMatch(/set by the cap/);
  });
});
