'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { JSDOM } = require('jsdom');
const { spawnSync } = require('node:child_process');
const { createHandler, TOOLS } = require('../../mcp-server/server');
const { neededFields } = require('../../mcp-server/code-values');
const { provisionalReview, recordDigest, resultDigest } = require('../../mcp-server/digest');
const { renderReport } = require('../../scripts/mcp-report');
const { asLocalResult, localCode } = require('../../scripts/mcp/report-code');
const labels = require('../../scripts/mcp/report-labels');
const { cases } = require('./fixtures/mcp-golden');

// Replies carry this commit, and render() states it as the commit of this computer,
// so the sensitivity plot is drawn. The tests near the end change one side.
const COMMIT = '0123456789abcdef0123456789abcdef01234567';
const SAME_CODE = { commit: COMMIT, sourceDigest: null };

function reply(name, args, env = { VERCEL_GIT_COMMIT_SHA: COMMIT }) {
  const body = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } });
  return JSON.parse(createHandler({ env })({ method: 'POST', headers: { 'content-type': 'application/json' }, body }).body);
}

const pipe = TOOLS.find(t => t.name === 'pipe_burst');
const saved = () => reply(pipe.name, pipe.example).result.structuredContent;
const render = (value, local = SAME_CODE) => renderReport(JSON.stringify(value), { local });

function withCodeValues(name, changes, overrides = {}) {
  const { example, codeValues } = TOOLS.find(t => t.name === name);
  const inputs = { ...example, ...overrides };
  const values = { ...codeValues.ours(inputs), ...changes };
  const code_values = {
    standard: 'Example Code', edition: '2030', clause: '1.2',
    values: neededFields(codeValues, inputs).map(({ field, unit }) => ({ field, unit, value: values[field] })),
  };
  return reply(name, { ...inputs, code_values }).result.structuredContent;
}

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
    const lead = html.match(/<span class="lead">(.+?)<\/span>/)[1];
    expect(lead).not.toMatch(/NaN|Infinity|—|undefined/);
    const checks = TOOLS.find(t => t.name === e.tool).verdicts || [];
    if (checks.some(v => e.result[v.field] != null)) {
      expect(lead).toMatch(/ratio/);
    }
    if (checks.some(v => e.result[v.field] !== v.pass)) {
      // The tool's own warning may say that no PASS is given; that is not a pass.
      expect(html.match(/<main>([\s\S]+?)<\/main>/)[1].replaceAll('No PASS is given', '')).not.toMatch(/\bPASS\b/i);
      expect(lead).not.toMatch(/is within|meets the/);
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
    expect(fs.readFileSync(output, 'utf8')).toBe(renderReport(JSON.stringify(saved())));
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
  expect(renderReport(JSON.stringify(asLocalResult(envelope)))).toBe(draft);
  expect(document.querySelectorAll('figure svg').length).toBe(tool === 'bsee_lease_history' ? 0 : 2);
  expect(document.querySelector('main pre, details')).toBeNull();
  expect(document.querySelectorAll('article')).toHaveLength(2);
  expect(document.querySelector('header.title + .summary + .edition')).not.toBeNull();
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

test('every schema and recorded calculation has names and units, including optional fields', () => {
  function named(key) {
    if (!Object.hasOwn(labels, key) || !labels[key][0]?.trim() || !labels[key][2]?.trim()) {
      throw new Error(`Missing name or unit for ${key}`);
    }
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
        // A nested array of numbers (a matrix or a list of coordinates) is a value, not a record of named fields.
        for (const item of value) if (item && typeof item === 'object' && !Array.isArray(item)) fields(item);
      } else fields(value);
    }
  }
  for (const tool of TOOLS) {
    schema(tool.inputSchema);
    if (tool.codeValues) {
      for (const { field } of tool.codeValues.fields) named(field);
      const change = { gamma_m: 1.2, thickness_exponent_k: 0.3, anode_capacity_ah_per_kg: 2500 };
      fields(withCodeValues(tool.name, change).result);
    }
  }
  for (const { outcome } of cases) if (outcome) fields(outcome.result);
});

function report(name, overrides = {}) {
  const tool = TOOLS.find(t => t.name === name);
  const e = reply(name, { ...tool.example, ...overrides }).result.structuredContent;
  const { document } = new JSDOM(render(e)).window;
  return document.querySelector('main');
}

