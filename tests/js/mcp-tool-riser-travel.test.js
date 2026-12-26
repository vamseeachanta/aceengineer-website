/**
 * riser_travel: tests specific to this tool. Shared checks run in mcp-server.test.js.
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');

describe('riser_travel', () => {
  const tool = TOOLS.find(t => t.name === 'riser_travel');
  const { call } = server();
  const run = args => call('riser_travel', args);
  const ok = args => run(args).structuredContent;

  test('the invented example agrees with the hand calculation', () => {
    const { result } = ok(tool.example);
    // set-down = 1500 - sqrt(1500^2 - 60^2); stretch = (3e6 x 1500 - 1200 x 1500^2 / 2) / 2.4e9.
    expect(result.set_down_total_m).toBeCloseTo(1500 - Math.sqrt(1500 ** 2 - 60 ** 2), 12);
    expect(result.set_down_steady_m).toBeCloseTo(1500 - Math.sqrt(1500 ** 2 - 45 ** 2), 12);
    expect(result.static_stretch_m).toBeCloseTo(1.3125, 12);
    expect(result.bottom_tension_n).toBeCloseTo(3e6 - 1200 * 1500, 6);
    expect(result.up_travel_m).toBeCloseTo(5.5, 12);
    expect(result.down_travel_m).toBeCloseTo(1.2004803843844305 + 5.5, 12);
    expect(result.up_margin_m).toBeCloseTo(2, 12);
    expect(result.down_margin_m).toBeCloseTo(2.2995196156155693, 12);
    expect(result.verdict).toBe('PASS: margin 2.000 m to the up stop and 2.300 m to the down stop');
  });

  test('each direction is the sum of its own parts, and the governing direction is the smaller margin', () => {
    const { result: r } = ok(tool.example);
    const sum = parts => Object.values(parts).reduce((a, b) => a + b, 0);
    expect(sum(r.up_parts_m)).toBeCloseTo(r.up_travel_m, 12);
    expect(sum(r.down_parts_m)).toBeCloseTo(r.down_travel_m, 12);
    expect(r.down_parts_m.set_down_m).toBeCloseTo(r.set_down_total_m, 12);
    expect(r.governing_direction).toBe('up');
    expect(r.up_margin_m).toBeLessThan(r.down_margin_m);
  });

  test('the stretch joins the up travel only when the neutral position is untensioned', () => {
    const tensioned = ok(tool.example).result;
    expect(tensioned.stretch_in_up_travel_m).toBe(0);
    const untensioned = ok({ ...tool.example, neutral_position_basis: 'untensioned' }).result;
    expect(untensioned.stretch_in_up_travel_m).toBeCloseTo(1.3125, 12);
    expect(untensioned.up_travel_m).toBeCloseTo(tensioned.up_travel_m + 1.3125, 12);
    // The down travel is unchanged: the stretch acts in one direction only.
    expect(untensioned.down_travel_m).toBeCloseTo(tensioned.down_travel_m, 12);
    expect(ok({ ...tool.example, neutral_position_basis: 'untensioned' }).assumptions.join(' '))
      .toMatch(/neutral position is untensioned, so the static stretch of 1\.3125 m is counted/);
  });

  test('travel past a stop reads FAIL and names both directions', () => {
    const { result } = ok({
      ...tool.example, heave_amplitude_m: 6, up_travel_available_m: 5, down_travel_available_m: 6,
    });
    expect(result.up_margin_m).toBeCloseTo(-3, 12);
    expect(result.verdict).toBe('FAIL: travel past the up stop by 3.000 m; travel past the down stop by 3.200 m');
  });

  test('a sub-millimetre margin keeps its direction visible, as digitalmodel writes it', () => {
    const { result } = ok({ ...tool.example, up_travel_available_m: 5.5002 });
    // Python writes this margin with %.3g, not three decimals, so it does not read as 0.000.
    expect(result.verdict).toMatch(/margin 0\.0002 m to the up stop/);
    expect(result.verdict).not.toMatch(/margin 0\.000 m/);
  });

  test('a top tension that does not carry the riser is refused with the bottom tension', () => {
    const reply = run({ ...tool.example, top_tension_n: 1.5e6 });
    expect(reply.isError).toBe(true);
    expect(reply.content[0].text).toMatch(/does not carry the riser's weight in water/);
    expect(reply.content[0].text).toMatch(/bottom tension would be -300,000 N/);
  });

  test('an offset at or beyond the riser length is refused by name', () => {
    const reply = run({ ...tool.example, steady_offset_m: 900, dynamic_offset_m: 700 });
    expect(reply.isError).toBe(true);
    expect(reply.content[0].text).toMatch(/must be less than riser_length_m/);
  });

  test('the result is a screen and approves no design', () => {
    const envelope = ok(tool.example);
    expect(envelope.validity_range.join(' ')).toMatch(/approves no design/);
    expect(envelope.validity_range.join(' ')).toMatch(/no substitute for a dynamic analysis/);
    expect(envelope.assumptions.join(' ')).toMatch(/upper bound on the travel, not a time history/);
  });

  test('a zero dynamic offset is called out, because the set-down then carries the mean offset only', () => {
    const envelope = ok({ ...tool.example, dynamic_offset_m: 0 });
    expect(envelope.warnings.join(' ')).toMatch(/dynamic_offset_m is zero/);
    expect(envelope.result.set_down_total_m).toBeCloseTo(envelope.result.set_down_steady_m, 12);
  });
});
