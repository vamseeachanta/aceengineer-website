/**
 * seabed_pressure: tests specific to this tool. Shared checks run in mcp-server.test.js.
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');

describe('seabed_pressure', () => {
  test('tools/list states the output units and the unit of every input', () => {
    const { json } = server().post({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
    const listed = json.result.tools.find(t => t.name === 'seabed_pressure');
    expect(listed.description).toMatch(/bottom of a static fluid column.*Pa, MPa, bar and psi.*SI inputs/);
    const seabed = listed.inputSchema;
    const seabedUnits = { density_kg_m3: 'kg/m3', height_m: 'm', gravity_m_s2: 'm/s2', surface_pressure_pa: 'Pa' };
    expect(seabed.required).toEqual(Object.keys(seabedUnits));
    for (const [key, unit] of Object.entries(seabedUnits)) expect(seabed.properties[key].title).toContain(`[${unit}]`);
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
    // 1 psi = 0.45359237 kg x 9.80665 m/s2 / (0.0254 m)^2, exactly 6894.757293168361 Pa.
    expect(r.seabed_pressure_psi).toBeCloseTo(r.seabed_pressure_pa / 6894.757293168361, 9);
    expect(envelope.warnings).toEqual([]);
    const gauge = call(tool.name, { ...tool.example, surface_pressure_pa: 0 }).structuredContent;
    expect(gauge.result.seabed_pressure_pa).toBe(r.column_pressure_rise_pa);
    expect(gauge.warnings.join(' ')).toMatch(/column pressure rise only/);
    expect(() => tool.compute({ ...tool.example, height_m: NaN })).toThrow(/numeric range/);
  });

  test('gas specific gravity uses air at matching conditions, while liquid SG uses water', () => {
    const { result, warnings } = server().call('seabed_pressure', {
      density_kg_m3: 0.60 * 1.20, height_m: 10, gravity_m_s2: 9.81, surface_pressure_pa: 101325,
    }).structuredContent;
    expect(result.seabed_pressure_pa).toBeCloseTo(101395.632, 6);
    expect(warnings.join(' ')).toMatch(/liquid specific gravity.*water.*1000/i);
    expect(warnings.join(' ')).toMatch(/gas specific gravity.*air density.*reference conditions.*operating conditions/i);
  });

  test('a tall gas column needs a height average or compressible hydrostatics', () => {
    const { result, warnings } = server().call('seabed_pressure', {
      density_kg_m3: 1.20, height_m: 3000, gravity_m_s2: 9.81, surface_pressure_pa: 101325,
    }).structuredContent;
    expect(result.seabed_pressure_pa).toBe(136641);
    expect(warnings.join(' ')).toMatch(/gas column.*height-averaged density.*integrate.*compressible/i);
    expect(warnings.join(' ')).not.toMatch(/result stands/);
  });
});
