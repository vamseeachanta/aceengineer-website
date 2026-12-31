'use strict';

const { server, toolNamed } = require('./mcp-tools/_helpers');
const { fields } = require('../mcp-acceptance/discovery');
const { PER_ADDED_TOOL } = require('../mcp-acceptance/list-limit');
const { cases } = require('./fixtures/mcp-golden/riser_travel.json');

const tool = toolNamed('riser_travel');
const { call, post } = server();
const run = changes => call(tool.name, { ...tool.example, ...changes }).structuredContent;

test('riser_travel is discoverable with units and read-only hints within the list budget', () => {
  const { json } = post({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
  const listed = json.result.tools.find(t => t.name === tool.name);
  expect(JSON.stringify(listed).length + 1).toBeLessThan(PER_ADDED_TOOL);
  expect(listed.title).toBe('Riser travel at the tensioner');
  expect(listed.annotations).toEqual({ readOnlyHint: true, destructiveHint: false, openWorldHint: false });
  const schema = fields(listed.inputSchema);
  const units = {
    length_m: 'm', tension_kn: 'kN', weight_kn_m: 'kN/m', riser_ea_kn: 'kN', offset_mean_m: 'm', offset_dyn_m: 'm',
    heave_m: 'm', tide_m: 'm', draft_change_m: 'm', up_stroke_m: 'm', down_stroke_m: 'm',
  };
  for (const [key, unit] of Object.entries(units)) expect(schema['$.' + key].unit).toBe(unit);
  expect(schema['$.neutral'].enum).toEqual(['tensioned', 'untensioned']);
  const found = call('find_tool', { job: 'Riser tensioner stroke and set-down from offset' }).structuredContent.result;
  expect(found.matches[0].tool).toBe(tool.name);
  const { entry, worked_example } = call('tool_details', { tool: tool.name }).structuredContent.result;
  expect(entry.checked_against.check_kind).toBe('hand calculation only');
  expect(entry.known_limits.join(' ')).toMatch(/coincide/);
  expect(worked_example.result).toEqual(run({}).result);
});

test.each(cases.filter(c => c.outcome))('riser_travel hand check at $arguments.length_m m', c => {
  const a = c.arguments;
  const { result: r, method, validity_range } = run(a);
  // Direct triangle height and average of the two end tensions, in metres and kN.
  const L = a.length_m;
  const drop = x => L - Math.sqrt(L ** 2 - x ** 2);
  const bottom = a.tension_kn - a.weight_kn_m * L;
  const extension = (a.tension_kn + bottom) * L / (2 * a.riser_ea_kn);
  const motion = a.heave_m + a.tide_m + a.draft_change_m;
  const down = drop(a.offset_mean_m + a.offset_dyn_m) + motion;
  const up = motion + (a.neutral === 'tensioned' ? 0 : extension);
  expect(r.set_down_steady_m).toBeCloseTo(drop(a.offset_mean_m), 10);
  expect(r.bottom_tension_kn).toBeCloseTo(bottom, 10);
  expect(r.stretch_m).toBeCloseTo(extension, 10);
  expect(r.down_travel_m).toBeCloseTo(down, 10);
  expect(r.up_travel_m).toBeCloseTo(up, 10);
  expect(r.down_set_down_m + r.down_heave_m + r.down_tide_m + r.down_draft_m).toBeCloseTo(down, 10);
  expect(r.up_heave_m + r.up_tide_m + r.up_draft_m + r.up_stretch_m).toBeCloseTo(up, 10);
  expect(r.down_margin_m).toBeCloseTo(a.down_stroke_m - down, 10);
  expect(r.up_margin_m).toBeCloseTo(a.up_stroke_m - up, 10);
  expect(r.pass_fail).toBe(c.outcome.result.pass_fail);
  expect(method.description).toMatch(/L − √\(L² − X²\)/);
  expect(validity_range.join(' ')).toMatch(/approves no design/);
});

test('riser_travel still accepts the earlier stiffness and draft names', () => {
  const { riser_ea_kn, draft_change_m, ...rest } = tool.example;
  const old = call(tool.name, { ...rest, ea_kn: riser_ea_kn, draft_m: draft_change_m });
  expect(old.isError).toBe(false);
  expect(old.structuredContent.inputs).toEqual(tool.example);
  expect(old.structuredContent.result).toEqual(run({}).result);
});

test('riser_travel keeps a sub-millimetre overrun visible in words', () => {
  const { result } = run({ up_stroke_m: 2.9998 });
  expect(result.pass_fail).toBe('FAIL');
  expect(result.summary).toBe('FAIL: travel past the up stop by 0.0002 m');
});

test('riser_travel reports the saved decision for suspect units and zero stroke', () => {
  const { renderReport } = require('../../scripts/mcp-report');
  const lead = e => renderReport(JSON.stringify(e)).match(/<span class="lead">(.+?)<\/span>/)[1];
  const doubt = run({ tension_kn: 40000 });
  expect(doubt.result.pass_fail).toBe('CHECK_UNITS');
  expect(doubt.result.summary).not.toMatch(/PASS/);
  expect(lead(doubt)).toMatch(/withheld/i);
  expect(lead(run({ up_stroke_m: 0 }))).toMatch(/up-travel demand exceeds.*no ratio/);
  expect(lead(run({ up_stroke_m: 3 - 1e-10 }))).toContain('is within');
});
