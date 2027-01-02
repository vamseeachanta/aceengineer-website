const fs = require('node:fs');
const { createHash } = require('node:crypto');
const path = require('node:path');
const { JSDOM } = require('jsdom');

// The LNG export terminals series: five parts and four appendix pages.
const PAGES = {
  1: 'lng-export-terminals-megaproject-cost-and-constraints',
  2: 'what-an-lng-export-terminal-costs',
  3: 'what-gets-an-lng-terminal-built',
  4: 'where-us-lng-goes-and-what-a-cargo-is-worth',
  5: 'how-many-years-of-exports-pay-back-an-lng-terminal',
  A: 'lng-series-appendix-a-construction-cost-and-overruns',
  B: 'lng-series-appendix-b-projects-maps-and-limits',
  C: 'lng-series-appendix-c-operating-cost-exports-and-payback',
  D: 'lng-series-appendix-d-method-limits-and-sources',
};
const PARTS = ['1', '2', '3', '4', '5'];
// Part 2 follows the article standard of 1 Jan 2027: summary, shared range bars, appendices in folds.
const INFO_PARTS = PARTS.filter(key => key !== '2');
const read = (dir, slug) => fs.readFileSync(path.resolve(__dirname, '../..', dir, 'blog', `${slug}.html`), 'utf8');
const articles = Object.fromEntries(Object.entries(PAGES)
  .map(([key, slug]) => [key, new JSDOM(read('dist', slug)).window.document.querySelector('article')]));
const dataDir = path.resolve(__dirname, '../../assets/articles/lng-export-terminals-megaproject-cost-and-constraints/data');
const model = JSON.parse(fs.readFileSync(path.join(dataDir, 'lng_cost_model.json'), 'utf8'));
const train = JSON.parse(fs.readFileSync(path.join(dataDir, 'lng_train_balance.json'), 'utf8'));
const econ = JSON.parse(fs.readFileSync(path.join(dataDir, 'lng_export_economics.json'), 'utf8'));
const trade = JSON.parse(fs.readFileSync(path.join(dataDir, 'lng_trade.json'), 'utf8'));
const csv = name => {
  const [head, ...lines] = fs.readFileSync(path.join(dataDir, name), 'utf8').trim().split('\n');
  const cols = head.split(',');
  return lines.map(line => {
    const cells = []; let cur = ''; let q = false;
    for (const ch of line) {
      if (ch === '"') q = !q; else if (ch === ',' && !q) { cells.push(cur); cur = ''; } else cur += ch;
    }
    cells.push(cur);
    return Object.fromEntries(cols.map((c, i) => [c, cells[i]]));
  });
};
const fmt = (v, p = 1) => v.toLocaleString('en-US', { minimumFractionDigits: p, maximumFractionDigits: p });
const rows = (key, id) => Array.from(articles[key].querySelectorAll(`#${id} tbody tr`),
  row => Array.from(row.cells, cell => cell.textContent.trim()));
const sectionText = (key, id) => articles[key].querySelector(`#${id}`).parentElement.textContent;
const titles = (key, fig) => Array.from(articles[key].querySelectorAll(`#${fig} .pt title`), n => n.textContent);
// Text a reader reads in a part: no figures, tables, road map, sources or fixed lines.
const bodyWords = article => {
  const copy = article.cloneNode(true);
  copy.querySelectorAll('figure, .ap-fig, details.ap-appendix, .tbl-scroll, .smap, h1, .label, .small, .series-line, .signoff, .follow, [aria-labelledby="references"], a[href^="#ref-"]')
    .forEach(node => node.remove());
  return copy.textContent.trim().split(/\s+/).filter(word => /\w/.test(word)).length;
};

test('each part keeps the agreed size: words, figures, one infographic first', () => {
  for (const key of PARTS) {
    const article = articles[key];
    const words = bodyWords(article);
    const [lo, hi] = key === '1' ? [400, 700] : [500, 900];
    expect({ key, ok: words >= lo && words <= hi, words }).toEqual({ key, ok: true, words });
    // Figures in the main text; appendix folds may hold more.
    const figures = Array.from(article.querySelectorAll('figure')).filter(f => !f.closest('details'));
    expect(figures.length).toBeGreaterThanOrEqual(1);
    expect(figures.length).toBeLessThanOrEqual(3);
    expect(article.querySelectorAll('table').length).toBeLessThanOrEqual(1);
    if (key === '2') expect(article.querySelector('#summary + #figure-1 > figure.ap-range')).toBe(figures[0]);
    else expect(article.querySelector('.answer + figure svg.info')).toBe(figures[0].querySelector('svg'));
  }
});

test('Part 2 keeps the article standard: 120-word summary, appendices in folds at the end', () => {
  const article = articles['2'];
  const summary = article.querySelector('#summary p').textContent.trim().split(/\s+/).length;
  expect(summary).toBeLessThanOrEqual(120);
  const folds = Array.from(article.querySelectorAll('details.ap-appendix'));
  expect(folds.map(d => d.querySelector('summary').textContent)).toEqual([
    'Appendix E. Cost by project, and what each figure includes', 'Appendix F. Method of the cost tool']);
  expect(folds.at(-1).nextElementSibling.getAttribute('aria-labelledby')).toBe('references');
  expect(article.querySelector('#appendix-e').closest('details')).toBe(folds[0]);
  expect(folds[0].querySelector('#figure-4')).not.toBeNull();
});

