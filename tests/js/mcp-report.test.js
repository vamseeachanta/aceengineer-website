'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { JSDOM } = require('jsdom');
const { spawnSync } = require('node:child_process');
const { createHandler, TOOLS } = require('../../mcp-server/server');
const { provisionalReview, recordDigest } = require('../../mcp-server/digest');
const { renderReport } = require('../../scripts/mcp-report');
const { cases } = require('./fixtures/mcp-golden');

function reply(name, args) {
  const body = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } });
  return JSON.parse(createHandler({ env: {} })({ method: 'POST', headers: { 'content-type': 'application/json' }, body }).body);
}

const pipe = TOOLS.find(t => t.name === 'pipe_burst');
const saved = () => reply(pipe.name, pipe.example).result.structuredContent;
const render = value => renderReport(JSON.stringify(value));

test('every successful recorded case produces a self-contained screening report', () => {
  const names = new Set();
  for (const c of cases.filter(c => c.outcome)) {
    const e = reply(c.tool, c.arguments).result.structuredContent;
    const html = render(e);
    expect(html).toContain(e.review.digest);
    expect(html).toContain(e.notice);
    expect(html).toContain('AceEngineer does not certify this result.');
    expect(html).toContain('Inputs supplied by the user');
    expect(html).toContain('provisional');
    expect(html).not.toMatch(/<script|<link|<img|\b(?:href|src)=|@import|url\(|\bundefined\b/i);
    names.add(e.tool);
  }
  expect(names).toEqual(new Set(TOOLS.map(t => t.name)));
});

test('the report accepts each saved form and refuses inconsistent copies', () => {
  const whole = reply(pipe.name, pipe.example);
  const call = whole.result;
  const html = render(whole);
  expect(render(call)).toBe(html);
  expect(render(call.structuredContent)).toBe(html);
  expect(render({ content: call.content })).toBe(html);
  call.content[0].text = call.content[0].text.replace('burst_pressure_mpa', 'other');
  expect(() => render(whole)).toThrow(/copies/);
});

test('an altered number fails before any output is created and a valid report never overwrites a file', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'report-'));
  try {
    const input = path.join(dir, 'reply.json');
    const output = path.join(dir, 'report.html');
    const run = () => spawnSync(process.execPath, [require.resolve('../../scripts/mcp-report'), input, output]);
    const e = saved();
    e.result.burst_pressure_mpa += 1;
    fs.writeFileSync(input, JSON.stringify(e));
    expect(run().status).toBe(1);
    expect(fs.existsSync(output)).toBe(false);
    fs.writeFileSync(input, JSON.stringify(saved()));
    expect(run().status).toBe(0);
    expect(fs.readFileSync(output, 'utf8')).toBe(render(saved()));
    expect(run().status).toBe(1);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test.each(['accepted', 'changed', 'rejected'])('prints the verified %s decision and keeps the tool value', decision => {
  const e = saved();
  const from = e.result.burst_pressure_mpa;
  Object.assign(e.review, {
    decision, status: decision, reviewer: 'Reviewer A', date: '2026-12-01', reason: 'Wall measurement',
    change: decision === 'changed' ? [{ field: 'result.burst_pressure_mpa', from, to: 40 }] : null,
  });
  e.review.record_digest = recordDigest(e);
  const html = render(e);
  for (const text of [decision, 'Reviewer A', e.review.date, e.review.reason, e.review.record_digest, String(from)]) {
    expect(html).toContain(text);
  }
  if (decision === 'changed') expect(html).toContain(`${from} → 40`);
  e.review.reviewer = 'Reviewer B';
  expect(() => render(e)).toThrow(/altered/);
});

test('rejects partial decisions, a changed version and missing review information', () => {
  const e = saved();
  e.review.reviewer = 'Someone';
  expect(() => render(e)).toThrow(/filled in/);
  e.review.tool_version = '0';
  expect(() => render(e)).toThrow(/version/);
  delete e.review;
  expect(() => render(e)).toThrow(/review block/);
});

test('marks supplied values, preserves the edition and escapes text even with a valid digest', () => {
  const e = saved();
  e.inputs.user_values = { edition: 'Example edition', clause: 'A', factor: 0.8 };
  e.warnings.push('</li><script>alert(1)</script>');
  e.review = provisionalReview(e);
  const html = render(e);
  expect(html).toContain('values supplied by the user');
  expect(html).toContain('from Example edition clause A');
  expect(html).toContain(e.method.edition_basis);
  expect(html).toContain('&lt;script&gt;');
  expect(html).not.toContain('<script>');
});

test.each([
  ['pipe', 'pipe_pressure_containment_dnv'],
  ['fatigue', 'sn_fatigue_life'],
  ['lease', 'bsee_lease_history'],
])('the %s draft uses a recorded result and stays outside the build', (name, tool) => {
  const file = `${name}-draft.html`;
  const draft = fs.readFileSync(path.resolve(__dirname, '../../docs/mcp', file), 'utf8');
  const { document } = new JSDOM(draft).window;
  const { inputs, result } = JSON.parse(document.querySelector('pre').textContent);
  const recorded = cases.filter(c => c.tool === tool && c.outcome)
    .map(c => ({ inputs: c.arguments, result: c.outcome.result }));
  expect(recorded).toContainEqual({ inputs, result });
  expect(document.querySelector('a, link, script, img')).toBeNull();
  expect(draft).toContain('Draft calculation report');
  expect(draft).toContain('@media print');
  expect(draft).toContain('break-inside: avoid');
  expect(draft).toContain('noindex,nofollow');
  expect(fs.existsSync(path.resolve(__dirname, '../../dist/mcp', file))).toBe(false);
});
