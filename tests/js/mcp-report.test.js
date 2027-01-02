'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { JSDOM } = require('jsdom');
const { spawnSync } = require('node:child_process');
const { createHandler, TOOLS } = require('../../mcp-server/server');
const { neededFields } = require('../../mcp-server/code-values');
const { provisionalReview, recordDigest, resultDigest } = require('../../mcp-server/digest');
const { WITHHELD_WARNING } = require('../../mcp-server/unit-check');
const { renderReport } = require('../../scripts/mcp-report');
const { asLocalResult, localCode } = require('../../scripts/mcp/report-code');
const labels = require('../../scripts/mcp/report-labels');
const { cases } = require('./fixtures/mcp-golden');
const { get } = require('./mcp-properties/_helpers');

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
    if (checks.some(v => get(e.result, v.field) != null)) {
      expect(lead).toMatch(/ratio/);
    }
    if (checks.some(v => get(e.result, v.field) !== v.pass)) {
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
  expect(document.querySelectorAll('.figures figure svg').length).toBe(tool === 'bsee_lease_history' ? 0 : 2);
  expect(document.querySelector('main pre, details')).toBeNull();
  expect(document.querySelectorAll('article')).toHaveLength(2);
  // The edition stands under the summary, or in the attention list when it is old or not established.
  expect(document.querySelector('header.title + .summary + :is(.edition, .attention)')).not.toBeNull();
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
        for (const item of value) if (item && typeof item === 'object') fields(item);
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

test('a disputed buried pipe verdict prints the dimensionless SG implied by submerged weight', () => {
  const main = report('buried_pipe_cover_screen', {
    pipe_submerged_weight_n_per_m: 1772.4, pipe_specific_gravity: 1.89, required_download_n_per_m: 8850,
  });
  const rows = [...main.querySelectorAll('.pair tbody tr')].map(row => [...row.cells].map(cell => cell.textContent));
  // 1 + 1772.4 / (1025 × 9.80665 × π × 0.25²), printed to four significant figures.
  expect(rows).toContainEqual(['Pipe specific gravity implied by submerged weight', 'SGimplied', '1.898', '—']);
  expect(rows).toContainEqual(['Assumed DNV-RP-F109 Sec. 3.3 flotation check', '—', 'not established', '—']);
});

test.each([
  ['wave_number', 'wave number', '3 entries'],
  ['tool_details', 'tool details', '1 entry'],
])('tool_details labels the catalogue name and inputs for %s', (tool, name, count) => {
  const main = report('tool_details', { tool });
  const rows = [...main.querySelectorAll('.pair tbody tr')].map(row => [...row.cells].map(cell => cell.textContent));
  const headings = rows.map(([heading]) => heading);
  expect(headings.filter(heading => /Line section|rates as decimals/.test(heading))).toEqual([]);
  expect(rows).toContainEqual(['Tool name in catalogue', '—', name, '—']);
  expect(rows).toContainEqual(['Tool inputs', '—', count, '—']);
});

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
  // Source notes name files and modules; the report's own text names no identifier.
  const prose = main.cloneNode(true);
  for (const note of prose.querySelectorAll('.source-note')) note.remove();
  expect(prose.textContent).not.toMatch(/30\.39898|43\.76146|pressure_containment|F cb MPa|T1 m/);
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
const { figures, sweepData, entryFor } = require('../../scripts/mcp/report-figures');

test('the cover plot uses the stricter of the caller and assumed soil minima', () => {
  const cover = TOOLS.find(t => t.name === 'buried_pipe_cover_screen');
  // With SG 2 the sand ratio is 2 / (1 + 9000 / (1025 × 9.80665)), between 1 and 1.1.
  const args = { ...cover.example, pipe_specific_gravity: 2,
    pipe_submerged_weight_n_per_m: 1025 * 9.80665 * Math.PI * cover.example.pipe_outer_diameter_m ** 2 / 4 };
  for (const [factor, status] of [[undefined, 'ok'], [1.1, 'fail']]) {
    const e = reply(cover.name, { ...args, flotation_safety_factor: factor }).result.structuredContent;
    expect(figures(e, cover).limits.rows.map(row => row.status)).toEqual(['ok', status, 'ok']);
  }
});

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
    const svg = new JSDOM(render(e)).window.document.querySelectorAll('.figures figure svg');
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
  expect(anode.querySelectorAll('.figures figure')).toHaveLength(1);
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
  expect(new JSDOM(other).window.document.querySelectorAll('.figures figure')).toHaveLength(1);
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

// ---------------------------------------------------------------- one page and an appendix (PRO-164)

const { buildReport, CERTIFICATION } = require('../../scripts/mcp-report');
const { estimate, PAGE_MM } = require('../../scripts/mcp/report-budget');
const brand = require('../../scripts/mcp/report-brand.json');
const { pipeSize, steelGrade, pipeSizes, apiGrades } = require('../../scripts/mcp/report-catalogues');

const build = (value, local = SAME_CODE) => buildReport(JSON.stringify(value), { local });
const page1 = html => new JSDOM(html).window.document.querySelector('article.page-one');

function signed(e, reason) {
  Object.assign(e.review, { decision: 'rejected', status: 'rejected', reviewer: 'Reviewer A', date: '2026-12-01', reason });
  e.review.record_digest = recordDigest(e);
  return e;
}

test('page 1 of every recorded case, tool example and long review fits one A4 page by the layout budget', () => {
  const replies = cases.filter(c => c.outcome).map(c => reply(c.tool, c.arguments).result.structuredContent)
    .concat(TOOLS.map(t => reply(t.name, t.example).result.structuredContent));
  // The longest page-1 content: a long comment, and supplied code values with a failure.
  replies.push(signed(reply(pipe.name, pipe.example).result.structuredContent, 'Wall measurement disagrees with the mill certificate. '.repeat(12)));
  replies.push(withCodeValues('pipe_pressure_containment_dnv', { gamma_m: 1.2, alpha_u: 0.95 }, { design_pressure_mpa: 30 }));
  replies.push(withCodeValues('sn_fatigue_life', { thickness_exponent_k: 0.3 }));
  const over = [];
  for (const e of replies) {
    const { total } = estimate(build(e).layout);
    if (total > PAGE_MM) over.push(`${e.tool}: ${total.toFixed(1)} mm`);
  }
  expect(over).toEqual([]);
});

test('the layout budget fails a page 1 that runs over', () => {
  const { layout } = build(reply(pipe.name, pipe.example).result.structuredContent);
  expect(estimate(layout).total).toBeLessThanOrEqual(PAGE_MM);
  const long = { ...layout, attention: [...layout.attention, ...Array(12).fill('Warning '.repeat(30))] };
  expect(estimate(long).total).toBeGreaterThan(PAGE_MM);
  const tall = { ...layout, figures: layout.figures.map(f => ({ ...f, height: f.height * 3 })) };
  expect(estimate(tall).total).toBeGreaterThan(PAGE_MM);
});

test('every tool uses the same page 1 and appendix, with the key details on page 1', () => {
  const order = ['stamp', 'title', 'summary', 'attention', 'figures', 'inputs-row', 'review', 'certification', 'pointer'];
  for (const tool of TOOLS) {
    const html = render(reply(tool.name, tool.example).result.structuredContent);
    const { document } = new JSDOM(html).window;
    const one = document.querySelector('article.page-one');
    const blocks = [...one.children].map(el => el.className.split(' ')[0] || el.tagName.toLowerCase())
      .map(name => (name === 'plot-note' ? 'figures' : name)).filter(name => name !== 'edition');
    expect([tool.name, blocks]).toEqual([tool.name, order]);
    expect([...one.querySelectorAll('.signoff b')].map(b => b.textContent)).toEqual(['Reviewer name', 'Date', 'Decision', 'Comment']);
    const appendix = document.querySelector('article.appendix');
    expect(one.nextElementSibling).toBe(appendix);
    expect([...appendix.querySelectorAll(':scope > section > h2')].map(h => h.textContent[0]).join('')).toBe('ABCDEFG');
    // The full input table and the method go to the appendix, not page 1.
    expect(appendix.textContent).toContain('Inputs supplied by the user');
    expect(one.textContent).not.toContain('Inputs supplied by the user');
    expect(one.querySelector('ol, .pair')).toBeNull();
  }
  expect(fs.readFileSync(path.resolve(__dirname, '../../scripts/mcp/report.css'), 'utf8')).toMatch(/\.appendix \{ break-before: page; \}/);
});

test('the certification sentence stands word for word below the sign-off and nowhere else', () => {
  expect(CERTIFICATION).toBe('Screening result. Verify with a qualified engineer before use. AceEngineer does not certify this result.');
  for (const tool of TOOLS) {
    const e = reply(tool.name, tool.example).result.structuredContent;
    const html = render(e);
    const one = page1(html);
    expect(one.querySelector('.review + .certification').textContent).toBe(CERTIFICATION);
    const main = new JSDOM(html).window.document.querySelector('main').textContent;
    expect(main.split(e.notice).length - 1).toBe(1);
  }
});

test('the product name and logo come from one settings file and sit in one marked place', () => {
  const e = reply(pipe.name, pipe.example).result.structuredContent;
  const one = page1(render(e));
  const slots = one.querySelectorAll('[data-brand]');
  expect(slots).toHaveLength(1);
  expect(slots[0].getAttribute('data-brand')).toBe('scripts/mcp/report-brand.json');
  expect(slots[0].querySelector('.product').textContent).toBe(brand.product_name);
  expect(brand.product_name).toBe('AceEngineer');
  expect(slots[0].querySelector('.logo-slot')).not.toBeNull(); // no logo yet: a marked placeholder
  const before = { ...brand };
  try {
    Object.assign(brand, { product_name: 'Example Product', logo_svg: '<svg viewBox="0 0 10 10"><rect width="10" height="10"/></svg>' });
    const changed = page1(render(e));
    expect(changed.querySelector('[data-brand] .product').textContent).toBe('Example Product');
    expect(changed.querySelector('[data-brand] .logo svg rect')).not.toBeNull();
    expect(changed.querySelector('.logo-slot')).toBeNull();
  } finally {
    Object.assign(brand, before);
  }
});

test('page 1 lists only missing, assumed and unusual inputs in full and the others on one line', () => {
  const tool = TOOLS.find(t => t.name === 'pipe_pressure_containment_dnv');
  const one = page1(render(reply(tool.name, { ...tool.example, design_pressure_mpa: undefined }).result.structuredContent));
  const rows = [...one.querySelectorAll('.inputs-note table.marked tr:not(.why)')].map(tr => [tr.cells[0].textContent, tr.cells[2].textContent]);
  expect(rows).toEqual(expect.arrayContaining([
    ['Strength reduction at temperature', 'Assumed'],
    ['Design pressure', 'Missing'],
    ['Nominal wall thickness', 'Not standard'],
  ]));
  // 323.9 mm is the NPS 12 outside diameter; only the 19.05 mm wall is off the table.
  expect(rows.map(r => r[0])).not.toContain('Outside diameter');
  expect(one.querySelector('.inputs-note').textContent).toMatch(/Not supplied; the tool used its stated default\./);
  const others = [...one.querySelectorAll('.inputs-note .others')].at(-1).textContent;
  expect(others).toMatch(/^Other inputs as supplied: .*Specified minimum yield strength 448\.0 MPa.*The appendix lists all inputs\.$/);
  expect(others.length).toBeLessThan(260);
});

test('attention marks name a small margin, an old edition, an input near the edge and a failure', () => {
  const marks = main => [...main.querySelectorAll('.attention li')].map(li => li.querySelector('.mark').textContent);
  const tool = TOOLS.find(t => t.name === 'pipe_pressure_containment_dnv');
  const close = page1(render(reply(tool.name, { ...tool.example, design_pressure_mpa: 29 }).result.structuredContent));
  expect(marks(close)).toEqual(expect.arrayContaining(['Inputs', 'Small margin', 'Old edition']));
  expect(close.querySelector('.attention').textContent).toMatch(/uses 95\.\d % of the MAOP; this report marks 90 % or more\./);
  const roomy = page1(render(reply(tool.name, tool.example).result.structuredContent));
  expect(marks(roomy)).not.toContain('Small margin');
  const failed = page1(render(reply(tool.name, { ...tool.example, design_pressure_mpa: 40 }).result.structuredContent));
  expect(marks(failed)[1]).toBe('Fails');
  const edge = page1(render(reply('sling_tension', { load_kn: 50, angle_from_vertical_deg: 43 }).result.structuredContent));
  expect(edge.querySelector('.inputs-note').textContent).toMatch(/Near edge[\s\S]*Near the high end of the ordinary range 0 to 45/);
  const zero = page1(render(reply('submerged_pipe_weight', { ...TOOLS.find(t => t.name === 'submerged_pipe_weight').example, contents_density_kg_m3: 0 }).result.structuredContent));
  expect(zero.querySelector('.inputs-note').textContent).not.toMatch(/Contents density[^·]*Outside range/);
});

test('a pipe is placed among the standard sizes and API 5L grades held in digitalmodel, with the source named', () => {
  expect(pipeSizes.source.module).toBe('digitalmodel src/digitalmodel/materials/line_pipe.py');
  expect(pipeSizes.source.standard).toMatch(/^ASME B36\.10M/);
  expect(pipeSizes.sizes).toContainEqual({ nps: 12, schedule: 'SCH 80', od_in: 12.75, wt_in: 0.688 });
  expect(apiGrades.source.tables).toEqual(['API 5L (46th ed.), 9.3.1 Table 6 (PSL1), SI', 'API 5L (46th ed.), 9.3.2 Table 7 (PSL2), SI']);
  expect(apiGrades.grades.find(g => g.grade === 'X65')).toMatchObject({ smys_mpa: 450, smts_psl2_mpa: 535 });

  const sch80 = pipeSize('pipe_burst', { outside_diameter_m: 0.32385, wall_thickness_m: 0.0174752 });
  expect(sch80).toMatchObject({ standard: true, nps: 12 });
  expect(sch80.words).toBe('NPS 12 SCH 80, 323.8 × 17.48 mm.');
  const odd = pipeSize('pipe_pressure_containment_dnv', { outside_diameter_m: 0.3239, wall_thickness_m: 0.01905 });
  expect(odd.standard).toBe(false);
  expect(odd.words).toMatch(/NPS 12; no tabulated schedule has a 19\.05 mm wall \(nearest SCH 80, 17\.48 mm\)/);
  expect(pipeSize('pipe_burst', { outside_diameter_m: 0.4, wall_thickness_m: 0.01 }).words).toMatch(/^No tabulated outside diameter matches 400 mm/);
  expect(pipeSize('pile_axial_capacity_clay', { outside_diameter_m: 0.32385, wall_thickness_m: 0.0174752 })).toBeNull();

  expect(steelGrade('pipe_burst', { smys_mpa: 450, smts_mpa: 535 })).toMatchObject({ unusual: false, words: 'SMYS 450 MPa is the API 5L X65 minimum. SMTS 535 MPa is its PSL2 minimum.' });
  expect(steelGrade('pipe_collapse', { smys_mpa: 448.2 }).words).toMatch(/X65 by its grade number \(65 ksi\); the SI minimum is 450 MPa/);
  expect(steelGrade('pipe_collapse', { smys_mpa: 400 })).toMatchObject({ unusual: true });
  // Review of #474: SMYS on X65 with SMTS off its SI minima is marked on the tensile strength only.
  const off = steelGrade('pipe_burst', { smys_mpa: 450, smts_mpa: 500 });
  expect(off).toMatchObject({ unusual: true, smtsOff: true });
  expect(off.words).toMatch(/SMTS 500 MPa differs from its SI minimum \(535 MPa\); the catalogue holds no other value/);
  const offPage = page1(render(reply('pipe_burst', { ...TOOLS.find(t => t.name === 'pipe_burst').example, smys_mpa: 450, smts_mpa: 500 }).result.structuredContent));
  const marked = [...offPage.querySelectorAll('.inputs-note table.marked tr:not(.why)')].map(tr => [tr.cells[0].textContent, tr.cells[2].textContent]);
  expect(marked.filter(([, m]) => m === 'Not API 5L')).toHaveLength(1);

  const one = page1(render(reply('pipe_pressure_containment_dnv', TOOLS.find(t => t.name === 'pipe_pressure_containment_dnv').example).result.structuredContent));
  const where = one.querySelector('.where');
  expect([...where.querySelectorAll('figcaption b')].map(b => b.textContent)).toEqual(['Not a standard size.', 'SMTS not an API 5L X65 minimum.']);
  expect(where.textContent).toContain('Source: ASME B36.10M, digitalmodel materials/line_pipe.py.');
  expect(where.querySelectorAll('svg circle.pick')).toHaveLength(1);
});

test('tools without a catalogue in the repositories get no catalogue plot; the S-N tool shows its detail class', () => {
  for (const name of ['sling_tension', 'mooring_catenary', 'snapback_energy', 'towline_load', 'pile_axial_capacity_clay', 'weather_window']) {
    const html = render(reply(name, TOOLS.find(t => t.name === name).example).result.structuredContent);
    expect([name, page1(html).querySelector('.where')]).toEqual([name, null]);
    expect(new JSDOM(html).window.document.querySelector('.appendix').textContent).toContain('No catalogue in the repositories covers the inputs of this tool');
  }
  const fatigue = page1(render(reply('sn_fatigue_life', TOOLS.find(t => t.name === 'sn_fatigue_life').example).result.structuredContent));
  expect(fatigue.querySelector('.where figcaption').textContent).toMatch(/^Detail class F\. Class F is number 8 of the 14 DNV-RP-C203 \(2011\) classes.*71\.01 MPa in air\./);
});

test('the appendix gives similar recorded cases with their source, the steps, assumptions and validity range', () => {
  const e = reply('pipe_pressure_containment_dnv', TOOLS.find(t => t.name === 'pipe_pressure_containment_dnv').example).result.structuredContent;
  const appendix = new JSDOM(render(e)).window.document.querySelector('article.appendix');
  const b = [...appendix.querySelectorAll('section')].find(s => s.querySelector('h2').textContent.startsWith('B.'));
  expect([...b.querySelectorAll('h3')].map(h => h.textContent)).toEqual(['Standard sizes at NPS 12', 'API 5L grades nearby', 'Recorded reference cases']);
  expect(b.querySelector('table.cases tbody').rows.length).toBeGreaterThan(1);
  expect(b.textContent).toContain('tests/js/fixtures/mcp-golden/pipe_pressure_containment_dnv.json');
  expect(b.textContent).toContain('never from the tool');
  expect(b.textContent).not.toMatch(/\bPASS\b|\bFAIL\b/);
  for (const title of ['C. Calculation steps', 'D. Assumptions', 'E. Validity range', 'F. Warnings', 'G. Review record']) {
    expect(appendix.textContent).toContain(title);
  }
});

test('a long review comment is shortened on page 1 and printed in full in the appendix', () => {
  const reason = 'Wall measurement disagrees with the mill certificate. '.repeat(6).trim();
  const html = render(signed(saved(), reason));
  const comment = page1(html).querySelector('.signoff div:last-child').textContent;
  expect(comment.length).toBeLessThan(200);
  expect(comment).toMatch(/…$/);
  expect(new JSDOM(html).window.document.querySelector('.appendix').textContent).toContain(reason);
});

describe('a reply saved before a tool declared its verdict', () => {
  // line_pressure_drop at 5eabad77^ (before #730) returned 'within' beside a flow-unit warning and withheld nothing.
  // 0.01 m3/h through 0.05 m bore is 0.0014147 m/s; read as 0.01 m3/s it is 5.0930 m/s against the 2 m/s limit.
  const before = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures/line-pressure-drop-saved-before-730.json'), 'utf8'));
  const doc = e => new JSDOM(render(e)).window.document;
  const clone = e => JSON.parse(JSON.stringify(e));

  test('a saved sand pass at the rounded rock interface needs recalculation, not a green bar', () => {
    const tool = TOOLS.find(t => t.name === 'buried_pipe_cover_screen');
    const [sand, rock] = tool.example.layers;
    const layers = [{ ...sand, name: 'sand 0', thickness_m: 0.10 }, { ...sand, name: 'sand 1', thickness_m: 0.15 }, rock];
    const args = { ...tool.example, layers, pipe_specific_gravity: 2, pipe_submerged_weight_n_per_m: 1973.669505 };
    const e = reply(tool.name, args).result.structuredContent;
    expect(e.result.liquefied_backfill.ratio).toBeCloseTo(2 / (1 + 10000 / (1025 * 9.80665)), 12);
    expect(doc(e).querySelectorAll('.bar.ok-fill')).toHaveLength(3);

    // Before the fix, 0.2 + 0.1 + 0.15 rounded above the 0.45 m springline.
    const soil = 1 + 9000 / (1025 * 9.80665);
    e.result.liquefied_backfill = { layer: 'sand 1', soil_specific_gravity: soil, ratio: 2 / soil,
      f109_minimum_ratio: 1, f109_status: 'pass', required_ratio: 1, status: 'pass' };
    e.result.sinking = { status: 'not established', soil_specific_gravity: soil };
    e.review = provisionalReview(e);
    const d = new JSDOM(render(e, { commit: 'abcd123', sourceDigest: null })).window.document;
    expect([...d.querySelectorAll('.bar')].map(b => b.getAttribute('class'))).toEqual(['bar ok-fill', 'bar ok-fill']);
    expect(d.querySelector('.verdict').textContent).toBe('Verdict withheld');
    expect(d.querySelector('.lead').textContent).toMatch(/springline.*recalculat/i);
    expect(d.querySelector('.page-one').textContent).not.toMatch(/1\.055|check the input units|units are confirmed/i);
    expect(d.querySelector('.pair').textContent).not.toMatch(/1\.055|1\.895|\bpass\b/i);
    expect(JSON.parse(d.querySelector('#result-data').textContent)).toEqual(e);
  });

  test('a stale sinking exemption is withheld even when download fails and water is absent', () => {
    const tool = TOOLS.find(t => t.name === 'buried_pipe_cover_screen');
    const e = reply(tool.name, { ...tool.example, pipe_specific_gravity: 1.7600056625,
      pipe_submerged_weight_n_per_m: 1500, required_download_n_per_m: 9000 }).result.structuredContent;
    const { vertical_stability_in_water, ...saved } = e.result;
    e.result = saved;
    e.result.liquefied_backfill.layer = 'rock cover';
    e.review = provisionalReview(e);
    const d = doc(e);
    expect(d.querySelector('.verdict').textContent).toBe('Below minimum');
    expect(d.querySelectorAll('.bar.fail-fill')).toHaveLength(1);
    expect(d.querySelector('.lead').textContent).toMatch(/sinking.*withheld/i);
    expect(d.querySelector('.pair').textContent).not.toMatch(/no further sinking|0\.9286/);
  });

  test.each([
    ['sinking', 1.89, 1772.4, 'sinking', 'status'],
    ['water flotation', 1.101, 196, 'vertical_stability_in_water', 'status'],
    ['soil flotation', 1.9, 1767, 'liquefied_backfill', 'status'],
    ['soil minimum', 1.9, 1767, 'liquefied_backfill', 'f109_status'],
  ])('a saved %s pass needs recalculation when only the verdict changes', (name, sg, weight, group, key) => {
    const tool = TOOLS.find(t => t.name === 'buried_pipe_cover_screen');
    const e = reply(tool.name, { ...tool.example, pipe_specific_gravity: sg,
      pipe_submerged_weight_n_per_m: weight }).result.structuredContent;
    expect(e.result[group][key]).toBe('not established');
    // The old method used the supplied SG alone. Preserve its numbers and its soil failure.
    const { implied_specific_gravity, reason, ...saved } = e.result[group];
    e.result[group] = { ...saved, [key]: 'pass' };
    if (group === 'sinking') {
      e.result.sinking.reason = 'no further sinking analysis is required';
      e.result.liquefied_backfill.status = e.result.liquefied_backfill.f109_status = 'fail';
    }
    e.review = provisionalReview(e);
    const d = doc(e);
    const lead = d.querySelector('.lead').textContent;
    expect(lead).toMatch(/recalculate/i);
    expect(lead).toContain(labels[key === 'status' ? group : key][0]);
    expect(d.querySelector('.pair').textContent).toMatch(/withheld/i);
    if (group === 'sinking') expect(d.querySelector('.pair').textContent).not.toMatch(/no further sinking/);
    expect(d.querySelectorAll('.bar.ok-fill')).toHaveLength(group === 'vertical_stability_in_water' ? 1 : 2);
    expect(d.querySelector('.verdict').textContent).toBe(group === 'liquefied_backfill' ? 'Verdict withheld' : 'Below minimum');
    expect(JSON.parse(d.querySelector('#result-data').textContent)).toEqual(e);
  });

  test('a saved lower-layer slip withholds soil passes and leaves independent bars green', () => {
    const tool = TOOLS.find(t => t.name === 'buried_pipe_cover_screen');
    const [sand, rock] = tool.example.layers;
    const args = { ...tool.example, pipe_specific_gravity: 1.7600056625, pipe_submerged_weight_n_per_m: 1500,
      required_download_n_per_m: 4000, layers: [{ ...sand, thickness_m: 0.25, submerged_unit_weight_n_per_m3: 9 }, rock] };
    const e = reply(tool.name, args).result.structuredContent;
    e.result = tool.compute(args).result;
    e.warnings = [];
    e.review = provisionalReview(e);
    const d = doc(e);
    expect(d.querySelector('.verdict').textContent).toBe('Verdict withheld');
    expect([...d.querySelectorAll('.bar')].map(b => b.getAttribute('class')))
      .toEqual(['bar ok-fill', 'bar warn-fill', 'bar ok-fill']);
    expect(e.result.liquefied_backfill.f109_status).toBe('pass');
  });

  // SG 1.9 / 1.895361 = 1.002448, but the weight implies 1.895287 / 1.895361 = 0.999961. SG 1.89 gives
  // 0.997172 while 1772.4 N/m implies 1.898023 / 1.895361 = 1.001405. The two readings disagree either way.
  test.each([[1.9, 1767, '1.002'], [1.89, 1772.4, '0.9972']])(
    'page one states no soil margin when flotation is not established (SG %s, %s N/m)', (sg, weight, ratio) => {
      const tool = TOOLS.find(t => t.name === 'buried_pipe_cover_screen');
      const e = reply(tool.name, { ...tool.example, pipe_specific_gravity: sg,
        pipe_submerged_weight_n_per_m: weight }).result.structuredContent;
      expect(e.result.liquefied_backfill.status).toBe('not established');
      expect(e.result.liquefied_backfill.f109_status).toBe('not established');
      const d = doc(e);
      const terms = Object.fromEntries([...d.querySelectorAll('.summary dl div')]
        .map(div => [div.querySelector('dt').textContent, div.querySelector('dd').textContent]));
      expect(terms.Result).toContain(`The pipe to soil SG ratio is ${ratio}.`);
      expect(terms.Margin).not.toMatch(/above|below|%/);
      expect(terms.Margin).toMatch(/pipe to soil SG ratio check is not established/i);
      expect(terms.Governs).not.toMatch(/minimum governs/);
      expect(terms.Governs).toMatch(/not established/);
      const attention = d.querySelector('.attention').textContent;
      expect(attention).not.toMatch(/Small margin/);
      expect(attention).toMatch(/Not established\s*Pipe to soil SG ratio is not established\. Pipe specific gravity and the SG implied by pipe submerged weight \(1\.89\d+\) give different verdicts/);
      expect(d.querySelector('.page-one').textContent).toMatch(/ratio \S+, not established/);
      expect(d.querySelector('.verdict').textContent).toBe('No verdict given');
    });

  test('a settled governing check keeps its margin and names the check that is not established', () => {
    // SG 1.101 with 196 N/m: water reads not established, soil 1.101 / 1.895361 = 0.580892 fails.
    const tool = TOOLS.find(t => t.name === 'buried_pipe_cover_screen');
    const e = reply(tool.name, { ...tool.example, pipe_specific_gravity: 1.101,
      pipe_submerged_weight_n_per_m: 196 }).result.structuredContent;
    expect(e.result.vertical_stability_in_water.status).toBe('not established');
    const d = doc(e);
    const margin = [...d.querySelectorAll('.summary dl div')].find(div => div.querySelector('dt').textContent === 'Margin');
    expect(margin.textContent).toMatch(/below the minimum\. Water utilisation is not established\./);
    expect(d.querySelector('.attention').textContent).toMatch(/Not established\s*Water utilisation is not established/);
  });

  test('a saved reply with the former inconsistent pipe weights renders without any passes', () => {
    const tool = TOOLS.find(t => t.name === 'buried_pipe_cover_screen');
    const e = reply(tool.name, tool.example).result.structuredContent;
    e.inputs.pipe_submerged_weight_n_per_m = 1500;
    e.result.download.available_n_per_m -= 868.4;
    e.result.download.margin_n_per_m -= 868.4;
    e.review = provisionalReview(e);
    const d = doc(e);
    expect(d.querySelector('.verdict').textContent).toBe('Verdict withheld');
    expect(d.querySelector('.lead').textContent.match(/recalculate/gi)).toHaveLength(1);
    expect(d.querySelector('.appendix').textContent).toContain('expected 2368.40 ± 23.68 N/m');
    expect(d.querySelectorAll('.bar.ok-fill')).toHaveLength(0);
    expect(d.querySelector('.pair').textContent).not.toMatch(/\bpass\b/i);
    expect(JSON.parse(d.querySelector('#result-data').textContent)).toEqual(e);
  });

  test('old springline-only results are withheld even when the layer name still agrees', () => {
    const tool = TOOLS.find(t => t.name === 'buried_pipe_cover_screen');
    const [sand, rock] = tool.example.layers;
    const e = reply(tool.name, { ...tool.example, layers: [{ ...sand, thickness_m: 0.25 }, rock],
      pipe_specific_gravity: 2, pipe_submerged_weight_n_per_m: 1973.669505 }).result.structuredContent;
    const soil = 1 + 11000 / (1025 * 9.80665);
    Object.assign(e.result.liquefied_backfill, { soil_specific_gravity: soil, ratio: 2 / soil,
      status: 'fail', f109_status: 'fail' });
    e.result.sinking = { status: 'pass', soil_specific_gravity: soil, reason: 'no further sinking analysis' };
    e.review = provisionalReview(e);
    const d = doc(e);
    expect(d.querySelector('.verdict').textContent).toBe('Verdict withheld');
    expect(d.querySelector('.pair').textContent).not.toMatch(/no further sinking|0\.955/);
    expect(d.querySelectorAll('.bar')).toHaveLength(2);
  });

  test('a saved uncapped clay download cannot pass under the current cap', () => {
    const tool = TOOLS.find(t => t.name === 'buried_pipe_cover_screen');
    const e = reply(tool.name, { ...tool.example, uplift_remoulded_shear_strength_n_per_m2: 500,
      uplift_clay_roughness: 0.5, layers: [{ name: 'clay', material: 'clay', thickness_m: 1.8,
        submerged_unit_weight_n_per_m3: 7000 }] }).result.structuredContent;
    const available = 2368.4 + e.result.overburden_block_n_per_m;
    e.result.download = { available_n_per_m: available, required_n_per_m: 6000,
      margin_n_per_m: available - 6000, status: 'pass' };
    e.review = provisionalReview(e);
    const d = doc(e);
    expect(d.querySelector('.verdict').textContent).toBe('Verdict withheld');
    expect(d.querySelector('.lead').textContent).toMatch(/download.*recalculate/i);
    expect(d.querySelectorAll('.bar')).toHaveLength(2);
  });

  test('the saved springline check refuses missing layer columns and invalid geometry', () => {
    const tool = TOOLS.find(t => t.name === 'buried_pipe_cover_screen');
    const e = reply(tool.name, tool.example).result.structuredContent;
    for (const layers of [[], ...['thickness_m', 'submerged_unit_weight_n_per_m3'].map(key =>
      tool.example.layers.map(({ [key]: omitted, ...layer }) => layer))]) {
      e.inputs.layers = layers;
      e.review = provisionalReview(e);
      const d = doc(e);
      expect(d.querySelector('.verdict').textContent).toBe('Verdict withheld');
      expect(d.querySelectorAll('.bar.ok-fill')).toHaveLength(0);
    }
  });

  test('an old cover screen with a unit slip cannot restore nested passes in the report', () => {
    const tool = TOOLS.find(t => t.name === 'buried_pipe_cover_screen');
    const [sand, rock] = tool.example.layers;
    const args = { ...tool.example, layers: [{ ...sand, submerged_unit_weight_n_per_m3: 9 }, rock] };
    const e = reply(tool.name, args).result.structuredContent;
    // The original #579 reply predated the water and F109 minimum checks.
    const { vertical_stability_in_water, liquefied_backfill: soil, ...saved } = tool.compute(args).result;
    const { layer, soil_specific_gravity, ratio, required_ratio, status } = soil;
    e.result = { ...saved, liquefied_backfill: { layer, soil_specific_gravity, ratio, required_ratio, status } };
    e.warnings = e.warnings.filter(w => w !== WITHHELD_WARNING);
    e.review = provisionalReview(e);
    const d = doc(e);
    expect(d.querySelector('.verdict').textContent).toBe('Verdict withheld');
    expect(d.querySelector('.lead').textContent).toMatch(/withheld/);
    expect(d.querySelectorAll('.bar.warn-fill')).toHaveLength(2);
    expect(d.querySelector('.appendix').textContent).toContain(WITHHELD_WARNING);
    expect(e.result.liquefied_backfill.status).toBe('pass');
  });

  test('a failed download must not turn a withheld flotation verdict green in the plot', () => {
    const tool = TOOLS.find(t => t.name === 'buried_pipe_cover_screen');
    const [sand, rock] = tool.example.layers;
    const args = { ...tool.example, required_download_n_per_m: 8500,
      layers: [{ ...sand, submerged_unit_weight_n_per_m3: 9 }, rock] };
    const d = doc(reply(tool.name, args).result.structuredContent);
    const bars = [...d.querySelectorAll('.bar')].map(b => b.getAttribute('class'));
    expect(bars).toEqual(['bar ok-fill', 'bar warn-fill', 'bar fail-fill']);
  });

  test('is a saved pass with a unit warning and no withheld verdict', () => {
    expect(before.within.result.velocity_check_status).toBe('within');
    expect(before.within.warnings[0]).toMatch(/^Check the unit of flow_m3_h/);
    expect(before.within.warnings).not.toContain(WITHHELD_WARNING);
    expect(resultDigest(before.within)).toBe(before.within.review.digest);
  });

  test('withholds the saved pass when the unit is in doubt', () => {
    const d = doc(before.within);
    expect(d.querySelector('.verdict').textContent).toBe('Verdict withheld');
    expect(d.querySelector('.lead').textContent).toBe('The head loss is 0.0001847 m. Velocity verdict withheld. Check the input units.');
    expect(d.querySelector('main').textContent).not.toMatch(/\(within\)|Within limit/);
    expect(d.querySelector('.appendix').textContent).toContain(WITHHELD_WARNING);
  });

  test('keeps a saved exceedance carrying the same warning', () => {
    const d = doc(before.exceeds);
    expect(d.querySelector('.verdict').textContent).toBe('Limit exceeded');
    expect(d.querySelector('.lead').textContent).toBe('The head loss is 0.0001847 m. The velocity ratio is 1.415 against the 0.001 m/s limit (exceeds).');
  });

  test('keeps a saved pass with ordinary units', () => {
    const e = clone(before.within);
    e.inputs.flow_m3_h = 36;
    e.warnings = [];
    e.review = provisionalReview(e);
    expect(doc(e).querySelector('.verdict').textContent).toBe('Within limit');
  });

  test.each([
    ['a boolean', true], ['null', null], ['text', '36'], ['an array', [36]], ['an object', {}],
    ['a date', '2026-12-27'], ['a duration', 'P1D'], ['a complex number', '36+0j'], ['NaN as text', 'NaN'],
  ])('leaves no pass standing when the saved flow is %s', (_, value) => {
    const e = clone(before.within);
    e.inputs.flow_m3_h = value;
    e.warnings = [];
    e.review = provisionalReview(e);
    expect(doc(e).querySelector('.verdict').textContent).toBe('Verdict withheld');
  });

  test('leaves no pass standing when a required saved input is missing', () => {
    const e = clone(before.within);
    delete e.inputs.flow_m3_h;
    e.warnings = [];
    e.review = provisionalReview(e);
    expect(doc(e).querySelector('.verdict').textContent).toBe('Verdict withheld');
  });
});

describe('pipeline wall reports', () => {
  const wall = TOOLS.find(t => t.name === 'pipeline_wall_check');
  const run = args => reply(wall.name, { ...wall.example, ...args }).result.structuredContent;
  const documentOf = e => new JSDOM(render(e)).window.document;

  test('the wall plot never infers a pass for an unknown row verdict', () => {
    const e = run({});
    // Exercise the plot directly. The saved report validator rejects unknown verdicts.
    e.result.checks[0].pass_fail = 'unknown';
    expect(figures({ ...e, pass: true }, wall).limits.rows.map(row => row.status))
      .toEqual(['warn', 'ok', 'ok', 'ok']);
  });

  test('a saved SG pass with suspect density is withheld without changing its numbers', () => {
    const e = run({ wall_thickness_m: 0.010, coating_density_kg_m3: 9000 });
    e.result.overall = e.result.checks[3].pass_fail = 'PASS'; // Legacy reply.
    e.warnings = e.warnings.filter(w => !w.includes(WITHHELD_WARNING));
    e.review = provisionalReview(e);
    const doc = documentOf(e);
    expect(doc.querySelector('.verdict').textContent).toBe('Verdict withheld');
    expect(doc.querySelectorAll('.appendix .bar.warn-fill')).toHaveLength(1);
    expect(doc.querySelector('.lead').textContent).toContain(String(e.result.governing_required_wall_thickness_m));
    expect(doc.querySelector('.lead').textContent).not.toContain('PASS');
  });

  test('malformed saved check rows cannot yield a passing report', () => {
    for (const update of [{ utilisation: null }, { required_wall_thickness_m: true }, { pass_fail: 'maybe' }]) {
      const e = run({});
      Object.assign(e.result.checks[2], update);
      e.review = provisionalReview(e);
      expect(() => render(e)).toThrow(/Input refused/);
    }
  });

  test('the printed wall can be reused for every governing check', () => {
    for (const args of [wall.example, ...cases.filter(c => c.tool === wall.name && c.outcome).map(c => c.arguments)]) {
      const e = run(args);
      const doc = documentOf(e);
      const printed = doc.querySelector('.lead').textContent.match(/wall of ([\d.]+) m/)[1];
      const replay = run({ ...args, wall_thickness_m: Number(printed) });
      expect(replay.result.checks.find(row => row.check === e.result.governing_check).pass_fail).toBe('PASS');
      expect(doc.querySelector('.appendix').textContent).toContain(printed);
      expect(Number(printed)).toBe(e.result.governing_required_wall_thickness_m);
    }
  });

  test('a saved burst failure supplies the headline, margin and row verdicts', () => {
    const doc = documentOf(run({ design_pressure_mpa: 35, water_depth_m: 20, contents_density_kg_m3: 800 }));
    expect(doc.querySelector('.verdict').textContent).toBe('Limit exceeded');
    expect(doc.querySelector('.lead').textContent).toMatch(/burst.*FAIL/i);
    expect(doc.querySelector('.summary').textContent).not.toMatch(/no safety factor/);
    expect(doc.querySelectorAll('.appendix .bar.fail-fill')).toHaveLength(1);
    expect(doc.querySelectorAll('.appendix .bar.ok-fill')).toHaveLength(3);
    expect(documentOf(run({})).querySelector('.verdict').textContent).toBe('Within limit');
  });

  test('strict limits use the saved failure even at a ratio of one', () => {
    for (const args of [{ water_depth_m: 360.2840320061017 }, {
      outside_diameter_m: 0.35, wall_thickness_m: 0.007, coating_thickness_m: 0.049,
      coating_density_kg_m3: 1450, contents_density_kg_m3: 150, design_pressure_mpa: 8, water_depth_m: 35,
    }]) {
      const doc = documentOf(run(args));
      expect(doc.querySelectorAll('.appendix .bar.fail-fill')).toHaveLength(1);
      expect(doc.querySelector('.verdict').textContent).toBe('Limit not met');
      expect(doc.querySelector('.lead').textContent).toMatch(/ratio 1\)/);
      expect(doc.querySelector('.appendix figure').textContent).toMatch(/must be below 1/);
      expect(doc.querySelector('.summary').textContent).not.toMatch(/%\) below/);
    }
  });

  test('withheld checks retain their own status beside a failure or a pass', () => {
    const mixed = documentOf(run({ design_pressure_mpa: 35, water_depth_m: 0.5 }));
    expect(mixed.querySelectorAll('.appendix .bar.warn-fill')).toHaveLength(2);
    expect(mixed.querySelectorAll('.appendix .bar.fail-fill')).toHaveLength(1);
    const held = documentOf(run({ water_depth_m: 0.5 }));
    expect(held.querySelector('.verdict').textContent).toBe('Verdict withheld');
    expect(held.querySelectorAll('.appendix .bar.ok-fill')).toHaveLength(2);
    expect(held.querySelectorAll('.appendix .bar.warn-fill')).toHaveLength(2);
  });
});
