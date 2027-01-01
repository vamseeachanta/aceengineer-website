/**
 * pipe_corrosion_b31g: tests specific to this tool. Shared checks run in mcp-server.test.js.
 * Expected values are the worldenergydata engine (pipeline_safety.workflow._failure_pressure_b31g and
 * _determine_verdict at main 63fa67f) and the hand evaluation of the original B31G equations, not the tool.
 */
const { server } = require('./mcp-tools/_helpers');

const BASE = { od_mm: 323.85, wall_mm: 9.525, depth_pct_wall: 45, length_mm: 150, smys_mpa: 358.5, maop_mpa: 9.0, safety_factor: 1.39 };
const call = changes => server().call('pipe_corrosion_b31g', { ...BASE, ...changes });
const result = changes => call(changes).structuredContent.result;

describe('pipe_corrosion_b31g', () => {
  test('the issue golden case: short flaw, z = 7.294, failure 18.343 MPa, safe 13.196 MPa, accept', () => {
    const r = result({});
    expect(r.length_parameter_z).toBeCloseTo(7.294132235323294, 12);
    expect(r.failure_pressure_mpa).toBeCloseTo(18.34271754553716, 12);
    expect(r.safe_pressure_mpa).toBeCloseTo(13.196199673048318, 12);
    expect(r.branch).toBe('short flaw');
    expect(r.verdict).toBe('accept');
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
  ])('refuses %s', (_, changes, message) => {
    const r = call(changes);
    expect(r.isError).toBe(true);
    expect(r.content[0].text).toMatch(message);
  });
});