test('infographics stay readable on a phone', () => {
  for (const key of INFO_PARTS) {
    const svg = articles[key].querySelector('svg.info');
    expect(svg.getAttribute('viewBox')).toBe('0 0 360 426');
    for (const text of svg.querySelectorAll('[font-size]')) expect(Number(text.getAttribute('font-size'))).toBeGreaterThanOrEqual(13);
  }
});

test('infographics show the model, export and table values', () => {
  const svg = key => articles[key].querySelector('svg.info').textContent;
  const { typical } = model;
  const pay = econ.payback.find(p => p.fee_usd_per_mmbtu === 2.75);
  for (const value of [fmt(typical.total_usd_bn), `${fmt(typical.low_usd_bn)} to ${fmt(typical.high_usd_bn)} bn`,
    `${fmt(econ.cargoes_per_year, 0)} cargoes`, fmt(pay.fee_revenue_usd_per_year / 1e9, 2),
    fmt(pay.fixed_opex_usd_per_year / 1e9, 2), fmt(pay.annual_cash_usd / 1e9, 2),
    `ABOUT ${fmt(pay.simple_years, 0)} YEARS`]) expect(svg('1')).toContain(value);

  // Ranges of Part 2 against Table A2: lowest and highest cost per tpa at FID in each group.
  const costs = rows('A', 'table-a2').filter(row => row.length > 1);
  const range = pattern => {
    const found = costs.filter(row => pattern.test(row[0]) && row[3] !== 'n/a' && !/EPC only/.test(row[5]))
      .flatMap(row => row[3].replaceAll(',', '').match(/\d+/g).map(Number));
    return `${fmt(Math.min(...found), 0)} to ${fmt(Math.max(...found), 0)}`;
  };
  // Part 2, Figure 1: shared range bars; the median project counts a reported range at its midpoint.
  const bars = Array.from(articles['2'].querySelectorAll('#figure-1 .ap-range li'), li => li.textContent.replace(/\s+/g, ' '));
  const median = values => {
    const v = [...values].sort((a, b) => a - b);
    const m = v.length / 2;
    return Math.round(v.length % 2 ? v[Math.floor(m)] : (v[m - 1] + v[m]) / 2);
  };
  const groups = [/^Golden Pass/, /^Qatar North Field East/,
    /^(Corpus|Plaquemines|Port Arthur|Rio Grande|Woodside|CP2)/,
    /^(Gorgon|Queensland|Gladstone|Australia Pacific|Wheatstone|Prelude|Ichthys)/];
  expect(bars).toHaveLength(groups.length + 1);
  groups.forEach((pattern, i) => {
    const found = costs.filter(row => pattern.test(row[0]) && row[3] !== 'n/a' && !/EPC only/.test(row[5]))
      .map(row => row[3].replaceAll(',', '').match(/\d+/g).map(Number));
    const flat = found.flat();
    expect(bars[i]).toContain(`${Math.min(...flat)}–${Math.max(...flat)} USD per tpa`);
    expect(bars[i]).toContain(`Median ${median(found.map(v => (v[0] + v.at(-1)) / 2))} USD per tpa`);
  });
  expect(bars.at(-1)).toContain(`${Math.round(typical.low_usd_per_tpa)}–${Math.round(typical.high_usd_per_tpa)} USD per tpa · Median ${Math.round(typical.usd_per_tpa)} USD per tpa`);
  const money = articles['2'].querySelector('#drivers').parentElement.textContent;
  const shares = Array.from(money.match(/Where the money goes.*?\[3\]/s)[0].matchAll(/(\d+)%/g), m => Number(m[1]));
  expect(shares).toEqual([42, 27, 20, 11]);

  const months = titles('3', 'figure-1').map(t => Number(t.match(/: (\d+) months/)[1])).sort((a, b) => a - b);
  expect(months).toEqual(trade.build_times.map(b => b.MONTHS).sort((a, b) => a - b));

  const route = econ.routes.find(r => r.route.includes('Europe'));
  const split = titles('4', 'figure-1').map(t => Number(t.match(/USD ([\d.]+) million/)[1]));
  expect(Math.abs(split.reduce((a, b) => a + b, 0) - route.destination_value_usd / 1e6)).toBeLessThan(0.2);
  expect(Math.abs(split[0] + split[1] - route.fob_value_usd / 1e6)).toBeLessThan(0.11);

  for (const p of econ.payback) expect(svg('5')).toContain(fmt(p.simple_years));
  expect(svg('5')).toContain(fmt(econ.breakeven.simple_fee_usd_per_mmbtu, 2));
  expect(svg('5')).toContain(fmt(econ.breakeven.discounted_fee_usd_per_mmbtu, 2));
});

test('the parts quote the cost and payback results as run', () => {
  const { typical } = model;
  expect(articles['1'].querySelector('.answer').textContent).toContain(`USD ${fmt(typical.total_usd_bn)} billion`);
  expect(articles['1'].textContent).toContain(`between USD ${fmt(typical.low_usd_bn)} and ${fmt(typical.high_usd_bn)} billion`);
  expect(articles['2'].textContent).toContain(`USD ${fmt(typical.low_usd_bn)} to ${fmt(typical.high_usd_bn)} billion`);
  const years = econ.payback.map(p => p.simple_years);
  const answer = articles['5'].querySelector('.answer').textContent;
  expect(answer).toContain(`About ${fmt(Math.min(...years), 0)} to ${fmt(Math.max(...years), 0)} years`);
  expect(answer).toContain(`USD ${fmt(econ.breakeven.discounted_fee_usd_per_mmbtu, 2)} per MMBtu`);
});

