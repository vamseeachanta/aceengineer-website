/**
 * pipe_wall_thickness: tests specific to this tool. Shared checks run in mcp-server.test.js.
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');

describe('pipe_wall_thickness', () => {
  test('tools/list states the units of every input and the four code blocks', () => {
    const { json } = server().post({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
    const listed = json.result.tools.find(t => t.name === 'pipe_wall_thickness');
    expect(listed.description).toMatch(/wall thickness in mm.*B31\.1, B31\.3, B31\.4 and B31\.8/);
    const wall = listed.inputSchema;
    expect(wall.required).toEqual(['design_pressure_mpa', 'outside_diameter_mm', 'corrosion_allowance_mm', 'mill_undertolerance_fraction']);
    const wallUnits = {
      design_pressure_mpa: 'MPa', outside_diameter_mm: 'mm', corrosion_allowance_mm: 'mm',
      mill_undertolerance_fraction: 'dimensionless', smys_mpa: 'MPa', smts_mpa: 'MPa',
    };
    for (const [key, unit] of Object.entries(wallUnits)) expect(wall.properties[key].title).toContain(`[${unit}]`);
    for (const code of ['b31_1', 'b31_3', 'b31_4', 'b31_8']) {
      const block = wall.properties[code];
      expect(block.additionalProperties).toBe(false);
      for (const [key, sub] of Object.entries(block.properties)) {
        expect(block.required).toContain(key);
        const field = sub.$ref ? wall.$defs[sub.$ref.split('/').pop()] : sub;
        expect(field.title).toContain(key === 'allowable_stress_mpa' ? '[MPa]' : '[dimensionless]');
      }
    }
  });

  test('B31.4 calls for an installation-specific factor and uses the one supplied', () => {
    const { call } = server();
    const wall = design_factor => call('pipe_wall_thickness', {
      design_pressure_mpa: 10, outside_diameter_mm: 323.9, corrosion_allowance_mm: 0, mill_undertolerance_fraction: 0.125,
      smys_mpa: 450, b31_4: { design_factor, joint_factor: 1 },
    }).structuredContent.result;
    expect(wall(0.72).governing_nominal_thickness_mm).toBeCloseTo(4.9985, 4);
    expect(wall(0.60).governing_nominal_thickness_mm).toBeCloseTo(5.9981, 4);
    expect(wall(0.72).why_they_differ.join(' ')).toMatch(/B31\.4.*installation.*riser/);
  });

  test('B31.3 refuses an ordered wall above D/6 as a tool limit even when pressure wall is only 2.288 mm', () => {
    const reply = server().call('pipe_wall_thickness', {
      design_pressure_mpa: 20, outside_diameter_mm: 33.4, corrosion_allowance_mm: 3, mill_undertolerance_fraction: 0.125,
      smts_mpa: 414, b31_3: { allowable_stress_mpa: 138, quality_factor: 1, weld_strength_factor: 1, y: 0.4 },
    });
    expect(reply.isError).toBe(true);
    expect(reply.content[0].text).toMatch(/ordered wall, 6\.043 mm.*D\/6.*conservative tool limit/);
    expect(reply.content[0].text).not.toMatch(/needs a thick-wall design under the code/);
  });

  test('the ordinary pressure note starts at the 0.1 MPa warning boundary', () => {
    const tool = TOOLS.find(t => t.name === 'pipe_wall_thickness');
    const reply = design_pressure_mpa => server().call(tool.name, { ...tool.example, design_pressure_mpa }).structuredContent;
    expect(reply(0.01).warnings.join(' ')).toMatch(/design_pressure_mpa.*below/);
    expect(reply(0.01).assumptions.join(' ')).not.toContain('no warning is given');
    expect(reply(0.1).assumptions.join(' ')).toContain('ksi was meant');
  });

  test('pipe_wall_thickness reports each code with its basis and the reasons they differ', () => {
    const tool = TOOLS.find(t => t.name === 'pipe_wall_thickness');
    const envelope = server().call(tool.name, tool.example).structuredContent;
    expect(envelope.code.ported_from.functions).toEqual([
      'digitalmodel.process_piping.b31_wall_thickness.compare_b31_wall_thickness',
      'digitalmodel.process_piping.pressure.pressure_thickness',
    ]);
    const r = envelope.result;
    expect(r.codes.map(c => c.code)).toEqual(['ASME B31.1', 'ASME B31.3', 'ASME B31.4', 'ASME B31.8']);
    expect(r.governing_code).toBe('ASME B31.1');
    expect(r.why_they_differ.join(' ')).toMatch(/Allowable stress.*design factor.*Temperature.*Mill tolerance.*Joint efficiency/);
    expect(r.codes.map(c => c.mill_undertolerance_applied)).toEqual([true, true, false, false]);
    for (const c of envelope.method.citations) expect(c.revision).toBeNull();
    expect(envelope.method.references.join(' ')).not.toMatch(/\b(19|20)\d\d\b/);
    expect(envelope.warnings.join(' ')).toMatch(/stress table.*edition/);
  });

  test('pipe_wall_thickness matches each formula by hand and runs one code alone', () => {
    const tool = TOOLS.find(t => t.name === 'pipe_wall_thickness');
    const { call } = server();
    const byCode = args => Object.fromEntries(call(tool.name, args).structuredContent.result.codes.map(c => [c.code, c]));
    const r = byCode(tool.example);
    expect(r['ASME B31.1'].pressure_design_thickness_mm).toBeCloseTo(3239 / 244, 12);
    expect(r['ASME B31.3'].nominal_thickness_mm).toBeCloseTo((3239 / 284 + 3) / 0.875, 12);
    expect(r['ASME B31.4'].nominal_thickness_mm).toBeCloseTo(3239 / 347.04 + 3, 12);
    expect(r['ASME B31.8'].stress_basis_mpa).toBeCloseTo(173.52, 12);
    const gasOnly = { ...tool.example, b31_8: { design_factor: 0.5, joint_factor: 1, temperature_derating_factor: 0.9 } };
    delete gasOnly.b31_1; delete gasOnly.b31_3; delete gasOnly.b31_4; delete gasOnly.smts_mpa;
    const g = call(tool.name, gasOnly).structuredContent;
    expect(g.result.codes).toHaveLength(1);
    expect(g.result.codes[0].pressure_design_thickness_mm).toBeCloseTo(3239 / (241 * 0.9), 12);
    expect(g.warnings).toHaveLength(1);
    expect(() => tool.compute({ ...tool.example, design_pressure_mpa: NaN })).toThrow(/numeric range/);
  });
});
