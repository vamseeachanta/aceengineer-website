/**
 * semisub_heave: tests specific to this tool. Shared checks run in mcp-server.test.js.
 */
const { server, toolNamed } = require('./mcp-tools/_helpers');

const tool = toolNamed('semisub_heave');
const RHO_G = 1.025 * 9.80665;

describe('semisub_heave', () => {
  test('tools/list keeps the entry under 1,300 characters and states the units', () => {
    const { post } = server();
    const reply = post({ jsonrpc: '2.0', id: 1, method: 'tools/list' });
    const listed = reply.json.result.tools.find(t => t.name === 'semisub_heave');
    expect(JSON.stringify(listed).length + 1).toBeLessThan(1300);
    expect(listed.description).toMatch(/natural, cancellation periods \(s\), RAO \(m\/m\), none near Tn undamped; z up from still water/);
    const p = listed.inputSchema.properties;
    expect(listed.inputSchema.required).toEqual(['members', 'mass_t', 'added_mass_t']);
    for (const [key, unit] of Object.entries({ mass_t: 't', added_mass_t: 't', damping_kn_s_m: 'kN s/m', water_depth_m: 'm', heading_deg: 'degrees' })) {
      expect(p[key].title).toContain(`[${unit}]`);
    }
  });

  test('natural period and stiffness by hand for the invented four-column hull', () => {
    const envelope = server().call(tool.name, tool.example).structuredContent;
    expect(envelope.code.ported_from.functions[0]).toBe('digitalmodel.naval_architecture.semisub_heave.heave_screen');
    const r = envelope.result;
    expect(r.waterplane_area_m2).toBe(576);
    expect(r.stiffness_kn_m).toBeCloseTo(RHO_G * 576, 9);
    expect(r.natural_period_s).toBeCloseTo(2 * Math.PI * Math.sqrt(42700.8 / (RHO_G * 576)), 12); // 17.063 s
    expect(r.rao_table).toHaveLength(26);
    expect(r.rao_table[0].period_s).toBe(5);
    expect(r.rao_table[25].period_s).toBe(30);
    expect(r.rao_table.every(row => row.rao_m_m >= 0)).toBe(true);
    expect(envelope.warnings).toEqual([]);
  });

  test('cancellation period of one column on a plate agrees with the closed form', () => {
    // 452.4 e^{-20k} = (452.4 - 113.1) e^{-14k}: k = ln(4/3) / 6, T = 2 pi / sqrt(g k) = 9.163 s.
    const args = {
      members: [
        { x_m: 0, y_m: 0, z_bottom_m: -14, z_top_m: 10, diameter_m: 12 },
        { x_m: 0, y_m: 0, z_bottom_m: -20, z_top_m: -14, diameter_m: 24 },
      ],
      mass_t: 5000, added_mass_t: 0, damping_kn_s_m: 100,
    };
    const k = Math.log(4 / 3) / 6;
    expect(tool.compute(args).result.cancellation_period_s).toBeCloseTo(2 * Math.PI / Math.sqrt(9.80665 * k), 6);
  });

  test('without damping there is no RAO within 15 % of the natural period, and a warning says so', () => {
    const { damping_kn_s_m: _, ...args } = tool.example;
    const out = tool.compute(args);
    const tn = out.result.natural_period_s;
    for (const row of out.result.rao_table) {
      if (Math.abs(row.period_s - tn) <= 0.15 * tn) expect(row.rao_m_m).toBeNull();
      else expect(row.rao_m_m).toBeGreaterThan(0);
    }
    expect(out.warnings.join(' ')).toMatch(/No damping given: no RAO value within 15 % of the natural period 17\.06 s/);
  });

  test('the doubly symmetric hull answers the same at 0 and 90 degrees heading', () => {
    const at = heading => tool.compute({ ...tool.example, heading_deg: heading }).result.rao_table.map(row => row.rao_m_m);
    const [zero, ninety] = [at(0), at(90)];
    zero.forEach((value, i) => expect(ninety[i]).toBeCloseTo(value, 12));
  });

  test('a hull scaled to 1e-100 m: the sign test does not underflow (issue #532, as digitalmodel)', () => {
    // rho g A for a 1e-100 m column is about 8e-200 kN/m, and the product of two such forces underflows to 0.
    // digitalmodel _cancellation compares signs, (a < 0) != (b < 0), and returns None for this column.
    const column = { members: [{ x_m: 0, y_m: 0, z_bottom_m: -20, z_top_m: 10, diameter_m: 1e-100 }], mass_t: 5000, added_mass_t: 0, damping_kn_s_m: 100 };
    const out = tool.compute(column);
    expect(out.result.cancellation_period_s).toBeNull();
    expect(out.warnings.join(' ')).toMatch(/do not cancel between 3 and 60 s/);
    // The column-on-plate case scaled by 1e-100 in diameter keeps the 4:1 area ratio, so T = 9.163 s still.
    const plate = {
      members: [
        { x_m: 0, y_m: 0, z_bottom_m: -14, z_top_m: 10, diameter_m: 12e-100 },
        { x_m: 0, y_m: 0, z_bottom_m: -20, z_top_m: -14, diameter_m: 24e-100 },
      ],
      mass_t: 5000, added_mass_t: 0, damping_kn_s_m: 100,
    };
    const k = Math.log(4 / 3) / 6;
    expect(tool.compute(plate).result.cancellation_period_s).toBeCloseTo(2 * Math.PI / Math.sqrt(9.80665 * k), 6);
  });
});
