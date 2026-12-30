// AI data centers series: format limits per part, working cross links, and infographics
// that are the generator's output from the published inputs.
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const root = path.join(__dirname, '..', '..');
const blog = path.join(root, 'content/blog');
const PARTS = [
  'ai-data-center-megaproject-cost-and-constraints.html',
  'ai-data-center-cost-per-gigawatt.html',
  'ai-data-center-power-and-long-lead-equipment.html',
  'ai-data-center-campus-map-stages-and-sponsors.html',
  'ai-data-center-announcement-cost-check.html',
];
const APPENDICES = [
  'ai-data-center-appendix-a-cost-method-sources.html',
  'ai-data-center-appendix-b-campus-tables.html',
];
const source = file => fs.readFileSync(path.join(blog, file), 'utf8');
const docs = new Map([...PARTS, ...APPENDICES].map(f => [f, new JSDOM(source(f)).window.document]));

// Story text only: figures, tables, reference marks, masthead, road map, closing improvement section and sign-off do not count.
function storyWords(doc) {
  const article = doc.querySelector('article').cloneNode(true);
  article.querySelectorAll('header, .tagline, figure, table, #next, #deeper, section[aria-labelledby="improve"], .signoff, .follow, a[href*="#ref-"]')
    .forEach(node => node.remove());
  return article.textContent.split(/\s+/).filter(word => /\w/.test(word)).length;
}

test.each(PARTS.map((file, i) => [file, i + 1]))('%s keeps to the format', (file, part) => {
  const doc = docs.get(file);
  const [min, max] = part === 1 ? [400, 700] : [500, 900];
  const count = storyWords(doc);
  expect(count).toBeGreaterThanOrEqual(min);
  expect(count).toBeLessThanOrEqual(max);
  expect(doc.querySelectorAll('figure').length).toBeLessThanOrEqual(3);
  expect(doc.querySelectorAll('table').length).toBeLessThanOrEqual(1);
  const opener = doc.querySelector('.tagline + p.answer + figure.infographic');
  expect(opener).not.toBeNull();
  for (const other of [...PARTS.filter(p => p !== file), ...APPENDICES]) {
    expect({ other, linked: !!doc.querySelector(`#next a[href="${other}"], #deeper a[href="${other}"]`) })
      .toEqual({ other, linked: true });
  }
});

test.each([...PARTS, ...APPENDICES])('%s closes with three to five lines on continual improvement', file => {
  const section = docs.get(file).querySelector('#deeper + section[aria-labelledby="improve"]');
  expect(section.querySelector('h2').textContent).toBe('Continual improvement');
  const lines = section.querySelectorAll('li').length;
  expect(lines).toBeGreaterThanOrEqual(3);
  expect(lines).toBeLessThanOrEqual(5);
  expect(section.querySelector('a[href="mailto:support@aceengineer.com"]')).not.toBeNull();
});

test('every relative link and anchor in the series resolves', () => {
  for (const [file, doc] of docs) {
    for (const a of doc.querySelectorAll('article a[href]')) {
      const href = a.getAttribute('href');
      if (/^(https?|mailto):/.test(href)) continue;
      const [target, anchor] = href.split('#');
      const to = docs.get(target || file);
      expect({ file, href, ok: !!to && (!anchor || !!to.getElementById(anchor)) }).toEqual({ file, href, ok: true });
    }
  }
});

test('the source list keeps all 119 references', () => {
  expect(docs.get(APPENDICES[0]).querySelectorAll('#references li[id^="ref-"]')).toHaveLength(119);
});

test('inline infographics match the generated files', () => {
  PARTS.forEach((file, i) => {
    const inline = source(file).match(/<!-- infographic:start -->\n([\s\S]*?)<!-- infographic:end -->/);
    const svg = fs.readFileSync(path.join(root, `assets/articles/ai-data-centers/part-${i + 1}.svg`), 'utf8');
    expect(inline[1]).toBe(svg);
  });
});

