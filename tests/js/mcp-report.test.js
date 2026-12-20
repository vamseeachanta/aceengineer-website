'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { JSDOM } = require('jsdom');
const { spawnSync } = require('node:child_process');
const { createHandler, TOOLS } = require('../../mcp-server/server');
const { provisionalReview, recordDigest, resultDigest } = require('../../mcp-server/digest');
const { renderReport } = require('../../scripts/mcp-report');
const labels = require('../../scripts/mcp/report-labels');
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
    const lead = html.match(/<h1>.*?<\/h1>\s*<p class="lead">(.+?)<\/p>/)[1];
    expect(lead).not.toMatch(/NaN|Infinity|—|undefined/);
    if (TOOLS.find(t => t.name === e.tool).verdicts?.some(v => e.result[v.field] != null)) {
      expect(lead).toMatch(/ratio/);
    }
    if (!['pipe_pressure_containment_dnv', 'sn_fatigue_life', 'sling_tension'].includes(e.tool)) {
      expect(html).toContain('Calculation steps are not written out for this tool.');
    }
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
  const { document } = new JSDOM(html).window;
  const visible = document.querySelector('main').textContent;
  for (const text of [decision, 'Reviewer A', e.review.date, e.review.reason, e.review.record_digest, '63.05']) {
    expect(visible).toContain(text);
  }
  expect(visible).not.toContain(String(from));
  if (decision === 'changed') expect(visible).toContain('63.05 → 40.00');
  const embedded = JSON.parse(document.querySelector('#result-data').textContent);
  expect(recordDigest(embedded)).toBe(e.review.record_digest);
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
  expect(new JSDOM(html).window.document.querySelector('.edition').textContent).toBe(e.method.edition_basis);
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
  const data = document.querySelector('pre[hidden]#result-data');
  const envelope = JSON.parse(data.textContent);
  expect(resultDigest(envelope)).toBe(envelope.review.digest);
  expect(render(envelope)).toBe(draft);
  expect(document.querySelector('main pre, details')).toBeNull();
  expect(document.querySelectorAll('article')).toHaveLength(2);
  expect(document.querySelector('h1 + .lead + .edition')).not.toBeNull();
  expect([...document.querySelectorAll('.signoff b')].map(el => el.textContent))
    .toEqual(['Reviewer name', 'Date', 'Decision', 'Comment']);
  const { inputs, result } = envelope;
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

test('every schema and recorded calculation has named quantities, including optional fields', () => {
  function named(key) {
    if (!Object.hasOwn(labels, key) || !labels[key][0].trim()) throw new Error(`Missing label for ${key}`);
  }
  function schema(s) {
    for (const [key, child] of Object.entries(s.properties || {})) {
      named(key);
      schema(child);
    }
    if (s.items) schema(s.items);
  }
  function fields(obj) {
    for (const [key, value] of Object.entries(obj)) {
      named(key);
      if (!value || typeof value !== 'object') continue;
      if (Array.isArray(value)) {
        for (const item of value) if (item && typeof item === 'object') fields(item);
      } else fields(value);
    }
  }
  for (const tool of TOOLS) schema(tool.inputSchema);
  for (const { outcome } of cases) if (outcome) fields(outcome.result);
});

function report(name, overrides = {}) {
  const tool = TOOLS.find(t => t.name === name);
  const e = reply(name, { ...tool.example, ...overrides }).result.structuredContent;
  const { document } = new JSDOM(render(e)).window;
  return document.querySelector('main');
}

