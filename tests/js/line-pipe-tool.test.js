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
  expect($('catalogue').textContent).toMatch(/API RP 1111 needs the most wall, 23\.009 mm\. No listed wall can be recommended: 25\.400 mm/);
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

test('regenerating the worked example links plain citations and caption references', () => {
  const { block } = staticGen.current(fs.readFileSync(path.join(root, 'content', slug), 'utf8'));
  const plain = block.replace(/<a href="#[^"]+">([^<]+)<\/a>/g, '$1');
  const doc = new JSDOM(staticGen.staticBlock(plain)).window.document;
  const links = selector => [...doc.querySelectorAll(selector + ' a')].map(a => [a.textContent, a.hash]);
  expect(links('#lp-record-basis')).toEqual([['[12]', '#ref12'], ['13', '#ref13'], ['14', '#ref14']]);
  expect(links('figcaption')).toContainEqual(['Table 1', '#table1']);
});

test('following a link opens a collapsed section, including a nested calculation', async () => {
  const { window } = await page();
  const doc = window.document;
  for (const id of ['s5', 'appendix', 'python-checks']) {
    const target = doc.getElementById(id);
    expect(target.closest('details').open).toBe(false);
    doc.querySelector(`article a[href="#${id}"]`).click();
    expect(target.closest('details').open).toBe(true);
  }
  window.close();
});

test('a listed size answers with the lightest passing listed wall', async () => {
  const { $, type, choose, requested, window } = await page();
  await choose('grade', 'X65');
  await type('depth', '500');
  await type('pressure', '15');
  expect(requested).toEqual(['../assets/data/line-pipe-table-v1/index.json', '../assets/data/line-pipe-table-v1/x65.json']);
  expect($('mark').textContent).toBe('Listed size');
  expect($('catalogue').textContent).toMatch(/Governing check: buckle propagation under DNV-ST-F101, 14\.659 mm required\. Lightest listed wall that passes the pressure, collapse and propagation checks: 15\.875 mm \(no schedule name\)\./);
  expect($('walls').querySelector('.lp-lightest th').textContent).toBe('15.875');
  expect($('exact').hidden).toBe(true);
  await choose('size', '4');
  expect($('od').value).toBe('114.3');
  expect($('mark').textContent).toBe('Listed size');
  // A listed size between grid loads: required walls interpolated, wall checks exact.
  await type('pressure', '16');
  expect($('mark').textContent).toBe('Interpolated between grid loads at a listed size');
  expect($('exact').hidden).toBe(false);
  window.close();
});

