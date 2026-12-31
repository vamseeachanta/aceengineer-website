/**
 * riser_top_tension: tests specific to this tool. Shared checks run in mcp-server.test.js.
 */
const fs = require('fs');
const path = require('path');
const { server, TOOLS, ROOT } = require('./mcp-tools/_helpers');

describe('riser_top_tension', () => {
  const tool = TOOLS.find(t => t.name === 'riser_top_tension');
  const { call } = server();
  const run = args => call('riser_top_tension', args);
  const ok = args => run(args).structuredContent;

  test('the invented example agrees with the hand calculation', () => {
    const { result } = ok(tool.example);
    // Ws fwt = 4000 x 1.05; Bn fbt = 2500 x 0.96; Ai (dm Hm - dw Hw) = 0.19 (14 x 1520 - 10.05 x 1500).
    expect(result.submerged_weight_term_kn).toBeCloseTo(4200, 9);
    expect(result.buoyancy_term_kn).toBeCloseTo(-2400, 9);
    expect(result.contents_term_kn).toBeCloseTo(1178.95, 9);
    expect(result.slip_ring_tension_kn).toBeCloseTo(2978.95, 9);
    // N / (Rf (N - n)) = 6 / (0.9 x 5); T = T_SR x factor x fleet-angle factor.
    expect(result.tensioner_system_factor).toBeCloseTo(6 / 4.5, 12);
    expect(result.minimum_top_tension_kn).toBeCloseTo(2978.95 * (6 / 4.5) * 1.02, 9); // 4,051.372
    expect(result.minimum_top_tension_kn).toBeCloseTo(4051.372, 3);
  });

  test('the parts add up to the slip-ring tension and the top tension', () => {
    const { result: r } = ok(tool.example);
    const sr = r.submerged_weight_kn + r.weight_tolerance_kn - r.buoyancy_uplift_kn + r.buoyancy_loss_kn + r.contents_term_kn;
    expect(sr).toBeCloseTo(r.slip_ring_tension_kn, 9);
    expect(r.weight_tolerance_kn).toBeCloseTo(200, 9);
    expect(r.buoyancy_loss_kn).toBeCloseTo(100, 9);
    expect(r.slip_ring_tension_kn + r.efficiency_and_fleet_angle_kn + r.tensioners_lost_kn).toBeCloseTo(r.minimum_top_tension_kn, 9);
    // With no unit lost, the top tension is T_SR x 1/Rf x fleet-angle factor.
    expect(r.minimum_top_tension_no_unit_lost_kn).toBeCloseTo(2978.95 / 0.9 * 1.02, 9);
  });

  test('the tension with one tensioner lost is returned whatever the number of failed units given', () => {
    const two = ok({ ...tool.example, n_lost: 2 }).result;
    expect(two.minimum_top_tension_kn).toBeCloseTo(2978.95 * (6 / (0.9 * 4)) * 1.02, 9);
    expect(two.minimum_top_tension_one_unit_lost_kn).toBeCloseTo(ok(tool.example).result.minimum_top_tension_kn, 9);
    const single = ok({ ...tool.example, tensioners: 1, n_lost: 0 }).result;
    expect(single.minimum_top_tension_one_unit_lost_kn).toBeNull();
  });

  test('the factors held by digitalmodel are used when none is given, and the result says so', () => {
    const { f_wt, f_bt, ...bare } = tool.example;
    const envelope = ok(bare);
    expect(envelope.result.f_wt).toBe(1.05);
    expect(envelope.result.f_bt).toBe(0.96);
    expect(envelope.assumptions.join(' ')).toMatch(/f_wt = 1\.05 and f_bt = 0\.96 as held by digitalmodel/);
  });

  test('a production riser is refused, and the reason is given', () => {
    const reply = run({ ...tool.example, riser_type: 'production' });
    expect(reply.isError).toBe(true);
    expect(reply.content[0].text).toMatch(/drilling risers only/);
  });

  test('a riser with net uplift at the slip ring is refused with its tension', () => {
    const reply = run({ ...tool.example, buoyancy_kn: 6000 });
    expect(reply.isError).toBe(true);
    expect(reply.content[0].text).toMatch(/slip-ring tension is -381\.05 kN/);
  });

  test('the result is a screen and approves no design', () => {
    expect(ok(tool.example).validity_range.join(' ')).toMatch(/approves no design/);
  });
  // ABS GN Drilling Riser Analysis (2017) 3/3 iii): Ws is the submerged riser weight above the point of consideration,
  // and Hm, Hw run to that point. The riser hangs below the slip ring, so Ws is the riser below it (#529 after-merge read).
  test('Ws is defined as the riser below the slip ring, down to the point of consideration', () => {
    const said = ok(tool.example).assumptions.join(' ');
    expect(said).toMatch(/Ws is the weight in water of the riser below the slip ring, down to the point of consideration \(usually the LMRP\)/);
    expect(said).toMatch(/Hm and Hw run to the same point/);
    expect(said).not.toMatch(/above the slip ring/);
  });

  test('no public text calls Ws the weight above the slip ring', () => {
    const files = ['mcp-server/tools/riser-top-tension.js', 'scripts/mcp/report-tools/riser_top_tension.js',
      'docs/mcp/tools/riser_top_tension.md', 'tests/mcp-acceptance/questions/riser_top_tension.json'];
    for (const f of files) expect([f, fs.readFileSync(path.join(ROOT, f), 'utf8')]).not.toEqual([f, expect.stringMatching(/above the slip ring|to the slip ring/)]);
    const labels = require('../../scripts/mcp/report-tools/riser_top_tension.js').labels;
    expect(labels.submerged_weight_kn[0]).toBe('Riser weight in water below the slip ring, to the point of consideration');
  });

  test('the short-mud-column warning names the point of consideration', () => {
    const { warnings } = ok({ ...tool.example, mud_column_m: 1400 });
    expect(warnings.join(' ')).toMatch(/In a riser full of mud down to the point of consideration it is normally the longer/);
  });

  test('the efficiency is said to exclude the fleet angle, which has its own factor', () => {
    expect(ok(tool.example).assumptions.join(' ')).toMatch(/Rf here excludes the fleet angle/);
  });

  test('ABS weighing requirements apply independently to the weight and buoyancy factors', () => {
    const weight = /f_wt below 1\.05.*accurately weighed/;
    const buoyancy = /f_bt above 0\.96.*buoyancy material.*weighed.*submerged.*compress.*rated water depth/;
    const lighter = ok({ ...tool.example, f_wt: 1 }).assumptions.join(' ');
    expect(lighter).toMatch(weight);
    expect(lighter).not.toMatch(buoyancy);
    const moreLift = ok({ ...tool.example, f_bt: 0.98 });
    expect(moreLift.result.minimum_top_tension_kn).toBeCloseTo(3983.372, 6);
    expect(moreLift.assumptions.join(' ')).toMatch(buoyancy);
    expect(moreLift.assumptions.join(' ')).not.toMatch(weight);
    expect(ok(tool.example).assumptions.join(' ')).not.toMatch(/f_wt below|f_bt above/);
  });

  test.each([
    [1520, 23.75, 'increase'],
    [1507.5, 0, 'do not change'],
    [1500, -14.25, 'reduce'],
  ])('lighter mud over %s m warns according to the signed contents term', (mud_column_m, term, effect) => {
    const { result, warnings } = ok({ ...tool.example, mud_kn_m3: 10, mud_column_m });
    expect(result.contents_term_kn).toBeCloseTo(term, 9);
    expect(warnings.join(' ')).toContain('bore contents ' + effect + ' the tension');
  });

  test('the net-uplift refusal says the tension is not positive, and a mud density as a specific gravity is pointed to', () => {
    const uplift = run({ ...tool.example, buoyancy_kn: 6000 }).content[0].text;
    expect(uplift).toMatch(/is not positive: the factored buoyancy is not outweighed by the factored riser weight and the bore contents/);
    expect(uplift).not.toMatch(/carry more than/);
    const sg = run({ ...tool.example, mud_kn_m3: 1.43 });
    expect(sg.isError).toBe(true);
    expect(sg.content[0].text).toMatch(/mud_kn_m3.*a specific gravity by 9\.80665; a mud weight in ppg by 1\.1751/s);
  });

  // Accepted domain: every field a finite JSON number in its schema range (tensioners, n_lost whole numbers),
  // riser_type one of the enum. The server's schema validator (mcp-server/validate.js) refuses the rest before compute.
  test.each(Object.keys(tool.inputSchema.properties))('%s refuses booleans, null (NaN), text, objects and lists', field => {
    for (const bad of [true, false, null, NaN, Infinity, 'about 4000', '1e3x', '', {}, [], [1]]) {
      const reply = run({ ...tool.example, [field]: bad });
      expect([field, bad, reply.isError]).toEqual([field, bad, true]);
    }
  });
});
