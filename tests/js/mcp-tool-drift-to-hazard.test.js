'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { checkCase } = require('../../scripts/mcp-live-check');
const { server: released } = require('./mcp-tools/_helpers');
const fixture = require('./fixtures/mcp-golden/drafts/drift_to_hazard.json');
const { tool: name, cases } = fixture;

function loadDraft() {
  const previous = process.env.MCP_DRAFT_TOOLS;
  let helpers;
  try {
    process.env.MCP_DRAFT_TOOLS = '1';
    jest.isolateModules(() => { helpers = require('./mcp-tools/_helpers'); });
  } finally {
    if (previous === undefined) delete process.env.MCP_DRAFT_TOOLS;
    else process.env.MCP_DRAFT_TOOLS = previous;
  }
  return helpers;
}

const { server, toolNamed, golden } = loadDraft();
const { example } = toolNamed(name);
const { post, call } = server();

test('only the draft server offers the read-only tool, including its smoke cases', () => {
  const list = { jsonrpc: '2.0', id: 1, method: 'tools/list' };
  expect(released().post(list).json.result.tools.some(t => t.name === name)).toBe(false);
  const hidden = released().post({ ...list, method: 'tools/call', params: { name, arguments: example } });
  expect(hidden.json.error.message).toMatch(/Unknown tool/);
  const tool = post(list).json.result.tools.find(t => t.name === name);
  expect(tool.annotations.readOnlyHint).toBe(true);
  expect(tool.inputSchema.required).toEqual(Object.keys(example));
  for (const p of Object.values(tool.inputSchema.properties)) expect(p.title).toMatch(/\[(m|m\/s|dimensionless)\]/);
  expect(golden.cases.filter(c => c.tool === name)).toHaveLength(cases.length);
});

test.each(cases)('$label matches the hand calculation through tools/call', c => {
  const reply = call(name, c.arguments);
  expect(checkCase(reply, c)).toEqual([]);
  const out = reply.structuredContent;
  expect(out.notice).toBe('Screening result. Verify with a qualified engineer before use.');
  expect(out.review.status).toBe('provisional');
  expect(out.code.ported_from.functions).toEqual(['digitalmodel.tug.jackup_wet_tow.drift_to_hazard']);
  expect(out.method.citations[0].section).toContain(name);
  expect(out.inputs).toEqual(c.arguments);
  expect(out.assumptions.join(' ')).toContain('Free drift');
  expect(out.validity_range.join(' ')).toContain('Straight track');
});

test('the draft worked example and warning match the first hand case', () => {
  const doc = fs.readFileSync(path.join(__dirname, '../../docs/mcp/drafts/drift_to_hazard.md'), 'utf8');
  const blocks = [...doc.matchAll(/^```json\n([\s\S]*?)^```$/gm)].map(m => JSON.parse(m[1]));
  expect(example).toEqual(cases[0].arguments);
  expect(blocks).toEqual([example, cases[0].outcome.result]);
  for (const warning of cases[0].outcome.warnings) expect(doc).toContain(warning);
});

test('zero wind factor leaves a southward current unaltered', () => {
  const out = call(name, {
    ...example, wind_drift_factor: 0, current_east_m_s: 0, current_north_m_s: -0.5, wave_east_m_s: 0,
  }).structuredContent;
  // At 30 m/min, the same 1800 m along the new track takes one hour.
  expect(out.result).toEqual({ east_m_s: 0, north_m_s: -0.5, speed_m_s: 0.5, bearing_deg: 180, hazard_min: 60 });
});

test('a nonfinite component cannot be mistaken for a stationary tow', () => {
  const message = { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: example } };
  const reply = server().handle({
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify(message).replace('"wind_east_m_s":15', '"wind_east_m_s":1e999'),
  });
  const result = JSON.parse(reply.body).result;
  expect(result.isError).toBe(true);
  expect(result.content[0].text).toMatch(/wind_east_m_s: must be a finite number/);
});

test.each([
  [{ hazard_distance_m: 0 }, /hazard_distance_m: must be greater than 0 m/],
  [{ hazard_distance_m: -1 }, /hazard_distance_m/],
  [{ wind_drift_factor: 2 }, /wind_drift_factor: must be at most 1/],
  [{ wind_drift_factor: -0.1 }, /wind_drift_factor: must be at least 0/],
  [{ wave_east_m_s: undefined }, /wave_east_m_s: field required/],
  [{ wind_north_m_s: '0' }, /wind_north_m_s: must be a number/],
  [{ current_east_kn: 1 }, /unknown field/],
  [{ current_east_m_s: Number.MAX_VALUE }, /outside the numeric range/],
  [{ hazard_distance_m: Number.MIN_VALUE }, /outside the numeric range/],
])('refuses %j with a correction', (changes, problem) => {
  const reply = call(name, { ...example, ...changes });
  expect(reply.isError).toBe(true);
  expect(reply.content[0].text).toMatch(problem);
  expect(reply.structuredContent).toBeUndefined();
});
