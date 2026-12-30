'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { checkCase } = require('../../scripts/mcp-live-check');
const { server: released } = require('./mcp-tools/_helpers');
const loadDraft = require('./mcp-tools/_draft');
const { fields } = require('../mcp-acceptance/discovery');
const { server, toolNamed, golden, ROOT } = loadDraft();
const { tool: name, cases } = require('./fixtures/mcp-golden/drafts/circulation_time_and_ecd.json');
const { digitalmodel } = require('../parity/mcp-parity/drafts/circulation_time_and_ecd.json');
const { field } = cases[0].arguments;
const { si } = cases[1].arguments;
const { post, call, handle } = server();

test('only an opted-in server lists and accepts the read-only draft', () => {
  const list = { jsonrpc: '2.0', id: 1, method: 'tools/list' };
  expect(released().post(list).json.result.tools.some(t => t.name === name)).toBe(false);
  const hidden = released().post({ ...list, method: 'tools/call', params: { name, arguments: { field } } });
  expect(hidden.json.error.message).toMatch(/Unknown tool/);
  const tool = post(list).json.result.tools.find(t => t.name === name);
  expect(tool.annotations.readOnlyHint).toBe(true);
  expect(tool.inputSchema).toMatchObject({ minProperties: 1, maxProperties: 1, additionalProperties: false });
  const groups = tool.inputSchema.properties;
  for (const [system, units] of [
    ['field', ['bbl', 'bbl', 'bbl', 'bbl/stroke', 'strokes/min', 'ppg', 'ft', 'psi']],
    ['si', ['m³', 'm³', 'm³', 'm³/stroke', 'strokes/min', 'kg/m³', 'm', 'kPa']],
  ]) {
    expect(groups[system].required.sort()).toEqual(Object.keys(field).sort());
    // Discovery may move a shared title behind a $ref; resolve it as clients do.
    const rows = fields(tool.inputSchema, { includeLabels: true });
    Object.keys(field).forEach((key, i) => expect(rows[`$.${system}.${key}`].label).toContain(`[${units[i]}]`));
  }
  expect(golden.cases.filter(c => c.tool === name)).toHaveLength(cases.length);
});

test.each(cases)('$label matches the hand calculation through tools/call', c => {
  const reply = call(name, c.arguments);
  expect(checkCase(reply, c)).toEqual([]);
  const out = reply.structuredContent;
  expect(out.notice).toBe('Screening result. Verify with a qualified engineer before use.');
  expect(out.review.status).toBe('provisional');
  expect(out.inputs).toEqual(c.arguments);
  expect(out.code.ported_from.functions).toEqual([
    'digitalmodel.well.drilling.rig_calcs.circulation_times',
    'digitalmodel.well.drilling.rig_calcs.ecd',
  ]);
  expect(out.method.citations.map(citation => 'digitalmodel.' + citation.section)).toEqual(out.code.ported_from.functions);
  for (const citation of out.method.citations) expect(citation.revision).toBe(digitalmodel.commit);
  expect(out.method.description).toContain(c.arguments.si ? '9.80665' : '0.052');
  expect(out.assumptions.join(' ')).toContain(c.arguments.si ? 'm³/stroke' : 'bbl/stroke');
  expect(out.validity_range.join(' ')).toMatch(/true vertical depth/i);
});

test('both documented examples match the hand cases', () => {
  const doc = fs.readFileSync(path.join(ROOT, 'docs/mcp/drafts', name + '.md'), 'utf8');
  const blocks = [...doc.matchAll(/^```json\n([\s\S]*?)^```$/gm)].map(m => JSON.parse(m[1]));
  expect(toolNamed(name).example).toEqual({ field });
  expect(blocks).toEqual(cases.slice(0, 2).flatMap(c => [c.arguments, c.outcome.result]));
  for (const c of cases) for (const warning of c.outcome.warnings) expect(doc).toContain(warning);
});

test('the unconfirmed handbook citation is marked assumed in the tool and both docs', () => {
  const refs = call(name, cases[0].arguments).structuredContent.method.references;
  const fluidFacts = refs.filter(r => r.includes('Fluid Facts'));
  expect(fluidFacts).toHaveLength(1);
  expect(fluidFacts[0]).toMatch(/assumed/);
  for (const doc of [name + '.md', 'tow-and-drilling.md']) {
    const text = fs.readFileSync(path.join(ROOT, 'docs/mcp/drafts', doc), 'utf8').replace(/\s+/g, ' ');
    expect(text).toMatch(/Fluid Facts Engineering Handbook\*[^.]*chapter 5[^.]*\(assumed:/);
  }
});

test('a nonfinite pressure loss is refused at the JSON boundary', () => {
  const message = { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: { field } } };
  const reply = handle({
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify(message).replace('"annular_pressure_loss":260', '"annular_pressure_loss":1e999'),
  });
  const result = JSON.parse(reply.body).result;
  expect(result.isError).toBe(true);
  expect(result.content[0].text).toMatch(/field\.annular_pressure_loss: must be a finite number/);
});

test.each([
  [{}, /exactly one/],
  [{ field, si }, /exactly one/],
  [{ metric: si }, /unknown field/],
  [{ field: { ...field, tvd_m: 100 } }, /unknown field/],
  [{ si: { ...si, return_line_volume: undefined } }, /return_line_volume: field required/],
  [{ field: { ...field, annular_pressure_loss: undefined } }, /annular_pressure_loss: field required/],
  [{ field: { ...field, pipe_volume: 0 } }, /pipe_volume: must be greater than 0 bbl/],
  [{ si: { ...si, annular_volume: -1 } }, /annular_volume: must be greater than 0 m³/],
  [{ field: { ...field, return_line_volume: -1 } }, /return_line_volume: must be at least 0 bbl/],
  [{ si: { ...si, volume_per_stroke: 0 } }, /volume_per_stroke: must be greater than 0 m³\/stroke/],
  [{ field: { ...field, spm: 0 } }, /spm: must be greater than 0 strokes\/min/],
  [{ field: { ...field, spm: '50' } }, /spm: must be a number/],
  [{ si: { ...si, mud_weight: 0 } }, /mud_weight: must be greater than 0 kg\/m³/],
  [{ field: { ...field, tvd: 0 } }, /tvd: must be greater than 0 ft/],
  [{ si: { ...si, annular_pressure_loss: -1 } }, /annular_pressure_loss: must be at least 0 kPa/],
  [{ field: { ...field, return_line_volume: Number.MAX_VALUE } }, /outside the numeric range/],
  [{ si: { ...si, tvd: Number.MIN_VALUE } }, /outside the numeric range/],
  [{ si: { ...si, pipe_volume: Number.MIN_VALUE, volume_per_stroke: 2 } }, /outside the numeric range/],
])('refuses %j and names the correction', (args, problem) => {
  const reply = call(name, args);
  expect(reply.isError).toBe(true);
  expect(reply.content[0].text).toMatch(problem);
  expect(reply.structuredContent).toBeUndefined();
});
