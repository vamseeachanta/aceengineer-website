/**
 * thermal_growth: tests specific to this tool. Shared checks run in mcp-server.test.js.
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');

describe('thermal_growth', () => {
  test('tools/list states the method and the unit of every input', () => {
    const { json } = server().post({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
    const listed = json.result.tools.find(t => t.name === 'thermal_growth');
    expect(listed.description).toMatch(/free thermal growth.*unrestrained.*L α ΔT/);
    const growth = listed.inputSchema;
    const growthUnits = { length_m: 'm', expansion_coefficient_per_c: '1/°C', temperature_change_c: '°C' };
    expect(growth.required).toEqual(Object.keys(growthUnits));
    for (const [key, unit] of Object.entries(growthUnits)) expect(growth.properties[key].title).toContain(`[${unit}]`);
  });

  test('the catalogue qualifies shortening because cooling at zero expansion gives zero growth', () => {
    const tool = TOOLS.find(t => t.name === 'thermal_growth');
    const cooled = server().call(tool.name, {
      length_m: 0.025, expansion_coefficient_per_c: 0, temperature_change_c: -25,
    }).structuredContent;
    expect(cooled.result.free_growth_mm).toBe(0);
    expect(tool.catalog.page.summary).toContain('Cooling shortens a positive length only when &alpha; is positive.');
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
});