test('the list of needed values gives each quantity and unit without a verdict', () => {
  const main = report('code_values_needed');
  expect(main.querySelector('.lead').textContent).toMatch(/7 values.*no calculation/i);
  expect(main.textContent).toContain('DNV-RP-C203');
  expect(main.textContent).toContain('2011-10');
  expect(main.textContent).toMatch(/Reference thickness.*25.*mm/);
  expect(main.textContent).toContain('11.855');
  expect(main.textContent).not.toMatch(/\bPASS\b|\[object Object\]/);
});

test.each([
  ['sn_fatigue_life', { thickness_exponent_k: 0.3 }, 'Thickness exponent'],
  ['cathodic_protection_anode_design', { anode_capacity_ah_per_kg: 2500 }, 'Anode capacity'],
  ['pipe_pressure_containment_dnv', { gamma_m: 1.2 }, 'Material resistance factor'],
])('%s lists every supplied code value and keeps the original reply', (name, changes, quantity) => {
  const e = withCodeValues(name, changes);
  const { document } = new JSDOM(render(e)).window;
  const section = [...document.querySelectorAll('section')].find(s => s.querySelector('h2').textContent === 'Code values supplied by the user');
  expect(section.textContent).toContain('The user supplied these values. AceEngineer did not check them against the standard.');
  expect(section.textContent).toContain('Example Code');
  expect(section.textContent).toContain('1.2');
  expect(section.textContent).toContain(quantity);
  const rows = [...section.querySelectorAll('tr')].map(row => [...row.cells].map(cell => cell.textContent));
  expect(rows).toEqual([['Name', 'Value', 'Unit', 'Stated edition'],
    ...e.inputs.code_values.values.map(v => [labels[v.field][0], String(v.value), v.unit, '2030'])]);
  expect(JSON.parse(document.querySelector('#result-data').textContent)).toEqual(e);
  expect(document.querySelector('a, link, script, img')).toBeNull();
});

test('a supplied failure cannot inherit the reference pass or its calculation factors', () => {
  const e = withCodeValues('pipe_pressure_containment_dnv', { gamma_m: 1.2, alpha_u: 0.95 }, { design_pressure_mpa: 30 });
  expect(e.result.with_our_values.design_pressure_within_maop).toBe(true);
  expect(e.result.with_supplied_values.verdicts[0].value).toBe(false);
  const main = new JSDOM(render(e)).window.document.querySelector('main');
  expect(main.querySelector('.lead').textContent).toMatch(/exceeds.*ratio 1\./);
  expect(main.querySelector('ol').textContent).toContain('1.1 × 1.2 × 1.138');
  expect(main.querySelector('ol').textContent).toContain('0.95 ×');
  expect(main.textContent).not.toMatch(/\bPASS\b|≤ 1/);
});

test('a failed section cannot display a passing subcheck as a pass', () => {
  const c = cases.find(c => c.outcome?.result.pass_fail === 'FAIL' && c.outcome.result.volume_pass_fail === 'PASS');
  const main = report(c.tool, c.arguments);
  expect(main.querySelector('.lead').textContent).toContain('falls short');
  expect(main.textContent).toContain('FAIL');
  expect(main.textContent).not.toMatch(/\bPASS\b/);
});

test('a long enough window does not hide a missed workability target', () => {
  const main = report('weather_window', { required_workability_pct: 60 });
  expect(main.querySelector('.lead').textContent).toContain('50 % workability falls short of the required minimum of 60 %');
});

test('a refused reply cannot produce a report, even with a successful result attached', () => {
  const refused = reply(pipe.name, {});
  expect(refused.result.isError).toBe(true);
  expect(() => render(refused)).toThrow(/refused/i);
  expect(() => render({ ...reply(pipe.name, pipe.example).result, isError: true })).toThrow(/refused/i);
});

test('an unevaluated bending check does not display a pass', () => {
  const main = report('jtube_pull_in', { allowable_bending_stress_mpa: undefined, allowable_basis: undefined });
  expect(main.textContent).toMatch(/not evaluated/i);
  expect(main.textContent).not.toMatch(/\bPASS\b|is within/);
});