test('the containment check gives the limit, edition, dimensions and substituted values', () => {
  const main = report('pipe_pressure_containment_dnv');
  expect(main.querySelector('h1 + .lead').textContent).toBe(
    'The 25 MPa design pressure is within the maximum allowable operating pressure of 30.4 MPa (ratio 0.8224).');
  expect(main.querySelector('.edition').textContent).toContain('DNV-OS-F101 2013-10');
  expect(main.querySelector('.edition strong').textContent).toMatch(/DNV-ST-F101 2021-08.*was not checked/);
  const rows = [...main.querySelectorAll('tr')].map(row => [...row.cells].map(cell => cell.textContent));
  expect(rows).toContainEqual(['Quantity', 'Symbol', 'Value', 'Unit', 'In mm']);
  expect(rows).toContainEqual(['Outside diameter', 'D', '0.3239', 'm', '323.9']);
  expect(rows).toContainEqual(['Nominal wall thickness', 't', '0.01905', 'm', '19.05']);
  expect(rows).toContainEqual(['Corrosion allowance', 'tcorr', '0.003000', 'm', '3.000']);
  expect(rows).toContainEqual(['Minimum wall after corrosion', 't1', '0.01367', 'm', '13.67']);
  expect(rows).toContainEqual(['Characteristic burst strength', 'fcb', '430.1', 'MPa', '']);
  expect(main.textContent).not.toMatch(/30\.39898|43\.76146|pressure_containment|F cb MPa|T1 m/);
  expect(main.querySelector('ol').textContent).toContain('43.76 / (1.10 × 1.15 × 1.138)');
  const low = report('pipe_pressure_containment_dnv', { safety_class: 'low', design_pressure_mpa: 50 });
  expect(low.querySelector('.lead').textContent).toMatch(/exceeds.*ratio/);
  expect(low.querySelector('ol').textContent).toContain('1.03 × 1.046');
  const close = report('pipe_pressure_containment_dnv', { design_pressure_mpa: 30.399 });
  expect(close.querySelector('.lead').textContent).toContain('exceeds');
  expect(close.querySelector('ol').textContent).toContain('above the limit before rounding');
  const noDemand = report('pipe_pressure_containment_dnv', { design_pressure_mpa: undefined });
  expect(noDemand.querySelector('.lead').textContent).toBe('The maximum allowable operating pressure is 30.4 MPa.');
  expect(noDemand.querySelector('ol').textContent).not.toContain('Pressure ratio');
});

test('fatigue shows the occupied slopes, period sum, design damage and time to the limit', () => {
  const main = report('sn_fatigue_life');
  expect(main.querySelector('.lead').textContent).toMatch(/0.2545.*25 years.*within.*limit of 1.*ratio 0.2545.*98.24 years/);
  expect(main.querySelector('ol').textContent).toContain('0.01018 × 25 / 1 = 0.2545');
  expect(main.querySelector('ol').textContent).toContain('1 × 1 / 0.01018 = 98.24 years');
  const both = report('sn_fatigue_life', { thickness_mm: 50, stress_histogram: [
    { stress_range_mpa: 20, cycles: 10000 }, { stress_range_mpa: 90, cycles: 100000 },
  ] });
  expect(both.querySelector('.lead').textContent).toMatch(/exceeds/);
  expect(both.querySelector('ol').textContent).toMatch(/50 \/ 25.*1.189[\s\S]*−5[\s\S]*−3[\s\S]*Period damage/);
  const free = report('sn_fatigue_life', { environment: 'free_corrosion' });
  expect(free.querySelector('ol').textContent).not.toMatch(/Slope change|NaN/);
});

test('sling resolves the forces and a lookup states its method without claiming a check', () => {
  const main = report('sling_tension');
  expect(main.querySelector('.lead').textContent).toContain('57.74 kN');
  const steps = main.querySelector('ol').textContent;
  expect(steps).toContain('50 / cos(30°) = 57.74 kN');
  expect(steps).toContain('−57.74 × sin(30°) = -28.87 kN');
  expect(steps).toContain('57.74 × sin(30°) = 28.87 kN');
  const lease = report('bsee_lease_history', { area: undefined, block: undefined, lease: 'G02756' });
  expect(lease.querySelector('.lead').textContent).toMatch(/never issued lease G02756/);
  expect(lease.textContent).toContain('Calculation steps are not written out');
});
