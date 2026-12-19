/**
 * pipe_combined_loading: tests specific to this tool. Shared checks run in mcp-server.test.js.
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');

describe('pipe_combined_loading', () => {
  test('pipe_combined_loading applies the Equation (8) limit of each load condition', () => {
    const at = changes => server().call('pipe_combined_loading', {
      ...TOOLS.find(t => t.name === 'pipe_combined_loading').example, ...changes,
    }).structuredContent;
    // Tension alone: yield tension = 448.16 MPa x pi x 0.31115 m x 0.0127 m = 5563.6 kN.
    const yieldTension = 448160 * Math.PI * 0.31115 * 0.0127;
    const tension = { internal_pressure_mpa: 0, effective_tension_kn: 0.93 * yieldTension };
    expect(at({ ...tension, load_condition: 'operational' }).result.pass_fail).toBe('FAIL');
    for (const condition of ['extreme', 'hydrotest']) {
      const { result } = at({ ...tension, load_condition: condition });
      expect(result.pass_fail).toBe('PASS');
      expect(result.combined_load_limit).toBe(0.96);
      expect(result.utilisation).toBeCloseTo(0.93 / 0.96, 12);
    }
    expect(at({}).result.utilisation).toBeCloseTo(0.6259, 4); // hand check in review_basis
  });

  test('pipe_combined_loading cites the clause, states what it leaves out and warns on compression', () => {
    const tool = TOOLS.find(t => t.name === 'pipe_combined_loading');
    const envelope = server().call(tool.name, tool.example).structuredContent;
    expect(envelope.method.citations[0]).toMatchObject({ code_id: 'api-rp-1111-4t', revision: '2009', section: '4.3.1.2, equation (8)' });
    expect(envelope.assumptions.join(' ')).toMatch(/no bending term/);
    expect(envelope.validity_range.join(' ')).toMatch(/Section 4\.3\.1\).*Section 4\.3\.1\.1\).*apply separately/);
    const compressed = server().call(tool.name, { ...tool.example, effective_tension_kn: -500 }).structuredContent;
    expect(compressed.result.utilisation).toBe(envelope.result.utilisation);
    expect(compressed.warnings.join(' ')).toMatch(/compression/);
    expect(() => tool.compute({ ...tool.example, internal_pressure_mpa: NaN })).toThrow(/numeric range/);
  });
});