test('withheld verdicts make no comparison in the headline or the calculation', () => {
  const fatigue = withCodeValues('sn_fatigue_life', {}, { stress_histogram: [{ stress_range_mpa: 15, cycles: 1e6 }] });
  expect(fatigue.result.with_supplied_values.verdicts[0].value).toBe('CHECK_UNITS');
  const pipe = report('pipe_pressure_containment_dnv', { design_pressure_mpa: 0.01 });
  for (const main of [pipe, new JSDOM(render(fatigue)).window.document.querySelector('main')]) {
    expect(main.querySelector('.lead').textContent).toMatch(/withheld/i);
    expect(main.querySelector('.lead').textContent).not.toMatch(/within|exceeds/);
    expect(main.textContent).not.toMatch(/\bPASS\b/i);
    expect(main.querySelector('ol').textContent).not.toMatch(/≤ 1|> 1/);
  }
});

test('a failing ratio that rounds to one shows the extra digit throughout the report', () => {
  const main = report('pipe_pressure_containment_dnv', { design_pressure_mpa: 30.405 });
  expect(main.querySelector('.lead').textContent).toContain('ratio 1.0002');
  expect(main.querySelector('ol').textContent).toContain('1.0002 > 1');
  expect(main.querySelector('.pair').textContent).toContain('1.0002');
  const short = report('weather_window', { required_workability_pct: 50.002 });
  expect(short.querySelector('.lead').textContent).toContain('falls short of the required minimum of 50.002 % (ratio 0.99996)');
});

test('the containment check gives the limit, edition, dimensions and substituted values', () => {
  const main = report('pipe_pressure_containment_dnv');
  expect(main.querySelector('.lead').textContent).toBe(
    'The 25 MPa design pressure is within the MAOP of 30.4 MPa (ratio 0.8224).');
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
  expect(both.querySelector('ol').textContent).toMatch(/50 \/ 25.*1.189[\s\S]*log a₂ = 15.091[\s\S]*−3[\s\S]*Period damage/);
  expect(both.querySelector('ol').innerHTML).toContain('N = 10<sup>15.091</sup> / 23.78<sup>5</sup> = 1.62 × 10⁸ cycles');
  const free = report('sn_fatigue_life', { environment: 'free_corrosion' });
  expect(free.querySelector('ol').textContent).not.toMatch(/Slope change|NaN/);
});

