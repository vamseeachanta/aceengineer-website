/**
 * pipe_pressure_containment_dnv: tests specific to this tool. Shared checks run in mcp-server.test.js.
 */
const { server } = require('./mcp-tools/_helpers');

describe('pipe_pressure_containment_dnv', () => {
  const { call } = server();
  const run = args => call('pipe_pressure_containment_dnv', args);

  test('the containment ceiling limits design pressure without establishing an operating pressure', () => {
    const { result } = run({
      outside_diameter_m: 0.508, wall_thickness_m: 0.0127, smys_mpa: 485, smts_mpa: 570, safety_class: 'normal',
      fabrication_tolerance_pct: 10, corrosion_allowance_m: 0.002, temperature_derating_mpa: 20, design_pressure_mpa: 10,
    }).structuredContent;
    const limit = 19.49885 / (1.1 * 1.15 * 1.138);
    expect(result.allowable_design_pressure_mpa).toBeCloseTo(limit, 5);
    expect(result.design_pressure_to_allowable).toBeCloseTo(10 / limit, 5);
    expect(result.design_pressure_within_allowable).toBe(true);
    expect(Object.keys(result).join(' ')).not.toMatch(/maop/i);
  });

  test('the low-class screen identifies its conservative test assumption without declaring a governing condition', () => {
    const { result, warnings, method } = run({
      outside_diameter_m: 0.3239, wall_thickness_m: 0.01905, smys_mpa: 448, smts_mpa: 531, safety_class: 'low',
      fabrication_tolerance_pct: 12.5, corrosion_allowance_m: 0.003, temperature_derating_mpa: 30, design_pressure_mpa: 30.5,
    }).structuredContent;
    expect(result.governing_limit).toBeNull();
    expect(warnings.join(' ')).toMatch(/conservative.*operating wall and strength/i);
    expect(JSON.stringify(method)).not.toMatch(/test governs/i);
    expect(result.allowable_design_pressure_mpa).toBeCloseTo(29.9592, 4);
    expect(result.design_pressure_within_allowable).toBe(false);
  });

  test.each([{}, { design_pressure_mpa: 0 }])('refuses an exactly consumed wall with %j', pressure => {
    const reply = run({
      outside_diameter_m: 0.1143, wall_thickness_m: 0.005, smys_mpa: 358, smts_mpa: 455, safety_class: 'normal',
      fabrication_tolerance_pct: 10, corrosion_allowance_m: 0.0045, ...pressure,
    });
    expect(reply.isError).toBe(true);
    expect(reply.content[0].text).toMatch(/corrosion_allowance_m must be positive/);
  });

  test('tools/list describes the DNV-OS-F101 (October 2013) basis and its limits', () => {
    const { json } = server().post({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
    const tool = json.result.tools.find(t => t.name === 'pipe_pressure_containment_dnv');
    expect(tool.description).toMatch(/DNV-OS-F101 Section 5.*burst resistance.*allowable design pressure.*safety class.*No external pressure/i);
  });
});
