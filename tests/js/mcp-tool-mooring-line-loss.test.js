/**
 * mooring_line_loss: tests specific to this tool. Shared checks run in mcp-server.test.js.
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');

const semi = () => {
  const lines = [];
  for (const base of [45, 135, 225, 315]) {
    for (const d of [-5, 0, 5]) {
      const b = base * Math.PI / 180;
      lines.push({ xyz_m: [40 * Math.cos(b), 40 * Math.sin(b), -20], az_deg: base + d, pre_kn: 1600,
        segs: [[250, 1.45, 760000, 9000], [1600, 0.06, 180000, 10000], [120, 1.45, 760000, 9000]] });
    }
  }
  return { depth_m: 1200, lines, load_kn: 3000, load_deg: 30, hull_m: [[38, 38, -24]] };
};

describe('mooring_line_loss', () => {
  test('tools/list fits the 1,300-character budget and states the segment order and units', () => {
    const { json } = server().post({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
    const listed = json.result.tools.find(t => t.name === 'mooring_line_loss');
    expect(JSON.stringify(listed).length).toBeLessThan(1300);
    expect(listed.inputSchema.properties.lines.items.properties.segs.title).toMatch(/length \[m\], wet weight \[kN\/m\], EA \[kN\], MBL \[kN\]/);
  });

  test('12 invented lines end within 5 s and find the worst line from every case', () => {
    const { call } = server();
    const started = Date.now();
    const envelope = call('mooring_line_loss', semi()).structuredContent;
    expect(Date.now() - started).toBeLessThan(5000);
    const r = envelope.result;
    // digitalmodel example (PRO-134): L8 worst at 2.9545, intact offset 11.087 m, L7 largest at 20.303 m.
    expect(r.worst_line_to_lose).toBe('L8');
    expect(r.worst_case_min_safety_factor).toBeCloseTo(2.95454, 4);
    expect(r.intact.offset_m).toBeCloseTo(11.08699, 4);
    expect(r.line_removed).toHaveLength(12);
    expect(r.intact.lines[0].clearance['point 1'].signed_clearance_m).toBeCloseTo(10.32825, 4);
    expect(envelope.assumptions.join(' ')).toMatch(/transient overshoot after a line breaks is not included/);
    expect(envelope.validity_range.join(' ')).toMatch(/approves no design/);
  });

  test('zero load reproduces the pretension and a symmetric spread has no sway', () => {
    const tool = TOOLS.find(t => t.name === 'mooring_line_loss');
    const { call } = server();
    const still = call(tool.name, { ...tool.example, load_kn: 0 }).structuredContent.result;
    for (const row of still.intact.lines) expect(row.fairlead_tension_kn).toBeCloseTo(1000, 6);
    const r = call(tool.name, tool.example).structuredContent.result;
    expect(Math.abs(r.intact.offset_y_m)).toBeLessThan(1e-9);
    expect(r.worst_line_to_lose).toBe('L3');
  });
});