test('below the knee the worked equation uses the saved second intercept and gives the saved cycles', () => {
  const tool = TOOLS.find(t => t.name === 'sn_fatigue_life');
  const inputs = { ...tool.example, stress_histogram: [{ stress_range_mpa: 20, cycles: 10000 }, { stress_range_mpa: 90, cycles: 100000 }] };
  const ours = tool.codeValues.ours(inputs);
  for (const offset of [0, 0.019]) {
    const e = offset ? withCodeValues(tool.name, { log10_a2: ours.log10_a2 + offset }, inputs)
      : reply(tool.name, inputs).result.structuredContent;
    const html = render(e);
    const [, a2, s, m, mantissa, power] = html.match(/N = 10<sup>([\d.]+)<\/sup> \/ ([\d.]+)<sup>(\d+)<\/sup> = ([\d.]+) × 10([⁰¹²³⁴⁵⁶⁷⁸⁹]+) cycles/);
    const printed = Number(mantissa) * 10 ** Number([...power].map(c => '⁰¹²³⁴⁵⁶⁷⁸⁹'.indexOf(c)).join(''));
    expect(Number(a2)).toBeCloseTo(ours.log10_a2 + offset, 9);
    // The equation as printed gives the printed number, which is the saved value.
    expect(10 ** Number(a2) / Number(s) ** Number(m) / printed).toBeCloseTo(1, 3);
    expect(printed / (e.result.with_supplied_values || e.result).bins[0].allowable_cycles).toBeCloseTo(1, 3);
  }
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

const plots = require('../../scripts/mcp/report-plots');
const { sweepData, entryFor } = require('../../scripts/mcp/report-figures');

test('every tool has one plot entry with a stated reason for each plot it leaves out', () => {
  expect(Object.keys(plots).sort()).toEqual(TOOLS.map(t => t.name).sort());
  for (const tool of TOOLS) {
    const entry = plots[tool.name];
    expect(typeof entry.checked).toBe('function');
    expect(entry.still).toMatch(/^[a-z].{10,}[^.]$/);
    const limit = Array.isArray(entry.limit) ? { rows: entry.limit } : entry.limit;
    if (limit.none) expect(limit.none).toMatch(/^[A-Z].{10,}\.$/);
    else for (const row of limit.rows) expect([row.name, row.limitName, typeof row.value, typeof row.limit]).toEqual([expect.any(String), expect.any(String), 'function', 'function']);
    if (entry.sweep.none) expect(entry.sweep.none).toMatch(/^[A-Z].{10,}\.$/);
    else {
      expect(Object.hasOwn(tool.inputSchema.properties, entry.sweep.input) || entry.sweep.vary).toBeTruthy();
      expect(entry.sweep.range || entry.sweep.span).toHaveLength(2);
    }
    // A tool with a verdict always has a limit plot to show it.
    if (tool.verdicts) expect(limit.none).toBeUndefined();
  }
  expect(() => entryFor('no_such_tool')).toThrow(/Missing report plot entry/);
});

test('the summary stands alone in five lines or fewer and every plot has named axes with units', () => {
  for (const c of cases.filter(c => c.outcome)) {
    const e = reply(c.tool, c.arguments).result.structuredContent;
    const html = render(e);
    expect(render(e)).toBe(html); // the same result gives the same file
    const { document } = new JSDOM(html).window;
    const summary = document.querySelector('article > .summary');
    expect(document.querySelector('header.title').nextElementSibling).toBe(summary);
    const terms = [...summary.querySelectorAll('dt')].map(dt => dt.textContent);
    expect(terms.length).toBeLessThanOrEqual(5);
    expect(terms[0]).toBe('Checked');
    expect(terms.at(-1)).toBe('Still to check');
    expect(terms).toContain('Margin');
    // The result sentence is the tool's own; the other lines are composed here and refer to nothing later.
    const text = [...summary.querySelectorAll('dd')].filter(dd => !dd.querySelector('.lead')).map(dd => dd.textContent).join(' ');
    expect(summary.querySelector('.lead').textContent).not.toMatch(/undefined|NaN|Infinity/);
    expect(text).not.toMatch(/\b(?:see|section|figure|table|page|appendix)\b|undefined|NaN|Infinity/i);
    for (const svg of document.querySelectorAll('figure svg')) {
      const titles = [...svg.querySelectorAll('.axis-title')].map(t => t.textContent);
      expect(titles.length).toBeGreaterThanOrEqual(1);
      for (const title of titles) expect(title).toMatch(/\(.+\)$|^Target year$/); // a calendar year has no unit
      expect(svg.textContent).not.toMatch(/NaN|undefined|Infinity/);
      expect(svg.innerHTML).not.toMatch(/NaN/);
    }
    const verdict = document.querySelector('.verdict');
    expect(['ok', 'fail', 'warn', 'info'].some(s => verdict.classList.contains(s))).toBe(true);
    expect(verdict.textContent).toMatch(/^(Within limit|Meets minimum|Limit exceeded|Below minimum|Verdict withheld|No verdict given|No limit checked)$/);
  }
});

test('the sensitivity curve is the tool itself: it passes through the checked case and marks it', () => {
  const examples = TOOLS.map(t => reply(t.name, t.example).result.structuredContent);
  examples.push(withCodeValues('pipe_pressure_containment_dnv', { gamma_m: 1.2 }));
  for (const e of examples) {
    const entry = plots[e.tool];
    if (entry.sweep.none) continue;
    const tool = TOOLS.find(t => t.name === e.tool);
    const flat = e.inputs.code_values ? { ...e, result: (({ code, verdicts = [], ...v }) => ({ ...v, ...Object.fromEntries(verdicts.map(x => [x.field, x.value])) }))(e.result.with_supplied_values) } : e;
    const data = sweepData(entry, tool, flat);
    expect(data.points).toBeDefined();
    const at = data.points.find(p => p.x === data.base);
    expect(at.y).toBeCloseTo(data.checked, 9);
    expect(data.points.filter(p => p.y !== undefined).length).toBeGreaterThan(10);
    const svg = new JSDOM(render(e)).window.document.querySelectorAll('figure svg');
    const sweep = [...svg].at(-1);
    expect(sweep.querySelector('circle.marker')).not.toBeNull();
    expect(sweep.textContent).toContain('Checked case');
  }
});

test('pass, fail and withheld differ in words and shape as well as colour', () => {
  const ok = new JSDOM(render(reply('pipe_pressure_containment_dnv', { ...TOOLS.find(t => t.name === 'pipe_pressure_containment_dnv').example }).result.structuredContent)).window.document;
  const bad = report('stability_weight');
  const held = report('pipe_pressure_containment_dnv', { design_pressure_mpa: 0.01 });
  expect(ok.querySelector('.verdict').textContent).toBe('Within limit');
  expect(ok.querySelector('.verdict circle')).not.toBeNull();
  expect(bad.querySelector('.verdict').textContent).toBe('Below minimum');
  expect(bad.querySelector('.verdict path.fail')).not.toBeNull();
  expect(bad.querySelector('figure path.hatch')).not.toBeNull();
  expect(bad.querySelector('figure').textContent).toContain('below minimum');
  expect(held.querySelector('.verdict').textContent).toBe('Verdict withheld');
  expect(held.querySelector('figure').textContent).toContain('verdict withheld');
  expect(held.querySelector('.summary').textContent).toMatch(/withheld/);
});

test('a lookup and a design calculation say why a plot is left out', () => {
  const lease = report('bsee_lease_history', { area: undefined, block: undefined, lease: 'G02756' });
  expect(lease.querySelector('figure')).toBeNull();
  expect(lease.querySelector('.plot-note').textContent).toMatch(/No limit plot\. Record lookup.*No sensitivity plot\. Record lookup/);
  const anode = report('cathodic_protection_anode_design');
  expect(anode.querySelectorAll('figure')).toHaveLength(1);
  expect(anode.querySelector('.figures .plot-note').textContent).toMatch(/^No limit plot\. /);
  expect(anode.querySelector('.summary').textContent).toContain('The initial case sets the number of anodes.');
});

test('the curve is drawn only by the code that produced the saved result, and the report says why not', () => {
  const tool = TOOLS.find(t => t.name === 'pipe_pressure_containment_dnv');
  const curve = html => [...new JSDOM(html).window.document.querySelectorAll('figure svg')].some(svg => svg.querySelector('circle.marker'));
  const note = html => new JSDOM(html).window.document.querySelector('.plot-note')?.textContent || '';
  const e = reply(tool.name, tool.example).result.structuredContent;

  const same = render(e);
  expect(curve(same)).toBe(true);
  expect(same).toContain(`tool version ${e.review.tool_version}, the version of the saved result`);

  // A reply saved with another version gives no curve, and the limit plot stays.
  const other = render(e, { commit: 'fedcba9876543210fedcba9876543210fedcba98', sourceDigest: null });
  expect(curve(other)).toBe(false);
  expect(new JSDOM(other).window.document.querySelectorAll('figure')).toHaveLength(1);
  expect(note(other)).toMatch(/^No sensitivity plot\. The saved result comes from tool version 1\.0\.0\+0123456, and this computer holds 1\.0\.0\+fedcba9, .*not drawn\. Check out commit 0123456 to draw it\.$/);

  // Neither side's commit known: the code cannot be matched.
  const anonymous = reply(tool.name, tool.example, {}).result.structuredContent;
  expect(note(render(anonymous))).toMatch(/names no commit/);
  expect(curve(render(anonymous))).toBe(false);
  expect(note(render(e, { commit: null, sourceDigest: null }))).toMatch(/no readable commit/);

  // A result saved by the local server is compared by source digest, which also catches local edits.
  const local = asLocalResult(e);
  expect(curve(render(local, { commit: null, sourceDigest: local.source_digest }))).toBe(true);
  const edited = render(local, { commit: COMMIT, sourceDigest: 'sha256:' + 'f'.repeat(64) });
  expect(curve(edited)).toBe(false);
  expect(note(edited)).toContain(`server source ${local.source_digest.slice(7, 19)}, and this computer holds ffffffffffff`);
  // With no options the report reads this checkout itself.
  expect(curve(renderReport(JSON.stringify(local)))).toBe(true);
  expect(localCode().sourceDigest).toBe(local.source_digest);
});