test('headline numbers agree with the cost tool and campus table inputs', () => {
  const d = JSON.parse(fs.readFileSync(path.join(root, 'scripts/articles/ai_data_center_inputs.json'), 'utf8'));
  const gw = key => d.stages[key].mw / 1000;
  const total = Object.keys(d.stages).reduce((sum, key) => sum + gw(key), 0);
  const lead = docs.get(PARTS[0]).querySelector('article').textContent;
  expect(lead).toContain(`USD ${d.bottom_up_usd_bn.central.base} billion`);
  expect(lead).toContain(`about ${Math.round(total)} GW`);
  expect(lead).toContain(`Only ${Math.round(gw('building') + gw('running'))} GW`);
  expect(docs.get(PARTS[4]).querySelector('article').textContent)
    .toContain(`USD ${d.reference_class.median.toFixed(1)} million per MW`);
});

test('campus text agrees with the campus figures', () => {
  const campuses = JSON.parse(fs.readFileSync(path.join(root, 'scripts/articles/ai_data_center_campuses.json'), 'utf8'));
  const d = JSON.parse(fs.readFileSync(path.join(root, 'scripts/articles/ai_data_center_inputs.json'), 'utf8'));
  const sized = campuses.filter(c => c.mw);
  const gw = rows => rows.reduce((sum, c) => sum + c.mw, 0) / 1000;
  const stage = name => campuses.filter(c => c.stage === name);
  const compared = campuses.filter(c => c.cost_label);
  expect(gw(sized)).toBeCloseTo(Object.values(d.stages).reduce((sum, s) => sum + s.mw, 0) / 1000, 6);
  const map = docs.get(PARTS[3]).querySelector('article').textContent;
  const itLoad = sized.filter(c => c.basis === 'IT');
  expect(map).toContain(`${stage('pre_fid').length} of the ${campuses.length} campuses`);
  expect(map).toContain(`Only ${itLoad.length} campuses give IT load, and those add up to ${gw(itLoad).toFixed(1)} GW`);
  const check = docs.get(PARTS[4]).querySelector('article').textContent;
  expect(compared).toHaveLength(d.reference_class.n);
  expect(check).toContain(`runs from ${d.reference_class.p25.toFixed(1)} to ${d.reference_class.p75.toFixed(1)}`);
  expect(check).toContain(`only ${compared.filter(c => c.basis === 'IT').length} state IT load. `
    + `Another ${compared.filter(c => c.basis === 'facility').length} give facility demand or supply. `
    + `For ${compared.filter(c => c.basis === 'unspecified').length} the basis is not established`);
  const tables = docs.get(APPENDICES[1]).querySelector('article').textContent;
  expect(tables).toContain(`The ${sized.length} that state a capacity add up to about ${Math.round(gw(sized))} GW`);
  expect(tables).toContain(`${gw(stage('under_construction').filter(c => c.mw)).toFixed(1)} GW is under construction`);
});

test('live pages carry a dated update, no draft marks, and both samples trace to the 20 December source rows', () => {
  for (const file of [PARTS[0], PARTS[3], PARTS[4], ...APPENDICES]) {
    expect(docs.get(file).querySelector('article header').textContent).toContain('Updated 20 December 2026.');
  }
  for (const file of [...PARTS, ...APPENDICES]) {
    expect(docs.get(file).querySelector('article').textContent).not.toMatch(/draft/i);
  }
  const base = 'https://github.com/vamseeachanta/worldenergydata/blob/2d20e15c9fa73fa907bbecab5934bfc7f36cf35b/'
    + 'data/modules/cost/curated/megaprojects_data_center_campuses';
  const costs = [...docs.get(APPENDICES[0]).querySelectorAll('#table-a7a tbody tr')];
  const sites = [...docs.get(APPENDICES[1]).querySelectorAll('#table-b6 tbody tr')];
  expect(sites).toHaveLength(104);
  expect(new Set(sites.map(r => r.querySelector('th a').href)).size).toBe(104);
  const loads = sites.filter(r => r.cells[2].textContent === 'IT load');
  expect(loads).toHaveLength(27);
  expect(loads.reduce((sum, r) => sum + Number(r.cells[1].textContent.replaceAll(',', '')), 0)).toBe(32816);
  expect(costs).toHaveLength(19);
  const it = costs.filter(r => r.cells[4].textContent === 'IT load');
  expect(it).toHaveLength(7);
  // Independently read from the campus CSV and source register, including the corrected building scope.
  for (const [row, line, budget, mw, rate] of [
    [costs[9], 5, 102, 345, '11.57'], [it[3], 21, 289, 359, '15.00'], [costs[17], 75, 352, 351, '44.00'],
  ]) {
    expect([...row.querySelectorAll('a')].map(a => a.href)).toEqual([
      `${base}.csv?plain=1#L${line}`, `${base}_sources.csv?plain=1#L${budget}`, `${base}_sources.csv?plain=1#L${mw}`,
    ]);
    expect(row.cells[5].textContent).toBe(rate);
  }
  expect(docs.get(PARTS[4]).querySelector('.answer').textContent).toContain('USD 15.0 million per MW');
  const estimate = docs.get(APPENDICES[0]).querySelector('#table-a7 tbody tr:last-child');
  expect([...estimate.cells].slice(1, 4).map(c => c.textContent)).toEqual(['30.0', '41.6', '55.8']);
});

