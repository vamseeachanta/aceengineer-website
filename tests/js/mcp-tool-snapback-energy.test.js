/**
 * snapback_energy: tests specific to this tool. Shared checks run in mcp-server.test.js.
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');

describe('snapback_energy', () => {
  test('snapback_energy equals half the load times the stretch and gives no safe distance', () => {
    const tool = TOOLS.find(t => t.name === 'snapback_energy');
    const { call } = server();
    const envelope = call(tool.name, tool.example).structuredContent;
    // Stretch 0.5 x 50 x 0.20 = 5 m; energy 0.5 x 980.665 kN x 5 m.
    expect(envelope.result.line_stretch_m).toBeCloseTo(5, 12);
    expect(envelope.result.stored_energy_kj).toBeCloseTo(0.5 * 980.665 * 5, 9);
    // The energy grows with the square of the load.
    expect(call(tool.name, { ...tool.example, line_load_t: 200 }).structuredContent.result.stored_energy_kj)
      .toBeCloseTo(4 * envelope.result.stored_energy_kj, 8);
    expect(envelope.warnings.join(' ')).toMatch(/does not mean that a line is safe/);
    expect(envelope.validity_range.join(' ')).toMatch(/does not give the snap-back zone/);
    expect(envelope.method.citations[0]).toMatchObject({ code_id: 'digitalmodel', section: 'snapback_recoil_energy' });
    expect(() => tool.compute({ ...tool.example, line_load_t: NaN })).toThrow(/numeric range/);
  });
});
