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

// Story text only: figures, tables, reference marks, masthead, road map, closing improvement section, sign-off,
// lettered appendix folds and the reference list do not count.
function storyWords(doc) {
  const article = doc.querySelector('article').cloneNode(true);
  article.querySelectorAll('header, .tagline, figure, table, #next, #deeper, section[aria-labelledby="improve"], .signoff, .follow, a[href*="#ref-"], #appendices, #references')
    .forEach(node => node.remove());
  return article.textContent.split(/\s+/).filter(word => /\w/.test(word)).length;
}

test.each(PARTS.map((file, i) => [file, i + 1]))('%s keeps to the format', (file, part) => {
  const doc = docs.get(file);
  const [min, max] = part === 1 ? [400, 700] : [500, 900];
  const count = storyWords(doc);
  expect(count).toBeGreaterThanOrEqual(min);
  expect(count).toBeLessThanOrEqual(max);
  // Long tables go to the lettered appendix folds; the limits apply to the main text.
  const main = selector => [...doc.querySelectorAll(selector)].filter(node => !node.closest('#appendices'));
  expect(main('figure').length).toBeLessThanOrEqual(3);
  expect(main('table').length).toBeLessThanOrEqual(1);
  const opener = doc.querySelector('.tagline + p.answer + figure.infographic');
  expect(opener).not.toBeNull();
  // The road map is the shared series map (docs/article-parts.md): its JSON rows carry the part links.
  const series = JSON.parse(doc.querySelector('#next script[data-article-part="series"]').textContent);
  expect(series.rows.filter(r => r.current).map(r => r.label)).toHaveLength(1);
  const mapped = series.rows.filter(r => r.href).map(r => r.href.replace(/^\/blog\//, ''));
  for (const other of [...PARTS.filter(p => p !== file), ...APPENDICES]) {
    expect({ other, linked: mapped.includes(other) || !!doc.querySelector(`#next a[href="${other}"], #deeper a[href="${other}"]`) })
      .toEqual({ other, linked: true });
  }
});

test.each(PARTS)('%s closes with three to five lines on continual improvement', file => {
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
      // The build gives each lettered appendix part its anchor (docs/article-parts.md).
      const letters = to ? [...to.querySelectorAll('script[data-article-part="appendix"]')]
        .map(s => `appendix-${JSON.parse(s.textContent).letter.toLowerCase()}`) : [];
      const found = !anchor || !!to.getElementById(anchor) || letters.includes(anchor);
      expect({ file, href, ok: !!to && found }).toEqual({ file, href, ok: true });
    }
  }
});

test('the source list keeps all 119 references', () => {
  expect(docs.get(APPENDICES[0]).querySelectorAll('#references li[id^="ref-"]')).toHaveLength(119);
});

// Parts rewritten to the article standard of 1 Jan 2027 open with the shared range part, checked below.
const SHARED_OPENER = ['ai-data-center-power-and-long-lead-equipment.html'];

test('inline infographics match the generated files', () => {
  PARTS.forEach((file, i) => {
    if (SHARED_OPENER.includes(file)) return;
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
  expect(check).toContain(`only ${compared.filter(c => c.basis === 'IT').length} state IT load; `
    + `${compared.filter(c => c.basis === 'unspecified').length} give no basis`);
  const tables = docs.get(APPENDICES[1]).querySelector('article').textContent;
  expect(tables).toContain(`The ${sized.length} that state a capacity add up to about ${Math.round(gw(sized))} GW`);
  expect(tables).toContain(`${gw(stage('under_construction').filter(c => c.mw)).toFixed(1)} GW is under construction`);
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

test('the LNG comparisons use the owner estimate and the same median as the LNG series', () => {
  const appendix = docs.get(APPENDICES[0]);
  const comparison = appendix.getElementById('lng-box').textContent;
  expect(comparison).toContain('USD 18.0 billion including financing costs');
  expect(comparison).toContain('1.7 to 3.6 terminals');
  const lng = JSON.parse(fs.readFileSync(path.join(root,
    'assets/articles/lng-export-terminals-megaproject-cost-and-constraints/data/lng_export_economics.json'), 'utf8'));
  const campus = JSON.parse(fs.readFileSync(path.join(root, 'scripts/articles/ai_data_center_economics.json'), 'utf8'));
  expect(campus.inputs.lng_capex_mm).toBe(lng.inputs.plant.capex_usd.value / 1e6);
  expect(appendix.getElementById('table-a12').textContent)
    .toContain(`USD ${(campus.inputs.lng_capex_mm / 1000).toFixed(1)} billion`);
});

test('part 3 keeps the generator lead times in the shared range bars, with its sources local', () => {
  const doc = docs.get('ai-data-center-power-and-long-lead-equipment.html');
  const py = fs.readFileSync(path.join(root, 'scripts/articles/ai_data_center_infographics.py'), 'utf8');
  const block = py.match(/LEAD_TIMES = \[([\s\S]*?)\n\]/)[1];
  const expected = [...block.matchAll(/\("([^"]+)", (\d+), (\d+),/g)].map(m => [Number(m[2]), Number(m[3])]);
  const opener = JSON.parse(doc.querySelector('#figure-1 script[data-article-part="range"]').textContent);
  expect(opener.unit).toBe('weeks');
  expect(opener.rows.map(r => [r.low, r.high])).toEqual(expected);
  // Where only a range or a band is published, the ring sits at its midpoint; switchgear takes the middle of 44, 46 and 48.
  expect(opener.rows.map(r => r.median)).toEqual([78, 156, 143, 128, 46, 34, 32]);
  expect(doc.querySelector('p.answer').textContent.split(/\s+/).filter(w => /\w/.test(w)).length).toBeLessThanOrEqual(120);
  expect([...doc.querySelectorAll('details.ap-appendix script[data-article-part="appendix"]')]
    .map(s => JSON.parse(s.textContent).letter)).toEqual(['A', 'B']);
  const cited = new Set([...doc.querySelectorAll('article a[href^="#ref-"]')].map(a => a.getAttribute('href').slice(1)));
  expect([...doc.querySelectorAll('#references li[id^="ref-"]')].map(li => li.id).sort()).toEqual([...cited].sort());
  for (const a of doc.querySelectorAll('#references a[href^="http"]')) {
    const id = a.closest('li').id;
    expect(docs.get(APPENDICES[0]).getElementById(id).innerHTML).toContain(a.getAttribute('href'));
  }
});