test('stage counts, capacity and basis agree with the 20 December register', () => {
  const doc = docs.get(APPENDICES[1]);
  const stages = [...doc.querySelectorAll('#table-b1 tbody tr')];
  expect(stages.map(r => [r.cells[2].textContent, r.cells[3].textContent])).toEqual([
    ['38 (29)', '86.8 GW'], ['8 (6)', '20.5 GW'], ['40 (34)', '31.0 GW'], ['12 (11)', '10.0 GW'], ['6 (5)', '3.0 GW'],
  ]);
  const rows = [...doc.querySelectorAll('#table-b6 tbody tr')];
  const count = basis => rows.filter(r => r.cells[2].textContent === basis).length;
  expect(count('facility or grid supply')).toBe(23);
  expect(count('power generation')).toBe(9);
  expect(count('basis not established')).toBe(26);
  expect(rows.filter(r => r.cells[1].textContent === 'not established')).toHaveLength(19);
  for (const row of doc.querySelectorAll('#table-b2 tbody tr, #table-b4 tbody tr, #table-b5 tbody tr')) {
    const entry = doc.getElementById(row.querySelector('th a').hash.slice(1));
    const capacity = row.cells[row.closest('table').id === 'table-b2' ? 4 : 2].textContent;
    const [mw, basis] = [entry.cells[1].textContent, entry.cells[2].textContent];
    const label = { 'facility or grid supply': 'facility or grid', 'IT load': 'IT' }[basis] || basis;
    expect(capacity).toBe(mw === 'not established' ? mw : `${mw} (${label})`);
  }
});

test('NPV and IRR figures match the generated files and the text matches the model', () => {
  const e = JSON.parse(fs.readFileSync(path.join(root, 'scripts/articles/ai_data_center_economics.json'), 'utf8'));
  for (const [name, file, svg] of [
    ['economics', PARTS[0], 'part-1-economics'],
    ['npv', APPENDICES[0], 'appendix-a-npv'],
    ['irr', APPENDICES[0], 'appendix-a-irr'],
  ]) {
    const inline = source(file).match(new RegExp(`<!-- slot:${name}:start -->\\n([\\s\\S]*?)<!-- slot:${name}:end -->`));
    expect(inline[1]).toBe(fs.readFileSync(path.join(root, `assets/articles/ai-data-centers/${svg}.svg`), 'utf8'));
  }
  const pct = value => `${(100 * value).toFixed(1)} %`;
  const signed = value => `${value < 0 ? '\u2212' : ''}${Math.abs(value).toFixed(1)}`;
  const lead = docs.get(PARTS[0]).querySelector('article').textContent;
  const need = e.breakeven_revenue_mm_per_mw_year['8%'].toFixed(1);
  expect(lead).toContain(`about ${pct(e.base.irr)} a year`);
  expect(lead).toContain(`It would need USD ${need} million`);
  expect(lead).toContain(`returns ${pct(e.lng_terminal.irr)}`);
  const appendix = docs.get(APPENDICES[0]);
  const npv = ['8%', '10%', '12%'].map(rate => Math.abs(e.base.npv_usd_bn[rate]).toFixed(1));
  expect(appendix.getElementById('economics').textContent)
    .toContain(`minus USD ${npv[0]}, ${npv[1]} and ${npv[2]} billion at 8, 10 and 12 %`);
  const rows = [...appendix.querySelectorAll('#table-a12 tbody tr')].map(r => [...r.cells].map(c => c.textContent));
  [e.base, e.late_2026_prices, e.landlord, e.lng_terminal].forEach((result, i) => {
    expect(rows[i].slice(1, 3)).toEqual([signed(result.npv_usd_bn['8%']), pct(result.irr)]);
  });
});

