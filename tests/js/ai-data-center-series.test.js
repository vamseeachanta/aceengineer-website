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

const appendixA = docs.get(APPENDICES[0]);
const basis = label => [...appendixA.querySelectorAll('tbody tr')]
  .find(row => row.cells[0].textContent === label).lastElementChild.textContent;

test('the central facility rate is an all-in assumption in both estimates', () => {
  const part2 = docs.get(PARTS[1]);
  expect(part2.querySelector('#facility + p').textContent).toMatch(/assumes USD 15 million per MW.*land/);
  for (const text of [part2.querySelector('#facility + p + ul').textContent, basis('Facility, USD million per MW')]) {
    expect(text).toMatch(/excludes land.*utility works.*site works.*professional fees/);
  }
  expect(basis('Facility, USD million per MW')).toMatch(/assumes USD 15 million per MW/);
  expect(basis('Facility capital')).toMatch(/all-in assumption.*Table A5/);
});

test('the proposed large-load definition keeps all five FERC conditions', () => {
  const order = appendixA.querySelector('a[href="#ref-49"]').closest('li');
  // Order EL26-70-000 footnote 2 and P 58: (1) new commercial or industrial customer,
  // (2) single site behind one or more interconnection points, (3) peak at least 50 MW,
  // (4) above 69 kV, (5) not co-located. An existing customer adding 60 MW at 138 kV fails (1).
  expect(order.textContent).toMatch(/proposed.*new commercial or industrial customer.*single site behind one or more points of interconnection.*peak.*at least 50 MW.*above 69 kV.*excludes co-location/);
  expect(appendixA.querySelector('#ref-49 a[href$="/EL26-70-000.pdf"]')).not.toBeNull();
});

test('cooling branches off before the IT supply and batteries provide backup', () => {
  const chain = docs.get(PARTS[2]);
  const text = chain.querySelector('#chain + p').textContent;
  expect(text).toMatch(/PUE of 1\.2.*200 MW.*cooling/);
  expect(text).toMatch(/rectifier.*inverter.*batteries.*backup/i);
  expect(chain.getElementById('fig-chain-d').textContent).toContain('UPS with battery backup');
});

test('each stage explanation accounts for incomplete FID disclosure', () => {
  const post = fs.readFileSync(path.join(root, '.planning/dhc1/packages/jan27-F-DC/part-4-post.txt'), 'utf8');
  for (const text of [docs.get(PARTS[3]).querySelector('#stages + p').textContent,
    appendixA.querySelector('article').textContent, docs.get(APPENDICES[1]).querySelector('article').textContent, post]) {
    expect(text).toMatch(/do not always (announce|disclose) (a |the |their )?(final investment decision|FID)/i);
    expect(text).not.toMatch(/no (such )?formal (day|final investment decision)|owners do not announce a final investment decision/i);
  }
});

test('the map explains the minimum bubble size visually and to screen readers', () => {
  const figure = docs.get(PARTS[3]).getElementById('figure-2');
  for (const mw of [42, 100]) {
    const bubble = [...figure.querySelectorAll('circle')].find(c => c.textContent.includes(': ' + mw + ' MW'));
    expect(bubble.getAttribute('r')).toBe('3.2');
  }
  for (const selector of ['#fig-map-d', 'figcaption']) {
    expect(figure.querySelector(selector).textContent).toMatch(/below about 164 MW.*minimum radius of 3\.2/i);
  }
});

test('the equity return can fall as well as rise with financing', () => {
  expect(appendixA.querySelector('#economics').textContent).toMatch(/Debt.*can raise or lower.*return.*cost.*terms/);
});

test('the LNG comparison cites inputs and method at the same revision', () => {
  const links = [...appendixA.querySelectorAll('#ref-118 a')].map(a => a.href);
  const revision = 'https://github.com/vamseeachanta/digitalmodel/blob/5a1924aa970e6873f2a093cd7179492ea09398e2/';
  expect(links).toContain(revision + 'tests/field_development/data/lng_export_inputs.json');
  expect(links).toContain(revision + 'src/digitalmodel/economics/lng_export_economics.py');
  expect(appendixA.querySelector('#table-a12 a[href="#ref-118"]').closest('tr').textContent).toContain('LNG terminal');
});

test('payment independent of utilisation is a revenue assumption', () => {
  expect(basis('Compute revenue')).toMatch(/model assumes payment.*contracted load.*regardless of actual use/);
});
