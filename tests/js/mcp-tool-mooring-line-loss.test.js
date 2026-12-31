/**
 * mooring_line_loss: tests specific to this tool. Shared checks run in mcp-server.test.js.
 */
const { server, toolNamed } = require('./mcp-tools/_helpers');

const name = 'mooring_line_loss';
const { example } = toolNamed(name);
const run = args => server().call(name, args).structuredContent;

const semi = () => {
  const lines = [];
  for (const base of [45, 135, 225, 315]) {
    for (const d of [-5, 0, 5]) {
      const b = base * Math.PI / 180;
      lines.push({ xyz_m: [40 * Math.cos(b), 40 * Math.sin(b), -20], az_deg: base + d, pre_kn: 1600,
        segs: [[250, 1.45, 760000, 9000], [1600, 0.06, 180000, 10000], [120, 1.45, 760000, 9000]] });
    }
  }
  return { water_depth_m: 1200, lines, load_kn: 3000, load_deg: 30, hull_m: [[38, 38, -24]] };
};

describe('mooring_line_loss', () => {
  test('tools/list fits the 1,300-character budget and states the segment order and units', () => {
    const { json } = server().post({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
    const listed = json.result.tools.find(t => t.name === 'mooring_line_loss');
    expect(JSON.stringify(listed).length).toBeLessThan(1300);
    expect(listed.title).toBe('Mooring line loss');
    expect(listed.annotations).toEqual({ readOnlyHint: true, destructiveHint: false, openWorldHint: false });
    expect(listed.inputSchema.properties.lines.items.properties.segs.title).toMatch(/length \[m\], wet weight \[kN\/m\], EA \[kN\], MBL \[kN\]/);
  });

  test('find_tool ranks a mooring loss first and tool_details states evidence and limits', () => {
    const { call } = server();
    const { matches } = call('find_tool', { job: 'Worst offset and safety factor after a mooring line breaks' }).structuredContent.result;
    expect(matches[0].tool).toBe(name);
    const { entry, worked_example } = call('tool_details', { tool: name }).structuredContent.result;
    expect(entry.checked_against.comparator).toContain('spread_mooring_screen.screen');
    expect(entry.known_limits.join(' ')).toContain('transient overshoot');
    expect(worked_example.result.intact.stiffness_kn_per_m.k_xx).toBeCloseTo(63.01533, 4);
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
    expect(r.largest_offset_line_lost).toBe('L7');
    expect(r.largest_offset_m).toBeCloseTo(20.30278, 4);
    expect(r.line_removed.map(c => c.removed_line)).toEqual(semi().lines.map((_, i) => `L${i + 1}`));
    expect(r.intact.lines[0].clearance['point 1'].signed_clearance_m).toBeCloseTo(10.32825, 4);
    expect(envelope.assumptions.join(' ')).toMatch(/transient overshoot after a line breaks is not included/);
    expect(envelope.validity_range.join(' ')).toMatch(/approves no design/);
  });

  test('the grounded chain rise gives the unloaded span and pretension', () => {
    const { result: r, assumptions } = run({ ...example, load_kn: 0 });
    // w z = T - H + (T² - H²)/(2 EA) for a chain tangent to the bed.
    const h = Math.sqrt((700000 + 1000) ** 2 - 2 * 700000 * 1.5 * 190) - 700000;
    const v = Math.sqrt(1000 ** 2 - h ** 2);
    const span = 1000 * (1 + h / 700000) + (h * Math.asinh(v / h) - v) / 1.5;
    expect(r.anchors_m[0].anchor_x_m).toBeCloseTo(30 + span, 6);
    expect(r.intact.offset_m).toBe(0);
    for (const row of r.intact.lines) {
      expect(row.fairlead_tension_kn).toBeCloseTo(1000, 6);
      expect(row.horizontal_tension_kn).toBeCloseTo(h, 5);
      expect(row.grounded_length_m).toBeCloseTo(1000 - v / 1.5, 5);
    }
    expect(assumptions.join(' ')).toContain('1000 m, 1.5 kN/m, 700000 kN EA, 8000 kN MBL');
  });

  test('the surviving transverse pair resists the load after losing L3', () => {
    const { water_depth_m, ...args } = example;
    const { result: r } = run({ ...args, depth_m: water_depth_m });
    expect(r.intact.offset_y_m).toBe(0);
    expect(r.intact.offset_m).toBeCloseTo(6.6540455, 6);
    expect(r.worst_line_to_lose).toBe('L3');
    const loss = r.line_removed[2];
    const [l1, l2, l4] = loss.lines;
    expect(l1.slack).toBe(true);
    expect(l2.horizontal_tension_kn).toBeCloseTo(l4.horizontal_tension_kn, 6);
    const span = r.anchors_m[1].anchor_y_m - 30;
    const projected = l2.horizontal_tension_kn * loss.offset_x_m / Math.hypot(span, loss.offset_x_m);
    expect(2 * projected - l1.horizontal_tension_kn).toBeCloseTo(400, 6);
    expect(r.worst_case_min_safety_factor).toBeCloseTo(8000 / 1520.90925, 6);
  });

  test('hull clearance is signed, projected and unavailable off the span or on a slack line', () => {
    const { result: r } = run({ ...example, hull_m: [[30, 0, -12], [30, 0, -8], [29, 0, -8], [30, 2, -12]] });
    const gaps = r.intact.lines[0].clearance;
    // L1 fairlead elevation is -10 m. The fourth point also lies 2 m across the line plane.
    expect(gaps['point 1'].signed_clearance_m).toBeCloseTo(-2, 5);
    expect(gaps['point 2'].signed_clearance_m).toBeCloseTo(2, 5);
    expect(gaps['point 3'].status).toBe('not_evaluated');
    expect(gaps['point 4'].out_of_plane_offset_m).toBeCloseTo(2, 5);
    expect(r.line_removed[2].lines[0].clearance['point 1'].reason).toMatch(/slack/);
  });

  test('mirror-image losses use input order for labels and retain the actual extrema', () => {
    // At 0 degrees, the 120° and 240° lines are reflections about x.
    const lines = [0, 120, 240].map(deg => {
      const a = deg * Math.PI / 180;
      return { xyz_m: [25 * Math.cos(a), 25 * Math.sin(a), -15], pre_kn: 800,
        segs: [[400, 1.2, 600000, 7000], [900, 0.05, 150000, 8000]] };
    });
    const { result: r, warnings } = run({ water_depth_m: 500, lines, load_kn: 250, load_deg: 0 });
    const [, a, b] = r.line_removed;
    expect(r.intact.governing_line).toBe('L2');
    expect(a.offset_x_m).toBeCloseTo(b.offset_x_m, 7);
    expect(a.offset_y_m).toBeCloseTo(-b.offset_y_m, 7);
    expect(r.worst_line_to_lose).toBe('L2');
    expect(r.largest_offset_line_lost).toBe('L2');
    expect(r.largest_offset_m).toBe(Math.max(a.offset_m, b.offset_m));
    expect(r.worst_case_min_safety_factor).toBe(Math.min(a.min_safety_factor, b.min_safety_factor));
    expect(warnings.join(' ')).toContain('L2, L3 tie');
  });

  test('a one-sided pattern warns of unbalanced pretensions and fairleads past anchors', () => {
    const lines = [85, 90, 95].map((az_deg, i) => ({ ...example.lines[i], az_deg }));
    const { warnings } = run({ ...example, lines, load_deg: 90 });
    expect(warnings[0]).toMatch(/do not balance at zero offset/);
    expect(warnings[1]).toMatch(/Intact spread.*beyond the anchor.*L1, L2, L3/);
    expect(warnings[2]).toMatch(/Loss of L1.*L2, L3/);
  });

  test('pretension greater than the fairlead segment MBL warns about units', () => {
    const input = structuredClone(example);
    input.lines[0].segs[0][3] = 950;
    expect(run(input).warnings.join(' ')).toContain('Pretension exceeds the breaking load');
  });
});
