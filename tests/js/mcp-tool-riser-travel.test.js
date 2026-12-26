/**
 * riser_travel: tests specific to this tool. Shared checks run in mcp-server.test.js.
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');

describe('riser_travel', () => {
  test('tools/list names every input with its unit and fits the 1,300-character budget', () => {
    const { json } = server().post({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
    const listed = json.result.tools.find(t => t.name === 'riser_travel');
    expect(JSON.stringify(listed).length).toBeLessThan(1300);
    const units = {
      length_m: 'm', tension_kn: 'kN', weight_kn_m: 'kN/m', ea_kn: 'kN', offset_mean_m: 'm', offset_dyn_m: 'm',
      heave_m: 'm', tide_m: 'm', draft_m: 'm', up_stroke_m: 'm', down_stroke_m: 'm',
    };
    for (const [key, unit] of Object.entries(units)) expect(listed.inputSchema.properties[key].title).toContain(`[${unit}]`);
    expect(listed.inputSchema.properties.neutral.enum).toEqual(['tensioned', 'untensioned']);
  });

  test('each part is shown and adds up; a negative margin reads FAIL in words', () => {
    const tool = TOOLS.find(t => t.name === 'riser_travel');
    const { call } = server();
    const pass = call(tool.name, tool.example).structuredContent;
    const r = pass.result;
    // digitalmodel hand case: set-down 2.28743 m, down 5.28743 m, margin 2.21257 m; up 3.0 m.
    expect(r.down_travel_m).toBeCloseTo(5.28743, 4);
    expect(r.down_set_down_m + r.down_heave_m + r.down_tide_m + r.down_draft_m).toBeCloseTo(r.down_travel_m, 12);
    expect(r.up_heave_m + r.up_tide_m + r.up_draft_m + r.up_stretch_m).toBeCloseTo(r.up_travel_m, 12);
    expect(r.pass_fail).toBe('PASS');
    expect(pass.method.description).toMatch(/L − √\(L² − X²\)/);
    expect(pass.validity_range.join(' ')).toMatch(/approves no design/);
    const fail = call(tool.name, { ...tool.example, down_stroke_m: 5 }).structuredContent.result;
    expect(fail.down_margin_m).toBeLessThan(0);
    expect(fail.pass_fail).toBe('FAIL');
    expect(fail.summary).toBe('FAIL: travel past the down stop by 0.287 m');
    // A unit check withholds the passing verdict, and the words do not say PASS (#452 review).
    const doubt = call(tool.name, { ...tool.example, tension_kn: 40000 }).structuredContent.result;
    expect(doubt.pass_fail).toBe('CHECK_UNITS');
    expect(doubt.summary).not.toMatch(/PASS/);
  });
});