test('source and built page omit editorial notes, planning labels and social drafts', () => {
  for (const html of Object.values(PAGES).flatMap(slug => [read('content', slug), read('dist', slug)])) {
    expect(html).not.toMatch(/owner(?:['’]s)?\s+(?:brief|review|sign.off)|\(planned\)|for\s+LinkedIn|\[link\]/i);
    expect(html).not.toMatch(/\b(?:MP[A-Z]*\d+|MP-[A-Z])/);
  }
});

test('the US range uses five reported project costs and excludes the EPC-only contract', () => {
  const costs = rows('A', 'table-a2');
  const us = costs.findIndex(([name]) => name === 'US Gulf Coast');
  expect(us).toBeGreaterThan(-1);
  const recent = costs.slice(us + 1).filter(([name]) => /202[2-5]\)/.test(name));
  const reported = recent.filter(row => row[3] !== 'n/a' && !row[5].includes('EPC only'));
  expect(reported).toHaveLength(5);
  const rates = reported.flatMap(row => row[3].replaceAll(',', '').match(/\d+/g).map(Number));
  expect([Math.min(...rates), Math.max(...rates)]).toEqual([963, 1117]);
  expect(recent.find(([name]) => name.startsWith('Corpus Christi'))[3]).toBe('548');
  expect(articles['2'].querySelector('#summary').textContent).toContain('USD 960 to 1,120 per tonne');
});

test('Figure 4 of Part 2 gives the FID and later unit costs in Table A2 for each plotted project', () => {
  const found = Array.from(articles['2'].querySelectorAll('#figure-4 .pt title'), node => node.textContent);
  const projects = rows('A', 'table-a2').filter(row => row.length > 1 && !row[5].includes('not in Figure 4 of Part 2'));
  expect(found).toHaveLength(projects.length);
  for (const [project, , , fid, latest] of projects) {
    const name = project.split(' (')[0];
    const title = found.find(text => text.startsWith(name + ','));
    expect(title).toContain(fid.replace('about ', '') + ' USD/tpa at FID');
    if (latest !== 'n/a') expect(title).toContain(latest + ' latest');
  }
});

test('Table A3 compares AUD with AUD and uses both Prelude guidance endpoints', () => {
  const growth = (latest, fid) => '+' + Math.round((latest / fid - 1) * 100) + '%';
  const budgets = rows('A', 'table-a3');
  const aplng = budgets.find(([name]) => name.startsWith('Australia Pacific'));
  expect(aplng.slice(1, 4)).toEqual(['AUD 23 bn', 'AUD 24.7 bn (2013)', growth(24.7, 23)]);
  const prelude = budgets.find(([name]) => name.startsWith('Prelude'));
  expect(prelude[3]).toBe(growth(19.3, 12.6) + ' to ' + growth(19.3, 10.8));
});

test('Table A6, the tornado chart and the text show the cost tool output as run', () => {
  const results = rows('A', 'table-a6');
  const cases = [model.typical, ...model.variants];
  expect(results).toHaveLength(cases.length);
  cases.forEach((c, i) => {
    expect(results[i][0]).toBe(c.spec.name);
    expect(results[i][3]).toBe(`${fmt(c.total_usd_bn)} (${fmt(c.low_usd_bn)} to ${fmt(c.high_usd_bn)})`);
  });
  const typical = model.typical;
  const text = sectionText('A', 's5');
  expect(text).toContain(`USD ${fmt(typical.total_usd_bn)} billion`);
  expect(text).toContain(`USD ${fmt(typical.low_usd_bn)} to ${fmt(typical.high_usd_bn)} billion`);
  expect(text).toContain(`USD ${fmt(typical.usd_per_tpa, 0)} per tpa`);
  for (const [k, q] of [['north_america', 'P50'], ['north_america', 'P80'], ['all', 'P50'], ['all', 'P80']]) {
    expect(text).toContain(`USD ${fmt(model.at_completion[k].outcomes_usd_bn[q])} billion`);
  }
  const bars = articles['2'].querySelectorAll('#figure-3 .pt');
  expect(bars).toHaveLength(model.sensitivity.length);
  model.sensitivity.forEach((b, i) => {
    expect(bars[i].querySelector('title').textContent).toMatch(new RegExp(`: ${fmt(b.low_usd_bn)} to ${fmt(b.high_usd_bn)} bn$`));
  });
});

test('Table A5 gives every fitted factor with its range and support', () => {
  const table = rows('A', 'table-a5');
  expect(table).toHaveLength(model.factors.length);
  for (const f of model.factors) {
    const row = table.find(r => r[1] === f.multiplier.toFixed(2) && r[2] === `${f.low.toFixed(2)} to ${f.high.toFixed(2)}`);
    expect(row).toBeDefined();
    expect(row[3]).toBe(String(f.projects));
    expect(row[4]).toBe(f.range_excludes_one ? 'yes' : 'no');
  }
  const m = model.model;
  expect(articles['A'].querySelector('#table-a5').parentElement.textContent).toContain(`${m.n} projects, R² ${m.r_squared.toFixed(2)}`);
  expect(articles['2'].querySelector('#figure-3').textContent).not.toMatch(/Floating/);
  expect(rows('A', 'table-a6').map(r => r[0]).join(' ')).not.toMatch(/floating/i);
});

test('Figure A2 and Table A4 use the completed-project record from the tool', () => {
  const dots = articles['A'].querySelectorAll('#figure-a2 .pt');
  expect(dots).toHaveLength(model.overrun.north_america.n + model.overrun.outside_north_america.n);
  const note = articles['A'].querySelector('#table-a4').parentElement.textContent;
  for (const k of ['north_america', 'outside_north_america']) {
    const o = model.overrun[k];
    expect(note).toContain(`${o.n} completed`);
    expect(note).toContain(`P80 ${fmt(o.quantiles.P80, 0)}%`);
  }
  for (const row of rows('A', 'table-a4')) {
    const fid = Number(row[2].replaceAll(',', ''));
    const [p50, p80] = row[3].replaceAll(',', '').split(' to ').map(Number);
    expect(p50).toBeGreaterThanOrEqual(fid);
    expect(p80).toBeGreaterThanOrEqual(p50);
  }
});

test('the facility figure splits the typical cost by area and shows the train balance', () => {
  const fig = articles['3'].querySelector('#figure-2 svg').textContent;
  const total = model.typical.total_usd_bn;
  expect(fig).toContain(`Where the USD ${fmt(total)} bn goes`);
  expect(fig).toContain(`about ${fmt(train.per_train.shaft_power_mw, 0)} MW of compression`);
  expect(fig).toContain(`about ${fmt(train.cargoes_per_year, 0)} cargoes a year`);
  const shares = Array.from(articles['3'].querySelectorAll('#figure-2 .pt title'), t => Number(t.textContent.match(/: (\d+)%/)[1]));
  expect(shares.reduce((a, b) => a + b, 0)).toBe(100);
});

test('the maps, Table B1 and Table B2 agree with the exported map layers', () => {
  const layers = csv('lng_map_layers.csv');
  const by = k => layers.filter(r => r.LAYER === k);
  const inGulf = r => Number(r.LON) >= -98.2 && Number(r.LON) <= -88.6 && Number(r.LAT) >= 25.4 && Number(r.LAT) <= 31;
  expect(articles['1'].querySelectorAll('#figure-2 .pt')).toHaveLength(layers.length + layers.filter(inGulf).length);
  [['figure-b1', 'operating'], ['figure-b2', 'post_fid'], ['figure-b3', 'pre_fid']].forEach(([fig, k]) => {
    expect(articles.B.querySelectorAll(`#${fig} .pt`)).toHaveLength(by(k).length + by(k).filter(inGulf).length);
  });
  const total = rows('B', 'table-b1').find(r => r[0] === 'Total');
  ['operating', 'post_fid', 'pre_fid'].forEach((k, i) => {
    const sum = by(k).reduce((a, r) => a + Number(r.CAPACITY_MTPA), 0);
    expect(Math.abs(Number(total[i + 1].replaceAll(',', '')) - sum)).toBeLessThanOrEqual(0.051);
  });
  const list = rows('B', 'table-b2').filter(r => r.length === 5);
  expect(list).toHaveLength(by('post_fid').length + by('pre_fid').length);
});

test('each part lists the series, marks itself and links the other parts and every appendix', () => {
  for (const key of PARTS) {
    const map = articles[key].querySelector('#road');
    // The shared series map (docs/article-parts.md) numbers the published parts; later parts follow as text.
    expect(map.querySelector('.ap-series [aria-current="page"]').textContent).toMatch(new RegExp(`^${key} `));
    const shown = Array.from(map.querySelectorAll('.ap-series li'), li => Number(li.textContent.match(/^(\d) /)[1]));
    const later = Array.from(map.querySelectorAll('.rm-later li'), li => Number(li.textContent.match(/^Part (\d):/)[1]));
    expect([...shown, ...later]).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    const links = Array.from(map.querySelectorAll('a'), a => a.getAttribute('href').replace(/^\/blog\//, ''));
    expect(links.sort()).toEqual(Object.entries(PAGES).filter(([k]) => k !== key).map(([, slug]) => `${slug}.html`).sort());
  }
  expect(articles['1'].querySelector('#road h2').textContent).toBe('Next in this series');
});

test('house format: masthead line, tagline, one-line answer and sign-off', () => {
  for (const article of Object.values(articles)) {
    expect(article.querySelector('h1 + .masthead-line').textContent).toMatch(/^The Deckhand Chronicles is the AceEngineer newsletter/);
    expect(article.querySelector('.tagline').textContent).toBe('Make engineering enjoyable again');
    expect(article.querySelector('#road + .signoff').textContent).toBe(article === articles['2'] ? 'Revised 1 Jan 2027' : 'Revised 30 Dec 2026');
    expect(article.querySelector('#improve').textContent).toBe('Continual improvement');
  }
  for (const key of INFO_PARTS) expect(articles[key].querySelector('.tagline + .answer + .info-fig + .series-line')).not.toBeNull();
  expect(articles['2'].querySelector('.tagline + #summary + .info-fig + .cando')).not.toBeNull();
});

test('figures and tables are numbered in page order and every link inside the series resolves', () => {
  const keyOf = Object.fromEntries(Object.entries(PAGES).map(([k, slug]) => [`${slug}.html`, k]));
  for (const [key, article] of Object.entries(articles)) {
    const prefix = PARTS.includes(key) ? '' : key;
    for (const [tag, kind] of [['figure', 'Figure'], ['table', 'Table']]) {
      // A shared article part renders its own <figure class="ap"> inside a numbered .ap-fig wrapper.
      const ids = Array.from(article.querySelectorAll(tag === 'figure' ? 'figure:not(.ap), .ap-fig' : tag), el => el.id);
      expect(ids).toEqual(ids.map((_, i) => `${tag}-${prefix.toLowerCase()}${i + 1}`));
      ids.forEach((id, i) => {
        const label = new RegExp(`^${kind} ${prefix}${i + 1}\\. `);
        const el = article.querySelector(`#${id}`);
        const heads = tag === 'table' ? [el.querySelector('caption')]
          : el.matches('.ap-fig') ? [el.querySelector('figure.ap > figcaption')] : [el.querySelector('.fig-title'), el.querySelector('svg title')];
        for (const head of heads) expect(head.textContent).toMatch(label);
      });
    }
    for (const link of article.querySelectorAll('a[href*="#"], a[href$=".html"]')) {
      const [file, id] = link.getAttribute('href').split('#');
      if (file && !keyOf[file]) continue;
      const target = file ? articles[keyOf[file]] : article;
      if (id) expect({ key, id, found: Boolean(target.querySelector(`#${id}`)) }).toEqual({ key, id, found: true });
      const label = link.textContent.match(/^(Figure|Table) ([A-D]?\d+)/);
      if (label) expect(id).toBe(`${label[1]}-${label[2]}`.toLowerCase());
    }
    expect(article.textContent).not.toMatch(/\bhover\b/i);
  }
});

test('every source cited is listed, every listed source is cited, and Appendix D holds them all', () => {
  const full = new Map(Array.from(articles.D.querySelectorAll('.refs li'), li => [li.id, li.textContent]));
  expect([...full.keys()]).toEqual(Array.from({ length: 141 }, (_, i) => `ref-${i + 1}`));
  const used = new Set();
  for (const [key, article] of Object.entries(articles)) {
    const cited = new Set(Array.from(article.querySelectorAll('a[href^="#ref-"]'), a => a.getAttribute('href').slice(1)));
    cited.forEach(id => used.add(id));
    if (key === 'D') continue;
    const listed = Array.from(article.querySelectorAll('.refs li'));
    expect(listed.map(li => li.id).sort()).toEqual([...cited].sort());
    for (const li of listed) expect(li.textContent).toBe(full.get(li.id));
  }
  expect(used.size).toBe(full.size);
  expect(articles.D.querySelector('#ref-90 a').href).toMatch(/github\.com\/vamseeachanta\/worldenergydata\/tree\/[0-9a-f]{40}\//);
  expect(articles.D.querySelector('#ref-101 a').href).toMatch(/github\.com\/vamseeachanta\/digitalmodel\/blob\/[0-9a-f]{40}\//);
});

test('the series has no en or em dashes', () => {
  // The shared article parts print ranges as low–high; that notation belongs to the part, not the prose.
  for (const article of Object.values(articles)) {
    const copy = article.cloneNode(true);
    copy.querySelectorAll('figure.ap').forEach(node => node.remove());
    expect(copy.textContent).not.toMatch(/[\u2013\u2014]/);
  }
});

test('Figure A1 is labelled as construction (capital) cost and points to the operating cost section', () => {
  const fig = articles.A.querySelector('#figure-a1');
  expect(fig.querySelector('svg title').textContent).toMatch(/construction \(capital\) cost/);
  expect(fig.querySelector('figcaption').textContent).toMatch(/construction \(capital\) cost.*not of the cost to run it/);
  expect(fig.querySelector(`figcaption a[href="${PAGES.C}.html#s6"]`)).not.toBeNull();
});

test('the operating cost figure and Section C1 give the operating cost from the export economics run', () => {
  const o = econ.operating_cost;
  const found = Array.from(articles['5'].querySelectorAll('#figure-2 .pt title'), n => n.textContent);
  expect(found.find(t => t.startsWith('Operating cost, gas excluded'))).toContain(fmt(o.total_usd_per_mmbtu, 2));
  expect(found.find(t => t.startsWith('Fuel and shrink'))).toContain(fmt(o.fuel_usd_per_mmbtu, 2));
  const s6 = sectionText('C', 's6');
  expect(s6).toContain(`about USD ${fmt(o.total_usd_per_mmbtu, 1)} per MMBtu, gas excluded`);
  expect(s6).toContain(`about USD ${fmt(o.fuel_usd_per_mmbtu, 2)} per MMBtu of LNG`);
});

test('the export figure draws the exported US export series and the EIA forecast', () => {
  const found = Array.from(articles['4'].querySelectorAll('#figure-2 .pt title'), n => n.textContent);
  const years = Object.keys(trade.us_exports_bcfd).concat(Object.keys(trade.us_exports_forecast_bcfd));
  expect(found).toHaveLength(years.length);
  for (const [y, v] of Object.entries(trade.us_exports_bcfd)) expect(found).toContain(`${y}: ${fmt(v)} Bcf/d (actual)`);
  expect(sectionText('C', 's7-volumes')).toContain(`${fmt(trade.us_exports_bcfd['2025'])} Bcf/d in 2025`);
});

test('the destination figure: region shares sum to 100% and match the text', () => {
  for (const [p, shares] of Object.entries(trade.region_share_pct)) {
    const sum = Object.values(shares).reduce((a, b) => a + b, 0);
    expect(Math.abs(sum - 100)).toBeLessThan(0.6);
    expect(articles['4'].querySelectorAll(`#figure-3 .pt title`).length).toBeGreaterThan(7);
  }
  const text = sectionText('C', 's7-where');
  expect(text).toContain(`from ${fmt(trade.region_share_pct['2024'].Europe, 0)}% in 2024 to ${fmt(trade.region_share_pct['2025'].Europe, 0)}% in 2025`);
});

test('Table C1 and Figure C1 show each route from the export economics run', () => {
  const t9 = rows('C', 'table-c1');
  expect(t9).toHaveLength(econ.routes.length);
  econ.routes.forEach((r, i) => {
    expect(t9[i][3]).toBe(fmt(r.delivered_cost_usd_per_mmbtu, 2));
    expect(t9[i][5]).toBe(fmt(r.margin_usd_per_mmbtu, 2));
  });
  expect(articles['C'].querySelectorAll('#figure-c1 .pt')).toHaveLength(econ.routes.length * 3);
});

test('Table C2 and the payback figure give the payback from the export economics run', () => {
  const t10 = rows('C', 'table-c2');
  expect(t10).toHaveLength(econ.payback.length);
  econ.payback.forEach((p, i) => expect(t10[i][4]).toBe(fmt(p.simple_years)));
  expect(articles['5'].querySelectorAll('#figure-3 .pt')).toHaveLength(econ.payback.length);
});

test('the build times in Section A3 match the project table', () => {
  const text = sectionText('A', 's3');
  const months = Object.fromEntries(trade.build_times.map(b => [b.LNG_PROJECT_ID, b.MONTHS]));
  expect(text).toContain(`Cameron LNG took ${months.cameron_lng_t1_3} months and Golden Pass ${months.golden_pass_lng}`);
  expect(text).toContain(`Plaquemines Phase 1 ${months.plaquemines_p1}`);
});

test('LinkedIn editions: 1,200 to 1,500 characters, one link to the website part, image present', () => {
  const dir = path.resolve(__dirname, '../../.planning/dhc1/packages/jan27-LNG-series');
  for (const key of PARTS) {
    const post = fs.readFileSync(path.join(dir, `part-${key}.txt`), 'utf8').trim();
    expect({ key, ok: post.length >= 1200 && post.length <= 1500, length: post.length }).toEqual({ key, ok: true, length: post.length });
    expect(post.match(/https?:\/\/\S+/g)).toEqual([`https://www.aceengineer.com/blog/${PAGES[key]}.html`]);
    expect(post).not.toMatch(/[\u2013\u2014]/);
    expect(fs.statSync(path.join(dir, `part-${key}.png`)).size).toBeGreaterThan(20000);
  }
});

test('Commonwealth distinguishes the owner’s stated project value from financing', () => {
  const project = csv('lng_cost_reference_class.csv').find(r => r.LNG_PROJECT_ID === 'commonwealth_lng');
  expect(Number(project.FID_COST_USD_MM)).toBe(13000);
  const row = rows('A', 'table-a4').find(r => r[0] === 'Commonwealth LNG');
  expect(row[5]).toContain('Caturus describes it as a USD 13 billion project');
  expect(row[5]).toContain('USD 9.75 billion');
  expect(sectionText('A', 's3-now')).toContain('owner’s stated value');
  expect(row.slice(2, 5)).toEqual(['13.0', '14.0 to 14.4', '16.3']);
});

test('Plaquemines Phase 2 first LNG precedes commercial operation', () => {
  const projects = rows('B', 'table-b2');
  expect(projects.find(r => r[0] === 'Plaquemines LNG Phase 2')[4]).toBe('2025');
  const total = projects.filter(r => ['2027', '2028'].includes(r[4]))
    .reduce((sum, r) => sum + Number(r[2]), 0);
  expect(total).toBeCloseTo(144.10);
  expect(articles.B.textContent).toContain(`${fmt(total, 2)} mtpa`);
  expect(articles.B.textContent).toContain('mid-2027');
});

test('the operating map includes nameplate capacity at Tortue and Congo LNG', () => {
  const operating = titles('B', 'figure-b1');
  expect(operating).toContainEqual(expect.stringMatching(/Tortue.*2\.7 mtpa/));
  expect(operating).toContainEqual(expect.stringMatching(/Congo LNG.*3 mtpa/));
  expect(titles('B', 'figure-b2').join(' ')).not.toMatch(/Tortue/);
  expect(rows('B', 'table-b1').find(r => r[0] === 'Africa').slice(1, 3)).toEqual(['80.3', '25.2']);
});

test('operating totals count entries including multiple phases at a site', () => {
  const count = csv('lng_map_layers.csv').filter(r => r.LAYER === 'operating').length;
  for (const key of ['1', 'B']) {
    const text = articles[key].textContent;
    expect(text).toContain(`520 mtpa in ${count} entries`);
    expect(text).not.toMatch(/mtpa at \d+ sites/);
  }
});

test('federal approvals distinguish gas trade terms and deepwater ports', () => {
  for (const key of ['3', 'B']) {
    const text = articles[key].textContent;
    expect(text).toMatch(/national treatment.*natural gas/);
    expect(text).toContain('Israel and Costa Rica');
    expect(text).toMatch(/onshore and nearshore/);
    expect(text).toMatch(/MARAD.*Delfin/);
  }
  const post = fs.readFileSync(path.resolve(__dirname, '../../.planning/dhc1/packages/jan27-LNG-series/part-3.txt'), 'utf8');
  expect(post).toMatch(/FERC.*onshore and nearshore/);
  expect(articles['3'].querySelector('#figure-1 svg').textContent).toContain('MARAD');
});

test('the US pricing example allows oil indexing in other contracts', () => {
  expect(articles.C.textContent).toMatch(/three quarters.*Brent/);
  expect(articles.C.textContent).not.toContain('US LNG is priced off US gas, not oil');
});

test('cash flow assumes full recovery despite a fuel shortfall on contracted output', () => {
  const price = econ.inputs.prices.henry_hub_usd_per_mmbtu.value;
  const uplift = price * 0.15;
  const fuel = price * 0.14 / 0.86;
  const loss = (fuel - uplift) * econ.contracted_mmbtu_per_year / 1e6;
  for (const amount of [fmt(uplift, 4), fmt(fuel, 4), fmt(loss, 2)]) {
    expect(articles.C.textContent).toContain(amount);
  }
  for (const key of ['1', '5', 'C']) expect(articles[key].textContent).toMatch(/assumes? full recovery/);
  expect(articles['4'].textContent).toContain('falls short');
});

test('financing packages cannot stand in for LNG capital costs', () => {
  const projects = Object.fromEntries(csv('lng_cost_reference_class.csv').map(r => [r.LNG_PROJECT_ID, r]));
  const rio = projects.rio_grande_lng_p1;
  expect(Number(rio.FID_COST_USD_MM)).toBe(18000);
  expect(Number(rio.LATEST_COST_USD_MM)).toBe(18000);
  expect(rows('A', 'table-a1').at(-1).slice(1)).toEqual(['18.0', '100%', '1,023']);
  expect(rows('A', 'table-a2').find(([name]) => name.startsWith('Rio Grande Phase 1'))[3]).toBe('1,023');
  expect(Math.round(projects.commonwealth_lng.FID_COST_USD_MM / projects.commonwealth_lng.CAPACITY_MTPA)).toBe(1368);
  expect(titles('2', 'figure-4')).toHaveLength(18);
  expect(titles('2', 'figure-4').join(' ')).not.toMatch(/Calcasieu Pass|inferred from financing/);
});

test('Plaquemines and CP2 have combined estimates only, without phase costs or predictions', () => {
  const projects = csv('lng_cost_reference_class.csv');
  const mapIds = csv('lng_map_layers.csv').map(r => r.ID);
  // The map splits Plaquemines Phase 1 between the 2024 inventory and later additions.
  expect(mapIds).toEqual(expect.arrayContaining(['plaquemines_lng', 'plaquemines_phase_1_2026',
    'plaquemines_p2', 'cp2_lng_p1', 'cp2_lng_p2']));
  for (const id of ['plaquemines_p1', 'plaquemines_p2', 'cp2_lng_p1', 'cp2_lng_p2']) {
    expect(projects.some(r => r.LNG_PROJECT_ID === id)).toBe(false);
    expect(model.model.residuals).not.toHaveProperty(id);
  }
  expect(titles('2', 'figure-4').join(' ')).not.toMatch(/Plaquemines|CP2/);
  expect(rows('A', 'table-a4').flat().join(' ')).not.toMatch(/Plaquemines|CP2/);
  const cp2 = rows('A', 'table-a2').find(([name]) => name.startsWith('CP2 Phase 1'));
  expect(cp2.slice(1, 5)).toEqual(['14.4', 'n/a', 'n/a', 'n/a']);
  expect(cp2[6]).toContain('[112]');
  for (const total of ['23.3 to 23.8', '32.5 to 33.5']) expect(sectionText('A', 's2')).toContain(total);
});

test('the revised LNG fit feeds both the articles and the payback calculation', () => {
  expect(model.model.n).toBe(29);
  for (const key of ['1', '2', '5', 'A', 'D']) expect(articles[key].textContent).toMatch(/29 (public )?projects/);
  const capital = Math.round(model.typical.total_usd_bn * 10) * 1e8;
  expect(econ.inputs.plant.capex_usd.value).toBe(capital);
  for (const p of econ.payback) expect(p.simple_years).toBeCloseTo(capital / p.annual_cash_usd, 8);
});

test('the cost CSV is the unedited worldenergydata export pinned in source 90', () => {
  // Run python -m worldenergydata.cost.lng_reference_class out at this commit.
  // Hash the exported bytes, independently of the copy served by the site.
  const commit = '1ca34e9ef46e9ff0d5c645710ed7b8a33b6c40e4';
  const bytes = fs.readFileSync(path.join(dataDir, 'lng_cost_reference_class.csv'));
  expect(createHash('sha256').update(bytes).digest('hex'))
    .toBe('171d46aa9b6fe06094947b8bad09df924bbec303813ce1f4636f9770ad7c3edb');
  expect(articles.D.querySelector('#ref-90').textContent).toContain(commit);
  expect(articles.D.querySelector(`#ref-90 a[href*="/${commit}/"][href$="/lng_reference_class.py"]`)).not.toBeNull();
  const peru = csv('lng_cost_reference_class.csv').find(r => r.LNG_PROJECT_ID === 'peru_lng');
  expect(peru).toMatchObject({ FID_YEAR: '2006', FID_COST_USD_MM: '', LATEST_COST_USD_MM: '3800' });
  expect(model.model.excluded.peru_lng).toBe('no USD cost at FID');
});

test('the nominal chart explains its alternative scopes without altering the fit', () => {
  const basis = articles.A.querySelector('#s2-data + p + ul').textContent;
  for (const name of ['Golden Pass', 'Prelude', 'Ichthys', 'Qatar', 'Port Arthur', 'Louisiana', 'LNG Canada']) {
    expect(basis).toContain(name);
  }
  expect(basis).toContain('Peru LNG');
  expect(model.overrun.north_america.n).toBe(7);
  expect(model.overrun.north_america.quantiles.P80).toBeCloseTo(10.4 + 0.8 * (11.1 - 10.4));
  expect(model.overrun.all.n).toBe(15);
  expect(rows('A', 'table-a4').find(r => r[0].includes('Rio Grande LNG Phase 1')).slice(2, 5))
    .toEqual(['18.0', '19.4 to 20.0', '22.6']);
});

test('Table A1 attributes each FID cost component to the quarterly filing with the split', () => {
  const table = articles.A.querySelector('#table-a1');
  const source = table.parentElement.querySelector('a[href="#ref-11"]');
  expect(articles.A.querySelector(source.hash + ' a[href$="/next20230930_10q.htm"]')).not.toBeNull();
  const amounts = [12, 2.3, 3.1, 0.6];
  const total = amounts.reduce((a, b) => a + b);
  expect(total).toBeCloseTo(18);
  expect(rows('A', 'table-a1').slice(0, -1).map(row => row.slice(1))).toEqual(amounts.map(value =>
    ['about ' + fmt(value), fmt(100 * value / total, 0) + '%', fmt(value * 1000 / 17.6, 0)]));
});

test('Corpus Christi change orders count in EPC growth only', () => {
  const latest = 6052.794;
  const growth = fmt(100 * (latest / 5484 - 1));
  const row = rows('A', 'table-a2').find(r => r[0].startsWith('Corpus Christi Stage 3'));
  expect(row[4]).toBe(fmt(latest / 10, 0));
  expect(sectionText('A', 's3-now')).toContain('change orders raised the EPC price by ' + growth + '%');
  expect(articles.A.querySelector('#ref-34 a[href$="/exhibit101cchq22026form10q.htm"]')).not.toBeNull();
  expect(model.model.excluded.corpus_christi_stage3).toMatch(/EPC contract only/);
  expect(model.overrun.north_america.growth_pct.corpus_christi_stage3).toBe(Number(growth));
});

test('the fee cases cross 20 years and none repays the build at 8 percent', () => {
  const capital = 13e9;
  const annual = [2.25, 2.75, 3].map(fee => 468e6 * fee - 520e6 * 0.81);
  const years = annual.map(cash => capital / cash);
  expect(econ.payback.map(p => fmt(p.simple_years))).toEqual(years.map(y => fmt(y)));
  expect(annual.every(cash => cash < 0.08 * capital)).toBe(true);
  expect(econ.payback.map(p => p.discounted_years)).toEqual([null, null, null]);
  expect(articles['1'].textContent).toContain('exceeds 20 years');
  expect(articles['5'].textContent).toContain('USD 1.04 billion');
  const marker = [...articles['5'].querySelectorAll('#figure-1 .pt path')].at(-1);
  expect(Number(marker.getAttribute('d').match(/^M([0-9.]+)/)[1])).toBeLessThanOrEqual(336);
  const dir = path.resolve(__dirname, '../../.planning/dhc1/packages');
  const post = file => fs.readFileSync(path.join(dir, file), 'utf8');
  const lead = post('jan27-LNG-series/part-1.txt');
  expect(post('fri18-E-LNG1/post.txt')).toBe(lead);
  expect(lead).toContain('13 to 21 years');
  expect(post('fri18-E-LNG1/cover.json')).toContain('about 15 years');
  for (const y of years) expect(post('jan27-LNG-series/part-5.txt')).toContain(fmt(y) + ' years');
});

test('Table A4 reports the unchanged latest estimates for Rio Grande Trains 4 and 5', () => {
  const table = rows('A', 'table-a4');
  for (const train of [4, 5]) {
    const row = table.find(r => r[0] === 'Rio Grande LNG Train ' + train);
    expect(row[5]).toContain('USD 6.7 bn');
    expect(row[5]).toContain('[108]');
  }
});

test('Figure A2 labels every completed project even when growth values coincide', () => {
  const plot = articles.A.querySelector('#figure-a2');
  const labels = [...plot.querySelectorAll('text.c-halo')].map(label => label.textContent);
  expect(labels.sort()).toEqual(titles('A', 'figure-a2').map(title => title.split(':')[0]).sort());
});
