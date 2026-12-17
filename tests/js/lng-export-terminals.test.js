const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');

const page = 'blog/lng-export-terminals-megaproject-cost-and-constraints.html';
const read = dir => fs.readFileSync(path.resolve(__dirname, '../..', dir, page), 'utf8');
const published = read('dist');
const article = new JSDOM(published).window.document.querySelector('article');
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
const rows = id => Array.from(article.querySelectorAll(`#${id} tbody tr`),
  row => Array.from(row.cells, cell => cell.textContent.trim()));

test('source and built page omit editorial notes, planning labels and social drafts', () => {
  for (const raw of [read('content'), published]) {
    const html = raw.replace('<p class="signoff">Revised draft for owner review, 17 Dec 2026</p>', '');
    expect(html).not.toMatch(/owner(?:['’]s)?\s+(?:brief|review|sign.off)|\(planned\)|for\s+LinkedIn|\[link\]/i);
    expect(html).not.toMatch(/\b(?:MP[A-Z]*\d+|MP-[A-Z]|C\d+:)/);
  }
});

test('the US range distinguishes inferred costs from published totals', () => {
  const summary = article.querySelector('.summary').textContent;
  const costs = rows('table-2');
  const us = costs.findIndex(([name]) => name === 'US Gulf Coast');
  expect(us).toBeGreaterThan(-1);
  const recent = costs.slice(us + 1).filter(([name]) => /202[2-5]\)/.test(name));
  const reported = recent.filter(row => !row[2].includes('inferred'));
  expect(reported).toHaveLength(8);
  const rates = reported.flatMap(row => row[3].replaceAll(',', '').match(/\d+/g).map(Number));
  expect([Math.min(...rates), Math.max(...rates)]).toEqual([963, 1170]);
  expect(summary).toMatch(/published cost or financing totals.*960 to 1,170/);
  expect(summary).toMatch(/Corpus Christi Stage 3.*800 per tpa/);
  expect(recent.find(([name]) => name.startsWith('Corpus Christi'))[3]).toBe('about 800');
});

test('Figure 2 gives the FID and later unit costs in Table 2 for each plotted project', () => {
  const titles = Array.from(article.querySelectorAll('#figure-2 .pt title'), node => node.textContent);
  const projects = rows('table-2').filter(row => row.length > 1 && !row[5].includes('not in Figure 2'));
  expect(titles).toHaveLength(projects.length);
  for (const [project, , , fid, latest] of projects) {
    const name = project.split(' (')[0];
    const title = titles.find(text => text.startsWith(name + ','));
    expect(title).toContain(fid.replace('about ', '') + ' USD/tpa at FID');
    if (latest !== 'n/a') expect(title).toContain(latest + ' latest');
  }
});

test('Table 5 compares AUD with AUD and uses both Prelude guidance endpoints', () => {
  const growth = (latest, fid) => '+' + Math.round((latest / fid - 1) * 100) + '%';
  const budgets = rows('table-5');
  const aplng = budgets.find(([name]) => name.startsWith('Australia Pacific'));
  expect(aplng.slice(1, 4)).toEqual(['AUD 23 bn', 'AUD 24.7 bn (2013)', growth(24.7, 23)]);
  const prelude = budgets.find(([name]) => name.startsWith('Prelude'));
  expect(prelude[3]).toBe(growth(19.3, 12.6) + ' to ' + growth(19.3, 10.8));
});

test('Table 8, Figure 9 and the text show the cost tool output as run', () => {
  const results = rows('table-8');
  const cases = [model.typical, ...model.variants];
  expect(results).toHaveLength(cases.length);
  cases.forEach((c, i) => {
    expect(results[i][0]).toBe(c.spec.name);
    expect(results[i][3]).toBe(`${fmt(c.total_usd_bn)} (${fmt(c.low_usd_bn)} to ${fmt(c.high_usd_bn)})`);
  });
  const typical = model.typical;
  const text = article.querySelector('#s5').parentElement.textContent;
  expect(text).toContain(`USD ${fmt(typical.total_usd_bn)} billion`);
  expect(text).toContain(`USD ${fmt(typical.low_usd_bn)} to ${fmt(typical.high_usd_bn)} billion`);
  expect(text).toContain(`USD ${fmt(typical.usd_per_tpa, 0)} per tpa`);
  for (const [k, q] of [['north_america', 'P50'], ['north_america', 'P80'], ['all', 'P50'], ['all', 'P80']]) {
    expect(text).toContain(`USD ${fmt(model.at_completion[k].outcomes_usd_bn[q])} billion`);
  }
  const bars = article.querySelectorAll('#figure-9 .pt');
  expect(bars).toHaveLength(model.sensitivity.length);
  model.sensitivity.forEach((b, i) => {
    expect(bars[i].querySelector('title').textContent).toMatch(new RegExp(`: ${fmt(b.low_usd_bn)} to ${fmt(b.high_usd_bn)} bn$`));
  });
  expect(article.querySelector('.summary').textContent).toContain(`USD ${fmt(typical.total_usd_bn)} billion`);
});

test('Table 7 gives every fitted factor with its range and support', () => {
  const table = rows('table-7');
  expect(table).toHaveLength(model.factors.length);
  for (const f of model.factors) {
    const row = table.find(r => r[1] === f.multiplier.toFixed(2) && r[2] === `${f.low.toFixed(2)} to ${f.high.toFixed(2)}`);
    expect(row).toBeDefined();
    expect(row[3]).toBe(String(f.projects));
    expect(row[4]).toBe(f.range_excludes_one ? 'yes' : 'no');
  }
  const m = model.model;
  expect(article.querySelector('#table-7').parentElement.textContent).toContain(`${m.n} projects, R² ${m.r_squared.toFixed(2)}`);
  expect(article.querySelector('#figure-9').textContent).not.toMatch(/Floating/);
  expect(rows('table-8').map(r => r[0]).join(' ')).not.toMatch(/floating/i);
});

test('Figure 7 and Table 6 use the completed-project record from the tool', () => {
  const dots = article.querySelectorAll('#figure-7 .pt');
  expect(dots).toHaveLength(model.overrun.north_america.n + model.overrun.outside_north_america.n);
  const note = article.querySelector('#table-6').parentElement.textContent;
  for (const k of ['north_america', 'outside_north_america']) {
    const o = model.overrun[k];
    expect(note).toContain(`${o.n} completed`);
    expect(note).toContain(`P80 ${fmt(o.quantiles.P80, 0)}%`);
  }
  for (const row of rows('table-6')) {
    const fid = Number(row[2].replaceAll(',', ''));
    const [p50, p80] = row[3].replaceAll(',', '').split(' to ').map(Number);
    expect(p50).toBeGreaterThanOrEqual(fid);
    expect(p80).toBeGreaterThanOrEqual(p50);
  }
});

test('Figure 8 splits the typical cost by area and shows the train balance', () => {
  const fig = article.querySelector('#figure-8 svg').textContent;
  const total = model.typical.total_usd_bn;
  expect(fig).toContain(`Where the USD ${fmt(total)} bn goes`);
  expect(fig).toContain(`about ${fmt(train.per_train.shaft_power_mw, 0)} MW of compression`);
  expect(fig).toContain(`about ${fmt(train.cargoes_per_year, 0)} cargoes a year`);
  const shares = Array.from(article.querySelectorAll('#figure-8 .pt title'), t => Number(t.textContent.match(/: (\d+)%/)[1]));
  expect(shares.reduce((a, b) => a + b, 0)).toBe(100);
});

test('the maps, Table 3 and Table 4 agree with the exported map layers', () => {
  const layers = csv('lng_map_layers.csv');
  const by = k => layers.filter(r => r.LAYER === k);
  const inGulf = r => Number(r.LON) >= -98.2 && Number(r.LON) <= -88.6 && Number(r.LAT) >= 25.4 && Number(r.LAT) <= 31;
  expect(article.querySelectorAll('#figure-3 .pt')).toHaveLength(layers.length + layers.filter(inGulf).length);
  [['figure-4', 'operating'], ['figure-5', 'post_fid'], ['figure-6', 'pre_fid']].forEach(([fig, k]) => {
    expect(article.querySelectorAll(`#${fig} .pt`)).toHaveLength(by(k).length + by(k).filter(inGulf).length);
  });
  const total = rows('table-3').find(r => r[0] === 'Total');
  ['operating', 'post_fid', 'pre_fid'].forEach((k, i) => {
    const sum = by(k).reduce((a, r) => a + Number(r.CAPACITY_MTPA), 0);
    expect(Math.abs(Number(total[i + 1].replaceAll(',', '')) - sum)).toBeLessThanOrEqual(0.051);
  });
  const list = rows('table-4').filter(r => r.length === 5);
  expect(list).toHaveLength(by('post_fid').length + by('pre_fid').length);
});

test('the road map lists six parts, marks this one and names the four lenses', () => {
  const map = article.querySelector('.smap');
  expect(map.id).toBe('road');
  const parts = Array.from(map.querySelectorAll('.rm-c li'), li => li.textContent);
  expect(parts.map(text => text.match(/^Part (\d):/)[1])).toEqual(['1', '2', '3', '4', '5', '6']);
  expect(map.querySelector('.rm-now [aria-current="page"]').textContent).toMatch(/^Part 1: LNG export terminals as megaprojects/);
  for (const lens of ['economics', 'strategy', 'engineering', 'solution selection']) expect(map.textContent).toContain(lens);
  const summary = article.querySelector('.summary');
  expect(Array.from(summary.querySelectorAll('h3'), h => h.textContent.replace(/^\d+\.\s*/, '').split(':')[0]))
    .toEqual(['Economics', 'Strategy', 'Engineering', 'Solution selection', 'Operations and exports', 'Data']);
});

test('house format: masthead line, tagline, series line, road map and sign-off', () => {
  expect(article.querySelector('h1 + .masthead-line').textContent).toMatch(/^The Deckhand Chronicles is the AceEngineer newsletter/);
  expect(article.querySelector('.tagline').textContent).toBe('Make engineering enjoyable again');
  expect(article.querySelector('.series-line a[href="#road"]')).not.toBeNull();
  expect(article.querySelector('#road + .signoff').textContent).toBe('Revised draft for owner review, 17 Dec 2026');
});

test('figures and tables are numbered in page order and every in-text reference resolves', () => {
  const order = sel => Array.from(article.querySelectorAll(sel), el => el.id);
  expect(order('figure[id^="figure-"]')).toEqual(Array.from({ length: 14 }, (_, i) => `figure-${i + 1}`));
  expect(order('table[id^="table-"]')).toEqual(Array.from({ length: 10 }, (_, i) => `table-${i + 1}`));
  for (const id of order('figure[id^="figure-"]')) {
    const n = id.split('-')[1];
    expect(article.querySelector(`#${id} .fig-title`).textContent).toMatch(new RegExp(`^Figure ${n}\\.`));
    expect(article.querySelector(`#${id} svg title`).textContent).toMatch(new RegExp(`^Figure ${n}\\.`));
  }
  for (const link of article.querySelectorAll('a[href^="#figure-"], a[href^="#table-"]')) {
    const id = link.getAttribute('href').slice(1);
    expect(article.querySelector(`#${id}`)).not.toBeNull();
    expect(link.textContent).toBe(id.replace('figure-', 'Figure ').replace('table-', 'Table '));
  }
  expect(article.textContent).not.toMatch(/\bhover\b/i);
});

test('every reference cited is listed, every listed reference is cited, and code links are pinned', () => {
  const cited = new Set(Array.from(article.querySelectorAll('a[href^="#ref-"]'), a => a.getAttribute('href').slice(1)));
  const listed = Array.from(article.querySelectorAll('.refs li'), li => li.id);
  for (const id of cited) expect(listed).toContain(id);
  for (const id of listed) expect(cited.has(id)).toBe(true);
  expect(article.querySelector('#ref-90 a').href).toMatch(/github\.com\/vamseeachanta\/worldenergydata\/tree\/[0-9a-f]{40}\//);
  expect(article.querySelector('#ref-101 a').href).toMatch(/github\.com\/vamseeachanta\/digitalmodel\/blob\/[0-9a-f]{40}\//);
});

test('article text has no en or em dashes', () => {
  expect(article.textContent).not.toMatch(/[\u2013\u2014]/);
});

test('Figure 1 is labelled as construction (capital) cost and points to the operating cost section', () => {
  const fig = article.querySelector('#figure-1');
  expect(fig.querySelector('svg title').textContent).toMatch(/construction \(capital\) cost/);
  expect(fig.querySelector('figcaption').textContent).toMatch(/construction \(capital\) cost.*not of the cost to run it/);
  expect(fig.querySelector('figcaption a[href="#s6"]')).not.toBeNull();
  expect(article.querySelector('#s2').textContent).toMatch(/^2\. Construction cost/);
  expect(article.querySelector('#s6').textContent).toMatch(/^6\. Operating cost/);
});

test('Figure 10 and Section 6 give the operating cost from the export economics run', () => {
  const o = econ.operating_cost;
  const titles = Array.from(article.querySelectorAll('#figure-10 .pt title'), n => n.textContent);
  expect(titles.find(t => t.startsWith('Operating cost, gas excluded'))).toContain(fmt(o.total_usd_per_mmbtu, 2));
  expect(titles.find(t => t.startsWith('Fuel and shrink'))).toContain(fmt(o.fuel_usd_per_mmbtu, 2));
  const s6 = article.querySelector('#s6').parentElement.textContent;
  expect(s6).toContain(`about USD ${fmt(o.total_usd_per_mmbtu, 1)} per MMBtu, gas excluded`);
  expect(s6).toContain(`about USD ${fmt(o.fuel_usd_per_mmbtu, 2)} per MMBtu of LNG`);
});

test('Figure 11 draws the exported US export series and the EIA forecast', () => {
  const titles = Array.from(article.querySelectorAll('#figure-11 .pt title'), n => n.textContent);
  const years = Object.keys(trade.us_exports_bcfd).concat(Object.keys(trade.us_exports_forecast_bcfd));
  expect(titles).toHaveLength(years.length);
  for (const [y, v] of Object.entries(trade.us_exports_bcfd)) expect(titles).toContain(`${y}: ${fmt(v)} Bcf/d (actual)`);
  expect(article.querySelector('#s7-volumes').parentElement.textContent).toContain(`${fmt(trade.us_exports_bcfd['2025'])} Bcf/d in 2025`);
});

test('Figure 12 region shares sum to 100% and match the text', () => {
  for (const [p, shares] of Object.entries(trade.region_share_pct)) {
    const sum = Object.values(shares).reduce((a, b) => a + b, 0);
    expect(Math.abs(sum - 100)).toBeLessThan(0.6);
    expect(article.querySelectorAll(`#figure-12 .pt title`).length).toBeGreaterThan(7);
  }
  const text = article.querySelector('#s7-where').parentElement.textContent;
  expect(text).toContain(`from ${fmt(trade.region_share_pct['2024'].Europe, 0)}% in 2024 to ${fmt(trade.region_share_pct['2025'].Europe, 0)}% in 2025`);
});

test('Table 9 and Figure 13 show each route from the export economics run', () => {
  const t9 = rows('table-9');
  expect(t9).toHaveLength(econ.routes.length);
  econ.routes.forEach((r, i) => {
    expect(t9[i][3]).toBe(fmt(r.delivered_cost_usd_per_mmbtu, 2));
    expect(t9[i][5]).toBe(fmt(r.margin_usd_per_mmbtu, 2));
  });
  expect(article.querySelectorAll('#figure-13 .pt')).toHaveLength(econ.routes.length * 3);
});

test('Table 10, Figure 14 and the summary give the payback from the export economics run', () => {
  const t10 = rows('table-10');
  expect(t10).toHaveLength(econ.payback.length);
  econ.payback.forEach((p, i) => expect(t10[i][4]).toBe(fmt(p.simple_years)));
  const years = econ.payback.map(p => p.simple_years);
  const lo = Math.floor(Math.min(...years)), hi = Math.round(Math.max(...years));
  const summary = article.querySelector('.summary').textContent;
  expect(summary).toContain(`about ${lo} to ${hi} years of exports repay`);
  expect(summary).toContain(`fee of about USD ${fmt(econ.breakeven.discounted_fee_usd_per_mmbtu, 2)} per MMBtu`);
  expect(article.querySelectorAll('#figure-14 .pt')).toHaveLength(econ.payback.length);
});

test('the build times in Section 3 match the project table', () => {
  const text = article.querySelector('#s3').parentElement.textContent;
  const months = Object.fromEntries(trade.build_times.map(b => [b.LNG_PROJECT_ID, b.MONTHS]));
  expect(text).toContain(`Cameron LNG took ${months.cameron_lng_t1_3} months and Golden Pass ${months.golden_pass_lng}`);
  expect(text).toContain(`Plaquemines Phase 1 ${months.plaquemines_p1}`);
});
