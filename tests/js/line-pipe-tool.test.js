// The wall picker on the built article: listed, in-between, outside, empty and
// wrong input, the static worked example, the counts in the text, and the
// exact calculation through the Deckhand tools (in-process server).
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');
const { createHandler } = require('../../mcp-server/server.js');
const { exact, prompt, httpCaller } = require('../../assets/js/line-pipe-exact-v1.js');
const { lookup } = require('../../assets/js/line-pipe-table-v1.js');
const { numbers } = require('../../scripts/articles/line_pipe_page_numbers.js');
const staticGen = require('../../scripts/articles/line_pipe_tool_static.js');
const { readInputs, exactView } = require('../../assets/js/line-pipe-tool-v1.js');

const root = path.resolve(__dirname, '../..');
const dist = path.join(root, 'dist');
const slug = 'blog/pipeline-burst-pressure-api-rp-1111.html';
const read = file => fs.readFileSync(path.join(dist, file), 'utf8');
const dataDir = path.join(root, 'assets/data/line-pipe-table-v1');
const readJson = f => JSON.parse(fs.readFileSync(path.join(dataDir, f), 'utf8'));
const index = readJson('index.json');
const N = numbers();

async function page() {
  const dom = new JSDOM(read(slug), { url: 'https://www.aceengineer.com/' + slug, runScripts: 'outside-only' });
  const { window } = dom;
  const requested = [];
  window.fetch = jest.fn(async url => {
    requested.push(url);
    const file = new URL(url, window.location.href).pathname.replace(/^\//, '');
    return { ok: true, status: 200, json: async () => JSON.parse(read(file)) };
  });
  for (const script of window.document.querySelectorAll('script[src*="line-pipe-"], script[src*="calculator-inputs"]')) {
    window.eval(read(new URL(script.src).pathname.replace(/^\//, '')));
  }
  const $ = id => window.document.getElementById('lp-' + id);
  const settle = () => new Promise(resolve => setTimeout(resolve, 0));
  const type = async (id, value) => {
    $(id).value = value;
    $(id).dispatchEvent(new window.Event('input', { bubbles: true }));
    for (let i = 0; i < 6; i++) await settle();
  };
  const choose = async (id, value) => {
    $(id).value = value;
    $(id).dispatchEvent(new window.Event('change', { bubbles: true }));
    for (let i = 0; i < 6; i++) await settle();
  };
  return { window, $, type, choose, requested };
}

test('the worked example shows before any download, with the mark and the notice', async () => {
  const { window, $, requested } = await page();
  expect(requested).toEqual([]);
  expect($('form').hidden).toBe(false);
  expect($('nojs').hidden).toBe(true);
  expect($('mark').textContent).toBe('Listed size');
  expect($('answer').textContent).toMatch(/API RP 1111 needs the most wall, 23\.009 mm\. No listed wall can be recommended: 25\.400 mm/);
  expect($('req').rows).toHaveLength(4);
  expect($('walls').rows).toHaveLength(N.worked.walls.length);
  expect($('exact').hidden).toBe(true);
  const notice = window.document.querySelector('.lp-notice');
  expect(notice.textContent).toBe('Screening result. Verify with a qualified engineer before use.');
  // The notice sits in the tool section, before the form.
  expect(notice.compareDocumentPosition($('form')) & window.Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  window.close();
});

test('the static block is what the script renders now', () => {
  const html = fs.readFileSync(path.join(root, 'content', slug), 'utf8');
  const { block } = staticGen.current(html);
  expect(block).toBe(staticGen.staticBlock(block));
});

test('a listed size answers with the lightest passing listed wall', async () => {
  const { $, type, choose, requested, window } = await page();
  await choose('grade', 'X65');
  await type('depth', '500');
  await type('pressure', '15');
  expect(requested).toEqual(['../assets/data/line-pipe-table-v1/index.json', '../assets/data/line-pipe-table-v1/x65.json']);
  expect($('mark').textContent).toBe('Listed size');
  expect($('answer').textContent).toMatch(/Governing check: buckle propagation under DNV-ST-F101, 14\.659 mm required\. Lightest listed wall that passes every check: 15\.875 mm \(no schedule name\)\./);
  expect($('walls').querySelector('.lp-lightest th').textContent).toBe('15.875');
  expect($('exact').hidden).toBe(true);
  await choose('size', '4');
  expect($('od').value).toBe('114.3');
  expect($('mark').textContent).toBe('Listed size');
  // A listed size between grid loads: required walls interpolated, wall checks exact.
  await type('pressure', '16');
  expect($('mark').textContent).toBe('Listed size, required walls interpolated between grid loads');
  expect($('exact').hidden).toBe(false);
  window.close();
});

test('an in-between size is marked, gives no listed walls and offers the exact calculation', async () => {
  const { $, type, window } = await page();
  await type('od', '300');
  expect($('size').value).toBe('other');
  expect($('mark').textContent).toBe('Interpolated between NPS 10 and NPS 12');
  expect($('answer').textContent).toMatch(/Listed walls are checked at table sizes only/);
  expect($('walls-box').hidden).toBe(true);
  expect($('exact').hidden).toBe(false);
  expect($('ask').textContent).toBe('Want the exact calculation for this size?');
  expect($('prompt').value).toContain('outside diameter 300 mm, grade X65 (worked)');
  expect($('prompt').value).toContain('design pressure 30 MPa');
  window.close();
});

test('outside the table gives no number and offers the exact calculation', async () => {
  const { $, type, window } = await page();
  for (const [id, value, said] of [['od', '1300', /1300 mm is outside the table/], ['pressure', '60', /60 MPa is outside the table, which covers 1 to 50 MPa/],
    ['depth', '3500', /3500 m is outside the table, which covers 10 to 3000 m/]]) {
    await type('od', '323.85');
    await type('pressure', '30');
    await type('depth', '1500');
    await type(id, value);
    expect($('mark').textContent).toBe('Outside the table');
    expect($('answer').textContent).toMatch(said);
    expect($('answer').textContent).toMatch(/No number is given\./);
    expect($('answer').textContent).not.toMatch(/Governing|most wall|Lightest|required/);
    expect($('results').hidden).toBe(true);
    expect($('exact').hidden).toBe(false);
    expect($('ask').textContent).toBe('Want the exact calculation for this pipe?');
  }
  window.close();
});

test('empty and wrong input give a message and no number', async () => {
  const { $, type, window } = await page();
  for (const [id, value, said] of [['od', '', /Outside diameter is empty/], ['od', 'abc', /Outside diameter: received "abc", which is not a number/],
    ['od', '-5', /Enter a number greater than 0 mm/], ['pressure', '', /Design pressure is empty/], ['pressure', '3x', /Design pressure: received "3x"/],
    ['depth', ' ', /Water depth is empty/], ['depth', '1e', /Water depth: received "1e"/],
    ['depth', '10,000', /received "10,000", which is not a number\. .*no thousands separator/], ['pressure', '10,000', /no thousands separator/],
    ['pressure', '5,000', /no thousands separator/], ['pressure', '30,5', /Use a point for decimals/], ['depth', '-5', /at least 0 m/]]) {
    await type('od', '323.85');
    await type('pressure', '30');
    await type('depth', '1500');
    await type(id, value);
    expect([id, value, $('mark').textContent]).toEqual([id, value, 'No answer']);
    expect($('problem').textContent).toMatch(said);
    expect($(id).getAttribute('aria-invalid')).toBe('true');
    expect($('results').hidden).toBe(true);
    expect($('exact').hidden).toBe(true);
  }
  await type('depth', '1500');
  expect($('mark').textContent).toBe('Listed size');
  expect($('depth').getAttribute('aria-invalid')).toBe('false');
  window.close();
});

test('a failed download clears the answer, also after a successful lookup', async () => {
  const { window, $, choose, type } = await page();
  await choose('grade', 'X80');
  await type('depth', '10');
  expect($('answer').textContent).toMatch(/Lightest listed wall that passes every check: 14\.275 mm \(SCH 60\)/);
  window.fetch = jest.fn(async () => ({ ok: false, status: 503, json: async () => null }));
  await choose('grade', 'B');
  expect($('load').textContent).toMatch(/could not be loaded \(HTTP 503\), so no answer is shown/);
  expect($('load').textContent).not.toMatch(/still valid/);
  expect($('mark').textContent).toBe('No answer');
  expect($('answer').textContent).not.toMatch(/14\.275|Lightest|Governing/);
  expect($('results').hidden).toBe(true);
  expect($('exact').hidden).toBe(true);
  expect($('prompt').value).toBe('');
  window.close();
});

test('every size option carries the table diameter, and NPS 5 is a listed size before and after the load', async () => {
  const doc = new JSDOM(read(slug)).window.document;
  const options = [...doc.querySelectorAll('#lp-size option[data-od]')].map(o => [Number(o.value), Number(o.dataset.od)]);
  expect(options).toEqual(index.sizes.map(s => [s.nps, s.od_mm]));
  const first = await page();
  await first.choose('size', '5');
  expect(first.$('mark').textContent).toBe('Listed size');
  expect(first.$('walls-box').hidden).toBe(false);
  await first.type('od', '141.3');
  expect(first.$('size').value).toBe('5');
  expect(first.$('mark').textContent).toBe('Listed size');
  // A diameter that does not round to a listed one stays in between or outside.
  await first.type('od', '141.301');
  expect(first.$('mark').textContent).toBe('Interpolated between NPS 5 and NPS 6');
  await first.type('od', '60.324');
  expect(first.$('mark').textContent).toBe('Outside the table');
  first.window.close();
});

test('the answer repeats the values read', async () => {
  const { $, type, window } = await page();
  await type('depth', '500');
  expect($('answer').textContent).toMatch(/^For 323\.85 mm, X65 \(worked\), 30 MPa and 500 m: /);
  window.close();
});

test('readInputs refuses NaN, None, booleans, dates, times and malformed text in every field', () => {
  const ok = { size: '12', od: '323.85', grade: 'X65', pressure: '30', depth: '1500' };
  expect(readInputs(ok, index)).toEqual({ query: { grade: 'X65', pressure_mpa: 30, depth_m: 1500, nps: 12 } });
  expect(readInputs({ ...ok, pressure: 30, depth: 1500 }, index).query).toEqual({ grade: 'X65', pressure_mpa: 30, depth_m: 1500, nps: 12 });
  const bad = [NaN, null, undefined, true, false, new Date(2026, 11, 31), '2026-12-31', '12:00', 'NaN', 'Infinity', '1e999', '0x10',
    '10 000', '10,000', '30,5', '', ' ', '1e', '+-3', [], {}];
  for (const field of ['od', 'pressure', 'depth']) {
    for (const value of bad) {
      const out = readInputs({ ...ok, [field]: value }, index);
      expect([field, String(value), out.query, out.problem && out.problem[0]]).toEqual([field, String(value), undefined, field]);
    }
  }
  for (const grade of ['', null, undefined, true, 65]) expect(readInputs({ ...ok, grade }, index).problem[0]).toBe('grade');
});

test('the exact view prints no wall for a check that fails at the tool limit', () => {
  const doc = new JSDOM('<!DOCTYPE html><body></body>').window.document;
  const text = results => [...exactView(doc, { results }).querySelectorAll('li')].map(li => li.textContent);
  const [fails, floor, done] = text([
    { code: 'API-RP-1111', state: 'pressure', tool: 'pipe_burst', wall_mm: 125.9144, utilisation: 1.042, converged: false },
    { code: 'DNV-ST-F101', state: 'pressure', tool: 'pipe_pressure_containment_dnv', wall_mm: 1, utilisation: 0.5326, converged: false },
    { code: 'ASME-B31.4', state: 'pressure', tool: 'pipe_wall_thickness', wall_mm: 15.0546, utilisation: 1, converged: true },
  ]);
  expect(fails).toBe("API RP 1111 pressure containment: no wall found within the tool's limits (pipe_burst, utilisation 1.042 at the largest wall tried).");
  expect(fails).not.toMatch(/125\.9/);
  expect(floor).toMatch(/^DNV-ST-F101 pressure containment: 1\.000 mm or less \(/);
  expect(done).toBe('ASME B31.4 pressure containment: 15.055 mm (pipe_wall_thickness, wall given directly).');
});

test('keyboard and phone: every control is labelled, buttons do not submit, no raw download', () => {
  const html = read(slug);
  const doc = new JSDOM(html).window.document;
  for (const control of doc.querySelectorAll('#lp-form input, #lp-form select, #lp-prompt')) {
    expect([control.id, Boolean(control.closest('label') || doc.querySelector(`label[for="${control.id}"]`))]).toEqual([control.id, true]);
  }
  for (const b of doc.querySelectorAll('#ae-pipe-burst button')) expect([b.id, b.type]).toEqual([b.id, 'button']);
  expect(doc.querySelectorAll('#lp-form input[inputmode="decimal"]')).toHaveLength(3);
  expect(doc.querySelectorAll('#lp-size option')).toHaveLength(N.sizes + 1);
  expect(html).not.toMatch(/Download all|line-pipe-walls-v2|download>/);
  expect(html).toMatch(/@media\(max-width:520px\)\{[^@]*?\.lp-picks\{grid-template-columns:1fr\}/);
  expect(html).toMatch(/focus-visible\{outline:3px/);
});

test('the purpose sits directly under the title and the order follows the article standard', () => {
  const doc = new JSDOM(read(slug)).window.document;
  const h1 = doc.querySelector('article h1');
  expect(h1.nextElementSibling.id).toBe('purpose');
  const purpose = h1.nextElementSibling.textContent;
  expect(purpose.split(/(?<=\.)\s/).length).toBeLessThanOrEqual(3);
  expect(purpose).toMatch(/choose the wall, the steel weight and the cost/);
  expect(purpose).toMatch(/check a wall that another party has proposed/);
  expect(purpose).toMatch(/It does not settle/);
  const order = [...doc.querySelectorAll('article > section > h2')].map(h => h.id);
  expect(order).toEqual(['summary', 'can-do', 'tool-h', 'trust', 'reproduce', 'method', 'limits', 's11', 'refs']);
  const summary = doc.querySelector('.summary p').textContent.split(/\s+/).filter(Boolean);
  expect(summary.length).toBeLessThanOrEqual(120);
  expect(doc.querySelectorAll('#can-do + ul > li')).toHaveLength(3);
  // Main text above the folds: about 700 words at most.
  // Limits, Continual improvement and references come after the folds.
  const art = doc.querySelector('article').cloneNode(true);
  art.querySelectorAll('details, script, style, pre, #lp-out, #lp-form').forEach(el => el.remove());
  for (const id of ['limits', 's11', 'refs']) art.querySelector('#' + id).closest('section').remove();
  const words = art.textContent.split(/\s+/).filter(Boolean).length;
  expect(words).toBeLessThanOrEqual(730);
});

test('Reproduce it with Deckhand: one prompt, the recorded numbers, one link to /mcp/', () => {
  const doc = new JSDOM(read(slug)).window.document;
  const section = doc.getElementById('reproduce').closest('section');
  expect(section.querySelectorAll('blockquote')).toHaveLength(1);
  expect([...section.querySelectorAll('a')].map(a => a.getAttribute('href'))).toEqual(['/mcp/']);
  expect(section.textContent).toMatch(/called on 31 December 2026, server commit 5af7ff3b/);
  const items = [...section.querySelectorAll('#reproduce-numbers li')].map(li => li.textContent);
  expect(items).toEqual([
    'pipe_burst: utilisation 1.159, FAIL.',
    'propagating_buckle: water pressure 4.163 times the arrestor limit.',
    'pipe_pressure_containment_dnv: design pressure 1.223 times the MAOP.',
    'pipe_wall_thickness: 15.055 mm under both ASME codes.',
  ]);
  // The developer route stays at two lines or fewer.
  const dev = section.querySelector('p.note');
  expect(dev.textContent.length).toBeLessThan(330);
  expect(read(slug)).not.toMatch(/#4729/);
  expect(read(slug)).toMatch(/pull request #9696/);
});

test('every count in the text, tables and metadata comes from the new table', () => {
  const html = read(slug);
  const doc = new JSDOM(html).window.document;
  const text = doc.querySelector('article').textContent.replace(/\s+/g, ' ');
  const f = n => n.toLocaleString('en-US');
  expect(N.sizes).toBe(28);
  expect(text).toContain(`${N.sizes} sizes from NPS ${N.nps_min} to ${N.nps_max} with ${N.walls} listed walls`);
  expect(text).toContain(`design pressure ${N.pressure_range[0]} to ${N.pressure_range[1]} MPa and water depth ${N.depth_range[0]} to ${f(N.depth_range[1])} m`);
  expect(text).toContain(`${N.walls} size and wall pairs for the ${N.sizes} sizes`);
  expect(text).toContain(`${N.walls_named} walls carry a schedule or weight class name`);
  expect(text).toContain(`NPS ${N.sizes_without_walls.slice(0, 3).join(', ')} and ${N.sizes_without_walls[3]} have no listed walls`);
  expect(text).toContain(`${f(N.table_cases)} cases: ${N.sizes} sizes, ${N.grades} grade profiles, ${N.pressures} design pressures`);
  expect(text).toContain(`${N.depths} water depths`);
  expect(text).toContain(`${f(N.grid_test.points)} points in all. The largest difference was ${N.grid_test.largest_pct}%`);
  expect(text).toContain(`${f(N.grid_test.refused_where_direct_answers)} of those points (1%)`);
  const rows = [...doc.querySelectorAll('#t3-body tr')].map(tr => [...tr.cells].slice(1).map(td => td.textContent.replace(/,/g, '')).map(Number));
  const order = ['pressure', 'propagation', 'open', 'recommended', 'none', 'recommendation_open'];
  expect(rows).toEqual([...['10', '500', '1500'].map(d => order.map(k => N.table2.by_depth[d][k])), order.map(k => N.table2.total[k])]);
  expect(text).toContain(`${N.sizes_with_walls} sizes with listed walls and design pressures of 5, 15 and 30 MPa: ${N.table2.by_depth['10'].cases} cases`);
  expect(text).toContain(`Across the ${f(N.table2.total.cases)} catalogue cases of Table 3, a listed wall can be recommended in ${N.table2.total.recommended}`);
  expect(text).toContain(`in ${f(N.grid.recommended)} of ${f(N.grid.cases)} catalogue cases`);
  const open10 = N.largest_where_open['10'];
  expect(text).toContain(`DNV pressure containment requires the most wall in ${open10['DNV-ST-F101 pressure']} cases, ASME pressure in ${open10['ASME-B31.4 pressure']} and API propagation in ${open10['API-RP-1111 propagation']}`);
  expect(text).toContain(`API propagation requires the most wall in all ${N.largest_where_open['1500']['API-RP-1111 propagation']} cases`);
  expect(N.collapse_largest_cases).toBe(0);
  expect(N.examples.nps12_x80_30_10).toEqual({ governing: ['DNV-ST-F101 pressure'], wall: 12.807, lightest: [14.2748, 'SCH 60'] });
  expect(N.examples.nps12_b_30_10.wall).toBe(27.538);
  expect(N.examples.nps12_x42_5_500.lightest).toEqual([19.05, '']);
  expect(text).toContain('the next listed wall, 19.050 mm (no schedule name), is the lightest passing wall');
  expect(N.examples.nps12_x65_30_1500.wall).toBe(22.97);
  // The worked pipe's walls in the summary come from the table.
  const w = N.worked.required_mm;
  expect(doc.querySelector('.summary').textContent).toContain(`needs ${w[0].toFixed(3)} to ${w[3].toFixed(3)} mm of wall`);
  expect(doc.querySelector('.summary').textContent).toContain(`but ${w[2].toFixed(3)} mm under API RP 1111`);
  const firstAbove = N.worked.walls.find(([mm]) => mm > Math.max(w[0], w[1], w[3], w[4], w[6]));
  expect(firstAbove).toEqual([15.875, '']);
  expect(doc.querySelector('.summary').textContent).toContain('the 15.875 mm wall is the lightest listed wall');
  // Metadata.
  for (const sel of ['meta[name="description"]', 'meta[property="og:description"]', 'meta[name="twitter:description"]']) {
    expect(doc.querySelector(sel).content).toContain(`NPS ${N.nps_min} to ${N.nps_max}`);
  }
  expect(doc.title).toContain(`NPS ${N.nps_min} to ${N.nps_max}`);
  // Each grade file is small; the reader loads the index and one grade.
  expect(N.largest_grade_file_bytes).toBeLessThan(120000);
  expect(N.index_bytes).toBeLessThan(20000);
});

test('the article ends with Continual improvement before the references, and the word count is current', () => {
  const doc = new JSDOM(read(slug)).window.document;
  expect(doc.querySelector('#s11').textContent).toBe('Continual improvement');
  const node = [...doc.querySelectorAll('script[type="application/ld+json"]')]
    .flatMap(el => { const ld = JSON.parse(el.textContent); return [].concat(ld['@graph'] || ld); })
    .find(n => n.wordCount);
  const art = doc.querySelector('article').cloneNode(true);
  art.querySelectorAll('script, style, pre').forEach(el => el.remove());
  expect(Number(node.wordCount)).toBe(art.textContent.split(/\s+/).filter(Boolean).length);
  const ids = [...doc.querySelectorAll('[id]')].map(el => el.id);
  expect(ids.filter((id, i) => ids.indexOf(id) !== i)).toEqual([]);
});

// ---- exact calculation through the server, in process ---------------------

function localCaller() {
  const handle = createHandler({ env: {} });
  let calls = 0;
  const fetchImpl = async (url, init) => {
    calls += 1;
    expect(url).toBe('/api/mcp');
    const reply = handle({ method: 'POST', headers: { 'content-type': 'application/json' }, body: init.body });
    return { status: reply.status, json: async () => JSON.parse(reply.body) };
  };
  return { call: httpCaller(fetchImpl), count: () => calls };
}

const pipeFor = (grade, od, p, d) => ({ od_mm: od, grade, smys_mpa: index.grades[grade].smys_mpa,
  smts_mpa: index.grades[grade].smts_mpa, pressure_mpa: p, depth_m: d });

test('at listed sizes the live tools return the table walls to 0.00001 mm', async () => {
  for (const [grade, nps, p, d] of [['X65 (worked)', 12, 30, 1500], ['X52', 5, 15, 500], ['X70', 24, 12.04, 135.7]]) {
    const size = index.sizes.find(s => s.nps === nps);
    const answer = lookup(index, readJson(index.grades[grade].file), { grade, pressure_mpa: p, depth_m: d, nps });
    expect(answer.status).toBe('listed');
    const { call, count } = localCaller();
    const out = await exact(call, pipeFor(grade, size.od_mm, p, d), answer.required_mm);
    expect(out.not_covered.map(c => c.index)).toEqual([5]);
    const covered = out.results.flatMap(r => r.indices).sort((a, b) => a - b);
    expect(covered).toEqual([0, 1, 2, 3, 4, 6, 7, 8, 9, 10, 11]);
    for (const r of out.results) {
      expect([r.tool, r.error]).toEqual([r.tool, undefined]);
      expect([r.tool, r.converged]).toEqual([r.tool, true]);
      for (const i of r.indices) {
        expect([grade, nps, r.tool, i, Math.abs(r.wall_mm - answer.required_mm[i]) <= 1e-5]).toEqual([grade, nps, r.tool, i, true]);
      }
    }
    expect(count()).toBeLessThanOrEqual(20);
  }
});

test('between sizes the exact walls differ from the interpolated ones by less than 0.39%', async () => {
  const grade = 'X60';
  const answer = lookup(index, readJson(index.grades[grade].file), { grade, pressure_mpa: 22, depth_m: 800, od_mm: 300 });
  expect(answer.interpolated).toContain('diameter');
  const { call, count } = localCaller();
  const out = await exact(call, pipeFor(grade, 300, 22, 800), answer.required_mm);
  for (const r of out.results) {
    for (const i of r.indices) {
      const rel = Math.abs(r.wall_mm / answer.required_mm[i] - 1);
      expect([r.tool, i, rel < 0.0039]).toEqual([r.tool, i, true]);
    }
  }
  expect(count()).toBeLessThanOrEqual(30);
});

test('a refusal or a busy server is reported, not turned into a number', async () => {
  const busy = httpCaller(async () => ({ status: 429, json: async () => ({ error: { code: -32029, message: 'Too many', data: { retry_after_s: 12 } } }) }));
  const out = await exact(busy, pipeFor('X65', 323.85, 30, 1500), []);
  expect(out.results.every(r => r.error && r.wall_mm === undefined)).toBe(true);
  expect(out.results[0].error).toMatch(/busy \(rate limit\)\. Try again in 12 s\./);
  const text = prompt(pipeFor('X65', 300, 22, 800));
  expect(text).toMatch(/outside diameter 300 mm, grade X65 \(SMYS 450 MPa, SMTS 535 MPa\)/);
  expect(text).toMatch(/Say which checks no tool covers\./);
});