test('the January LinkedIn pack carries the headline numbers and word counts of the pages it links to', () => {
  const d = JSON.parse(fs.readFileSync(path.join(root, 'scripts/articles/ai_data_center_inputs.json'), 'utf8'));
  const pack = path.join(root, '.planning/dhc1/packages/jan27-F-DC');
  const post = n => fs.readFileSync(path.join(pack, `part-${n}-post.txt`), 'utf8');
  const gw = key => d.stages[key].mw / 1000;
  const total = Math.round(Object.keys(d.stages).reduce((sum, key) => sum + gw(key), 0));
  const live = Math.round(gw('building') + gw('running'));
  expect(post(1)).toContain(`about ${total} GW. Only ${live} GW is under construction or running.`);
  expect(post(4)).toMatch(new RegExp(`^${total} GW of AI campuses`));
  expect(post(4)).toContain(`So ${live} GW, about a quarter,`);
  for (const [label, key] of [['Running, at least in part', 'running'], ['Under construction', 'building'],
    ['Committed, not yet building', 'sanctioned'], ['Announced or proposed only', 'pre_fid'], ['Paused or cancelled', 'stopped']]) {
    expect(post(4)).toContain(`- ${label}: ${gw(key).toFixed(1)} GW`);
  }
  const rc = d.reference_class;
  expect(post(5)).toContain(`median is USD ${rc.median.toFixed(1)} million per MW, and the middle half runs from `
    + `${rc.p25.toFixed(1)} to ${rc.p75.toFixed(1)}`);
  expect(post(5)).toContain(`Only ${d.reference_class_it.n} of the ${rc.n} campuses state IT load, `
    + `and their median is USD ${d.reference_class_it.median.toFixed(1)} million per MW.`);
  const table = fs.readFileSync(path.join(pack, 'package.md'), 'utf8');
  PARTS.forEach((file, i) => {
    if (![0, 3, 4].includes(i)) return;
    const declared = Number(source(file).match(/"wordCount": "(\d+)"/)[1]);
    expect(storyWords(docs.get(file))).toBe(declared);
    expect(table).toMatch(new RegExp(`^\\| ${i + 1} \\| [^|]+ \\| ${declared} \\|`, 'm'));
  });
});

test('claims no source confirms are marked: the Google Visakhapatnam IT load and the Keystone lease', () => {
  const tables = docs.get(APPENDICES[1]);
  const changes = tables.querySelector('#changes + p').textContent;
  expect(changes).toContain('Google Visakhapatnam (1,000 MW, assumed: AdaniConneX, Google\'s partner there, '
    + 'gives a potential 1 GW IT-load campus in Visakhapatnam without naming the hub)');
  // Every page that names Google Visakhapatnam as the middle IT-load campus points back to the assumption.
  for (const doc of [docs.get(PARTS[4]), docs.get(APPENDICES[0])]) {
    const para = [...doc.querySelectorAll('article p')].find(p => p.querySelector('a[href$="#cost-google_visakhapatnam_ai_hub"]'));
    expect(para.textContent).toMatch(/Google Visakhapatnam \(assumed, see Appendix B\)/);
    expect(para.querySelector('a[href="ai-data-center-appendix-b-campus-tables.html#changes"]')).not.toBeNull();
  }
  const post = fs.readFileSync(path.join(root, '.planning/dhc1/packages/jan27-F-DC/part-5-post.txt'), 'utf8');
  expect(post).toContain('For one of the seven, Google Visakhapatnam, the IT load is assumed.');
  // The Keystone site sheet claims a lease; the row records the claim and why it is not counted.
  const keystone = [...tables.querySelectorAll('#table-b5 tbody tr')]
    .find(r => r.querySelector('th a').hash === '#campus-tecfusions_keystone_connect_pa');
  expect(keystone.cells[4].textContent).toBe('Site acquired Jan 2025; the developer\'s site sheet claims 1 GW leased, '
    + 'with no tenant, term or financing named; not counted as a commitment');
});