test('an in-between size is marked, gives no listed walls and offers the exact calculation', async () => {
  const { $, type, window } = await page();
  await type('od', '300');
  expect($('size').value).toBe('other');
  expect($('mark').textContent).toBe('Interpolated between NPS 10 and NPS 12');
  expect($('catalogue').textContent).toMatch(/Listed walls are checked at table sizes only/);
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
    ['od', '-5', /Enter a number greater than 0 mm/], ['pressure', '', /Project design pressure is empty/], ['pressure', '3x', /Project design pressure: received "3x"/],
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
  expect($('catalogue').textContent).toMatch(/Lightest listed wall that passes the pressure, collapse and propagation checks: 14\.275 mm \(SCH 60\)/);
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
  expect($('catalogue').textContent).toMatch(/^For 323\.85 mm, X65 \(worked\), 30 MPa and 500 m: /);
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
  expect(doc.querySelectorAll('#lp-form input[inputmode="decimal"]')).toHaveLength(9);
  expect(doc.querySelectorAll('#lp-size option')).toHaveLength(N.sizes + 1);
  expect(html).not.toMatch(/Download all|line-pipe-walls-v2|download>/);
  expect(html).toMatch(/@media\(max-width:520px\)\{[^@]*?\.lp-picks\{grid-template-columns:1fr\}/);
  expect(html).toMatch(/focus-visible\{outline:3px/);
});

test('the summary leads straight to the public route, tool, decision and folded evidence', () => {
  const doc = new JSDOM(read(slug)).window.document;
  const art = doc.querySelector('article');
  expect(art.querySelector('h1').textContent).toBe('Subsea pipeline wall thickness');
  expect(art.querySelector('header').nextElementSibling.className).toBe('summary');
  const summary = art.querySelector('.summary p').textContent;
  expect(summary.split(/\s+/).length).toBeLessThanOrEqual(120);
  expect(summary).toMatch(/engineers.*wall.*rating/i);
  expect(art.querySelector('.summary + .ap-schematic').textContent).toMatch(/FA platform.*Mossel Bay/);
  expect(art.querySelectorAll('#can-do + ul > li')).toHaveLength(3);
  expect([...art.querySelectorAll('article > section > h2')].map(h => h.id)).toEqual(
    ['summary', 'can-do', 'tool-h', 'basis', 'project', 'effects', 'trust', 'limits', 's11', 'method', 'refs']);
  expect(art.querySelector('.ap-series [aria-current="page"]').textContent).toContain(doc.title);
  for (const id of ['table1','table2','table3','reproduce','s4','s5','s7','python-checks']) {
    expect(art.querySelector('#' + id).closest('details.ap-appendix')).not.toBeNull();
  }
  const folds = [...art.querySelectorAll('.ap-appendix')];
  folds.forEach((fold,i) => {
    expect(fold.open).toBe(false);
    expect(fold.firstElementChild.textContent).toMatch(new RegExp('^Appendix ' + String.fromCharCode(65 + i) + '\\. '));
  });
  art.querySelectorAll('details, script, style, pre, #lp-out, #lp-form, #refs, ol.refs').forEach(el => el.remove());
  expect(art.textContent.split(/\s+/).filter(Boolean).length).toBeLessThanOrEqual(700);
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
  const title = 'Subsea pipeline wall thickness';
  expect(doc.title).toBe(title);
  for (const sel of ['meta[property="og:title"]', 'meta[name="twitter:title"]']) expect(doc.querySelector(sel).content).toBe(title);
  const ld = [...doc.querySelectorAll('script[type="application/ld+json"]')].map(el => JSON.parse(el.textContent));
  expect(ld.find(x => x['@type'] === 'BlogPosting').headline).toBe(title);
  expect(ld.find(x => x['@type'] === 'BreadcrumbList').itemListElement.at(-1).name).toBe(title);
  const blog = new JSDOM(read('blog/index.html')).window.document;
  expect(blog.querySelector('a[href="pipeline-burst-pressure-api-rp-1111.html"]').textContent).toBe(title);
  // Each grade file is small; the reader loads the index and one grade.
  expect(N.largest_grade_file_bytes).toBeLessThan(120000);
  expect(N.index_bytes).toBeLessThan(20000);
});

test('references follow the folded appendices, and the word count is current', () => {
  const doc = new JSDOM(read(slug)).window.document;
  expect(doc.querySelector('article > section:last-child h2').textContent).toBe('References');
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
    expect(count()).toBe(6); // one call per check group from the table walls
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

test('use comes first, asks once more and clears stale output before the generic fallback', async () => {
  const { $, choose, type, window } = await page();
  expect($('form').querySelector('select, input').id).toBe('lp-use');
  expect($('use').labels[0].textContent).toContain('What is the line used for?');
  await choose('use', 'gas');
  await choose('use', 'unknown');
  expect($('out').hidden).toBe(true);
  expect($('retry').hidden).toBe(false);
  expect($('use').value).toBe('');
  await type('pressure', '10');
  expect($('out').hidden).toBe(true);
  await choose('use', 'unknown');
  expect($('out').hidden).toBe(false);
  expect($('retry').hidden).toBe(true);
  expect($('context').textContent).toMatch(/generic case.*omits.*service/i);
  expect($('pressure').value).toBe('30');
  expect($('decision').textContent).toContain('23.009 mm');
  expect($('map').querySelectorAll('[data-segment]')).toHaveLength(0);
  window.close();
});

test('service maps share axes, show only matching as-built records and keep missing data empty', async () => {
  const { $, choose, window } = await page();
  const controls = ['density', 'ca', 'safety', 'moment', 'tension', 'weight'];
  const axes = $('map').querySelector('[data-axes]')?.textContent;
  expect(axes).toContain('Water depth');
  const seen = new Set();
  for (const [use, count, product] of [
    ['production', 4, /^(BLKG|BLKO)$/], ['gas', 4, /^GAS$/], ['oil', 4, /^OIL$/],
    ['water', 4, /^H2O$/], ['lift', 5, /^(LIFT|INJ)$/], ['inner', 2, /^BLKO$/], ['carrier', 2, /^CSNG$/],
  ]) {
    await choose('use', use);
    expect($('map').querySelector('[data-axes]').textContent).toBe(axes);
    expect($('map').querySelectorAll('[data-segment]')).toHaveLength(count);
    expect($('observations').rows).toHaveLength(count);
    for (const row of $('observations').rows) {
      const [id, code, size, wall, grade, depth, maop] = [...row.cells].map(c => c.textContent);
      expect(seen.has(id)).toBe(false);
      seen.add(id);
      expect(code).toMatch(product);
      expect(size).toBeTruthy();
      const filed = { '19658': ['1.219 / 1.125 / 1.000', 'X65'], '19659': ['0.875 / 0.752', 'X65'] };
      expect([wall, grade]).toEqual(filed[id] || ['—', '—']);
      expect(Number(depth)).toBeGreaterThan(0);
      expect(Number(maop)).toBeGreaterThan(0);
      expect($('map').querySelector('[data-segment="' + id + '"]')).not.toBeNull();
    }
    for (const field of controls) expect($(field).labels[0].textContent).toMatch(/assumed/i);
    expect($('decision').textContent).toMatch(use === 'inner' ? /inner pipe/ : use === 'carrier' ? /carrier pipe/ : /single pipe/);
    expect($('req').rows).toHaveLength(4);
  }
  await choose('use', 'gas');
  const point = $('map').querySelector('[data-segment="19659"]');
  expect(point.querySelector('title').textContent).toMatch(/2263\.7 m.*25\.55 MPa/);
  expect($('observations').textContent).toContain('16653043');
  window.close();
});

test('a pipe-in-pipe component cannot inherit the other pipe’s loads or a single-pipe pass', async () => {
  const { $, choose, type, window } = await page();
  expect($('use')).not.toBeNull();
  await choose('use', 'inner');
  expect($('context').textContent).toMatch(/dry annulus/i);
  const inner = $('req').textContent;
  await type('depth', '500');
  expect($('req').textContent).toBe(inner);
  expect($('decision').textContent).toMatch(/pressure containment/);
  expect($('req').rows[0].cells[2].textContent).toBe('—');
  expect($('walls-box').hidden).toBe(true);
  expect($('answer').textContent).not.toMatch(/passes|recommended/i);
  await choose('use', 'carrier');
  expect($('context').textContent).toMatch(/annulus pressure/i);
  expect($('req').rows[0].cells[2].textContent).not.toBe('—');
  expect($('limits').textContent).toMatch(/no method.*coupled/i);
  expect($('walls-box').hidden).toBe(true);
  await choose('annulus', 'flooded');
  expect($('results').hidden).toBe(true);
  expect($('exact').hidden).toBe(true);
  expect($('answer').textContent).toMatch(/no method/i);
  window.close();
});

test('a rating shortfall, impossible load or bad assumption never leaves a recommendation', async () => {
  const { $, choose, type, window } = await page();
  expect($('rating')).not.toBeNull();
  await choose('use', 'water');
  await type('rating', '12');
  expect($('limits').textContent).toMatch(/exceeds.*12 MPa/);
  expect($('walls-box').hidden).toBe(true);
  expect($('map').querySelector('[data-rating]').getAttribute('data-rating')).toBe('12');
  await type('rating', '');
  await type('tension', '900000');
  expect($('decision').textContent).toMatch(/no solution/i);
  expect($('walls-box').hidden).toBe(true);
  await type('density', '-5');
  expect($('results').hidden).toBe(true);
  expect($('density').getAttribute('aria-invalid')).toBe('true');
  $('reset').click();
  await type('pressure', '30');
  expect($('use').value).toBe('generic');
  expect($('ca').value).toBe('0');
  expect($('walls-box').hidden).toBe(false);
  window.close();
});

test('the service screen uses the table, accounts for loss and keeps unavailable checks open', () => {
  const service = require('../../assets/js/line-pipe-service-v1.js');
  const grade = readJson('x65-worked.json');
  const query = { nps: 12, grade: grade.grade, pressure_mpa: 30, depth_m: 1500 };
  const calc = (extra = {}, q = {}) => service.screen(index, grade, { ...query, ...q },
    { ...service.presets.generic, ...extra });
  const base = calc();
  expect(base.values).toEqual(lookup(index, grade, query).required_mm);
  expect(base.open).toBe(true);
  expect(base.driver).toBe('propagation');
  const loss = calc({ ca: 3, arrestors: true });
  expect(loss.values[3]).toBeCloseTo(base.values[3] + 3 / 0.875, 6);
  expect(loss.values[0]).toBeCloseTo(base.values[0] + 3, 6);
  expect(loss.driver).toBe('pressure');
  expect(loss.values[2]).toBeNull();
  expect(calc({ arrestors: true }, { pressure_mpa: 5 }).driver).toBe('collapse');
  const high = calc({ safety: 'high' });
  expect(high.values[3]).toBeGreaterThan(base.values[3]);
  expect(high.values[4]).toBeGreaterThan(base.values[4]);
  expect(calc({ safety: 'high' }, { pressure_mpa: 50 }).values[3]).toBeNull();
  expect(calc({ safety: 'high' }, { pressure_mpa: 50 }).open).toBe(true);
});

test('installation stress and submerged mass floors agree with independent section calculations', () => {
  const service = require('../../assets/js/line-pipe-service-v1.js');
  const grade = readJson('x65-worked.json');
  const q = { nps: 12, grade: grade.grade, pressure_mpa: 5, depth_m: 10 };
  const calc = extra => service.screen(index, grade, q, { ...service.presets.generic, ...extra });
  const lay = calc({ tension: 500, moment: 300 });
  expect(lay.driver).toBe('installation');
  const d = 323.85;
  const bore = d - 2 * lay.wall;
  const area = Math.PI * (d ** 2 - bore ** 2) / 4;
  const z = Math.PI * (d ** 4 - bore ** 4) / (32 * d);
  expect(500000 / area + 300e6 / z).toBeCloseTo(0.6 * 448.16, 6);
  const bed = calc({ weight: 25, density: 80 });
  expect(bed.driver).toBe('weight');
  const fluid = (d - 2 * bed.wall) ** 2;
  expect(Math.PI / 4e6 * (7850 * (d ** 2 - fluid) + 80 * fluid - 1025 * d ** 2)).toBeCloseTo(25, 6);
  expect(calc({ weight: 25, density: 850 }).wall).toBeLessThan(bed.wall);
});

test('exact requests use the selected DNV class and exclude inapplicable propagation and sea loads', async () => {
  const pipe = { ...pipeFor('X65', 219.075, 30, 500), safety: 'high', component: 'inner', ca: 3 };
  const result = await exact(localCaller().call, pipe);
  expect(result.results.map(r => r.state)).toEqual(Array(4).fill('pressure'));
  const dnv = result.results.find(r => r.code === 'DNV-ST-F101');
  const p = 1.1 * 30 * 1.308 * 1.15;
  expect(dnv.wall_mm).toBeCloseTo(219.075 * p / (p + 4 * 0.96 * 450 / Math.sqrt(3)) / 0.875 + 3 / 0.875, 5);
  expect(prompt(pipe)).toMatch(/inner pipe.*high safety class.*3 mm/s);
  const arrest = await exact(localCaller().call, { ...pipe, component: undefined, arrestors: true });
  expect(arrest.results.some(r => r.state === 'propagation')).toBe(false);
  expect(arrest.results.some(r => r.state === 'collapse' && r.converged)).toBe(true);
});

test('the plot changes with the assumptions and a grid cell uses the same calculation as the answer', async () => {
  const { $, type, choose, window } = await page();
  expect($('map')).not.toBeNull();
  await choose('use', 'gas');
  expect($('decision').textContent).toContain('on-bottom weight');
  const old = $('map').innerHTML;
  await type('density', '900');
  expect($('decision').textContent).toContain('collapse');
  expect($('map').innerHTML).not.toBe(old);
  $('map').dispatchEvent(new window.KeyboardEvent('keydown', { key: 'ArrowRight' }));
  expect($('probe').textContent).toContain('622.9 m');
  const value = $('probe').textContent.match(/of (\d+\.\d+) mm/)[1];
  await type('depth', '622.9');
  expect($('decision').textContent).toContain(value + ' mm');
  await choose('arrestors', 'wall');
  expect($('decision').textContent).toContain('propagation');
  await type('pressure', '60');
  expect($('results').hidden).toBe(true);
  window.close();
});

test('the generic catalogue pressure limit comes from the lowest of the four independent pressure capacities', async () => {
  const { $, window } = await page();
  const row = [...$('walls').rows].find(r => r.cells[0].textContent === '12.700');
  // DNV pressure capacity on reduced t1 controls the worked wall.
  const t1 = 0.875 * 12.7;
  const p = 4 * t1 * 0.96 * 448.16 / (Math.sqrt(3) * (323.85 - t1) * 1.138 * 1.15 * 1.1);
  expect(row.querySelector('[data-capacity]')?.textContent).toBe(p.toFixed(3));
  window.close();
});

test('the service summary names the drivers computed for all eight worked cases', () => {
  const doc = new JSDOM(read(slug)).window.document;
  const rows = [...doc.querySelectorAll('#lp-cases tr')].map(r => r.textContent);
  expect(rows).toHaveLength(8);
  for (const [i, driver] of ['propagation', 'propagation', 'weight', 'collapse', 'pressure',
    'bending', 'pressure', 'propagation'].entries()) {
    expect(rows[i]).toContain(driver);
  }
  expect(rows[0]).toContain('23.009');
  expect(rows[2]).toContain('18.390');
  expect(rows[6]).toContain('inner pipe');
  expect(rows[7]).toContain('carrier pipe');
});

test('an extra section requirement can take an otherwise valid propagation wall out of range', () => {
  const { screen, presets } = require('../../assets/js/line-pipe-service-v1.js');
  const grade = readJson('x65-worked.json');
  const q = { nps: 12, grade: grade.grade, pressure_mpa: 15, depth_m: 500 };
  const loaded = screen(index, grade, q, { ...presets.generic, weight: 105 });
  expect(loaded.values[5]).not.toBeNull();
  expect(loaded.driver).toBe('weight');
  expect(loaded.wall).toBeGreaterThan(323.85 / 15);
  expect(loaded.open).toBe(true);
});

test('a loss reserve that leaves no viable pressure wall cannot yield a zero or crash the map', () => {
  const { screen, presets } = require('../../assets/js/line-pipe-service-v1.js');
  const grade = readJson('x65.json');
  for (const preset of [presets.inner, presets.generic]) {
    const out = screen(index, grade, { nps: 2, grade: 'X65', pressure_mpa: 30, depth_m: 1500 },
      { ...preset, ca: 30 });
    expect(out.wall).toBeNull();
    expect(out.open).toBe(true);
  }
});

test('selecting coincident BSEE points reads both records without changing the design loads', async () => {
  const { $, window, choose } = await page();
  await choose('use', 'inner');
  const before = $('decision').textContent;
  $('map').querySelector('[data-segment="18295"]').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  expect($('probe').textContent).toMatch(/18295.*18735.*MAOP.*13750 psi/);
  expect($('pressure').value).toBe('30');
  expect($('decision').textContent).toEqual(before);
  window.close();
});

test('a missing BSEE overlay leaves the independent calculation usable without stale points', async () => {
  const { $, window, choose } = await page();
  const fetch = window.fetch;
  window.fetch = url => url.includes('line-pipe-bsee') ? Promise.resolve({ ok: false, status: 503 }) : fetch(url);
  await choose('use', 'oil');
  expect($('results').hidden).toBe(false);
  expect($('decision').textContent).toContain('collapse');
  expect($('sample').hidden).toBe(true);
  expect($('load').textContent).toMatch(/BSEE.*unavailable/);
  window.close();
});

test('the range follows the four pressure checks and clears with the appendix on incomplete inputs', async () => {
  const { $, type, choose, window } = await page();
  const doc = window.document;
  expect($('pressure-label').textContent).toBe('Project design pressure (MPa)');
  expect($('key').textContent).toContain('Project design pressure');
  expect($('map').querySelector('[data-axes]').textContent).toContain('Project design pressure');
  expect(doc.querySelector('#basis + ol').textContent).toMatch(/region.*regulator.*DNV.*BV.*ABS.*client/is);
  const range = $('range');
  expect(range.querySelector('.ap-range').textContent).toMatch(/14\.622–15\.417 mm.*Median 15\.055 mm/s);
  for (const use of ['gas','inner','carrier','generic']) {
    await choose('use', use);
    expect($('pressure-label').textContent).toContain('Project design pressure');
    const values = [...$('req').rows].map(r => +r.cells[1].textContent).sort((a,b) => a-b);
    const row = range.querySelector('[data-ap-tip]');
    expect(row.textContent).toContain('Median ' + ((values[1]+values[2])/2).toFixed(3) + ' mm');
    const position = ((values[1] + values[2]) / 2 - values[0]) / (values[3] - values[0]);
    expect(parseFloat(row.querySelector('.ap-track b').style.left)/100).toBeCloseTo(position, 2);
    for (const tr of $('req').rows) expect(row.textContent).toContain(tr.cells[0].textContent + ' ' + tr.cells[1].textContent);
  }
  await type('pressure','60');
  expect(range.hidden).toBe(true);
  expect($('details').hidden).toBe(true);
  await type('pressure','30');
  expect(range.hidden).toBe(false);
  expect($('details').hidden).toBe(false);
  await choose('safety','high');
  await type('pressure','50');
  expect($('req').rows[1].cells[1].textContent).toBe('—');
  expect(range.hidden).toBe(true);
  expect($('details').hidden).toBe(false);
  window.close();
});

test('PetroSA published inputs load both lines and each code maximum agrees with a direct check', async () => {
  const { $, window } = await page();
  const doc = window.document;
  expect(doc.querySelector('#ref17 a')?.hostname).toBe('www.etenders.gov.za');
  const route = doc.querySelector('.ap-schematic');
  expect(route.querySelectorAll('[data-ap-tip]')).toHaveLength(4);
  for (const [id, nps, grade, bar, installed] of [['gas', 18, 'X42', 93.1, '14.3'], ['condensate', 8, 'X65', 128, '9.5']]) {
    const row = doc.querySelector('#fa-' + id);
    expect(row.cells[1].textContent).toBe(installed);
    expect(route.textContent).toContain(nps + ' in ' + grade);
    expect(route.textContent).toContain(bar.toFixed(1) + ' bar');
    row.querySelector('button').click();
    for (let i = 0; i < 6; i++) await new Promise(resolve => setImmediate(resolve));
    expect([+$('size').value, $('grade').value, +$('depth').value]).toEqual([nps, grade, 90]);
    expect(+$('pressure').value).toBeCloseTo(bar / 10, 8);
    expect($('decision').textContent).toContain('on-bottom weight');
    expect($('decision').textContent).toContain('buckle propagation');
    expect($('decision').textContent).toContain(row.cells[3].textContent + ' mm');
    expect($('mark').textContent).toMatch(/^Interpolated/);
    expect($('exact').hidden).toBe(false);
    const pipe = pipeFor(grade, +$('od').value, bar / 10, 90);
    const walls = lookup(index, readJson(index.grades[grade].file), { nps, grade, pressure_mpa: bar / 10, depth_m: 90 }).required_mm;
    const out = await exact(localCaller().call, pipe, walls);
    const direct = [];
    for (const result of out.results) {
      expect(result.converged).toBe(true);
      for (const i of result.indices) direct[i] = result.wall_mm;
    }
    direct[5] = pipe.od_mm * (1025*9.81*90/1e6 * 1.14*1.15/(35*0.96*pipe.smys_mpa)) ** 0.4;
    expect(pipe.od_mm/direct[5]).toBeGreaterThan(15);
    expect(pipe.od_mm/direct[5]).toBeLessThan(45);
    for (let j = 0; j < 12; j++) expect(Math.abs(direct[j] - walls[j])).toBeLessThan(0.001);
    const detail = doc.querySelector('#fa-checks').rows;
    for (const [i, offset] of [0, 3, 6, 9].entries()) {
      const printRow = detail[(id === 'gas' ? 0 : 3) + Math.min(i, 2)];
      expect([...printRow.cells].slice(2).map(td => td.textContent.replace('*', '')))
        .toEqual(walls.slice(offset, offset + 3).map(t => t.toFixed(3)));
      const largest = Math.max(...direct.slice(offset, offset + 3));
      expect(largest).toBe(direct[offset + 2]);
      expect(row.cells[i + 2].textContent.replace('*', '')).toBe(largest.toFixed(3));
      expect($('req').rows[i].cells[3].textContent.replace('*', '')).toBe(largest.toFixed(3));
    }
  }
  window.close();
});

test('the differences schematic quantifies the example and separates jumper evidence', () => {
  const doc = new JSDOM(read(slug)).window.document;
  const fig = doc.querySelector('#effects + .ap-schematic');
  expect(fig).not.toBeNull();
  // Differences are computed before rounding each displayed wall.
  const grade = 'X65 (worked)';
  const w = lookup(index, readJson(index.grades[grade].file),
    { grade, nps: 12, pressure_mpa: 30, depth_m: 1500 }).required_mm;
  const effect = [...fig.querySelectorAll('li')].map(el => el.textContent);
  expect(effect).toHaveLength(6);
  const p = 30 * 1.138 * 1.15;
  const nominal = 323.85 * p / (p + 4 * 0.96 * 448.16 / Math.sqrt(3)) / 0.875;
  for (const [i, value] of [w[3] - w[0], w[4] - w[1], w[2], w[3] - nominal, 1 / 0.875, w[3] * 0.875].entries()) {
    expect(effect[i]).toContain(value.toFixed(3));
  }
  expect(fig.textContent).toMatch(/DNV.*out of range/);
  for (const type of ['rigid','flexible']) {
    expect(doc.querySelector('#jumpers a[href$="/data/' + type + '_jumpers"]')).not.toBeNull();
    expect(doc.querySelector('#ref18 a[href$="/data/' + type + '_jumpers/sources.yml"]')).not.toBeNull();
  }
});

test('source statements match the cited records: one Orcina example, zero contents pressure, refinery offline', () => {
  const doc = new JSDOM(read(slug)).window.document;
  const jumpers = doc.querySelector('#jumpers').textContent;
  expect(jumpers).toContain('five lines of one Orcina example');
  expect(jumpers).toMatch(/contents pressure is zero, so it gives no design pressure/);
  expect(jumpers).not.toMatch(/five Orcina examples/);
  const route = doc.querySelector('.summary + .ap-schematic');
  expect(route.textContent).not.toMatch(/lines feed/);
  expect(route.textContent).toMatch(/built to carry gas and condensate to the Mossel Bay refinery/);
  expect(route.textContent).toMatch(/PetroSA reported production suspended from 2020\./);
  const note = [...doc.querySelectorAll("p.note")].find(p => p.querySelector('a[href="#ref17"]'));
  expect(note.textContent).toMatch(/wall thickness of each line and reports production suspended from 2020 \[17\]/);
  expect(note.textContent).not.toMatch(/nominal installed/);
  expect(doc.querySelector('#fa-basis').textContent).toMatch(/suspended production in 2020 for lack of feedstock, and the refinery is offline/);
  expect(doc.querySelector('#ref17').textContent).toMatch(/pages 1, 6 and 7/);
});

test('the catalogue names the three checks it applies and the BSEE file is versioned', () => {
  const src = fs.readFileSync(path.join(root, 'assets/js/line-pipe-tool-v1.js'), 'utf8');
  expect(src).not.toMatch(/passes every check/);
  expect(src).toContain("get('../assets/data/line-pipe-bsee-v1.json')");
  expect(fs.existsSync(path.join(root, 'assets/data/line-pipe-bsee-v1.json'))).toBe(true);
  const text = new JSDOM(read(slug)).window.document.querySelector('article').textContent;
  expect(text).not.toMatch(/originally took/);
  expect(text).toMatch(/14\.622 to 15\.417 mm of wall[^.]*original example strengths/);
});
