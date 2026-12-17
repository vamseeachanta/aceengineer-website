const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');

const page = 'blog/lng-export-terminals-megaproject-cost-and-constraints.html';
const read = dir => fs.readFileSync(path.resolve(__dirname, '../..', dir, page), 'utf8');
const published = read('dist');
const article = new JSDOM(published).window.document.querySelector('article');
const rows = id => Array.from(article.querySelectorAll(`#${id} tbody tr`),
  row => Array.from(row.cells, cell => cell.textContent.trim()));

test('source and built page omit editorial notes, planning labels and social drafts', () => {
  for (const html of [read('content'), published]) {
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

test('Table 6 and Figure 4 apply each factor once to the sanctioned plant cost', () => {
  const base = 10 * 1050 / 1000; // mtpa × USD/tpa to USD billion
  const cases = [
    ['Overrun after FID', base * 1.35],
    ['Brownfield expansion', base * 700 / 1050],
    ['Remote site', base * 1.30],
    ['Feed pipeline', base * (15.9 + 1.1) / 15.9],
  ];
  const table = rows('table-6');
  const bars = article.querySelectorAll('#figure-4 .pt');
  expect(table).toHaveLength(cases.length);
  expect(bars).toHaveLength(cases.length);
  cases.forEach(([name, cost], index) => {
    const value = cost.toFixed(1);
    expect([table[index][0], table[index][3]]).toEqual([name, value]);
    const bar = bars[index];
    expect(bar.previousElementSibling.textContent).toBe(name);
    expect(bar.querySelector('text').textContent).toBe(value);
    expect(bar.querySelector('title').textContent).toContain(value + ' bn');
    expect(article.querySelector('#f4-d').textContent).toContain(value + ' billion');
  });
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
    .toEqual(['Economics', 'Strategy', 'Engineering', 'Solution selection', 'Data']);
});

test('Table 3 and Figure 3 agree and their capacity total adds up', () => {
  const body = rows('table-3').filter(row => row.length === 7);
  const projects = body.filter(row => !row[0].startsWith('Total'));
  const stated = projects.map(row => Number(row[3])).filter(Number.isFinite);
  const total = stated.reduce((a, b) => a + b, 0);
  expect(projects).toHaveLength(12);
  expect(stated).toHaveLength(9);
  expect(body.find(row => row[0].startsWith('Total'))[3]).toBe(total.toFixed(1));
  expect(article.querySelectorAll('#figure-3 .pt')).toHaveLength(12);
  expect(article.querySelector('.summary').textContent).toContain(total.toFixed(1) + ' mtpa');
  expect(article.querySelector('#f3-d').textContent).toContain(total.toFixed(1) + ' mtpa');
});

test('house format: masthead line, tagline, series line, road map and sign-off', () => {
  expect(article.querySelector('h1 + .masthead-line').textContent).toMatch(/^The Deckhand Chronicles is the AceEngineer newsletter/);
  expect(article.querySelector('.tagline').textContent).toBe('Make engineering enjoyable again');
  expect(article.querySelector('.series-line a[href="#road"]')).not.toBeNull();
  expect(article.querySelector('#road + .signoff').textContent).toMatch(/^Approved: Vamsee Achanta, \d{1,2} \w{3} 2026$/);
});

test('figures and tables are numbered in page order and every in-text reference resolves', () => {
  const order = sel => Array.from(article.querySelectorAll(sel), el => el.id);
  expect(order('figure[id^="figure-"]')).toEqual(['figure-1', 'figure-2', 'figure-3', 'figure-4']);
  expect(order('table[id^="table-"]')).toEqual(['table-1', 'table-2', 'table-3', 'table-4', 'table-5', 'table-6']);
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

test('Table 4 sanctioned total adds up and the data source is linked', () => {
  const table = rows('table-4');
  const totalRow = table.findIndex(row => row[0].startsWith('Total'));
  const sum = table.slice(0, totalRow).filter(row => row.length === 5)
    .reduce((a, row) => a + Number(row[3].replace('about ', '')), 0);
  expect(table[totalRow][3]).toBe('about ' + sum.toFixed(1));
  expect(article.querySelector('#ref-90 a').href).toMatch(/github\.com\/vamseeachanta\/worldenergydata\/blob\/7238b93ded38ba3bf3669fc112134cd70e31163c\/.*MEGAPROJECTS_LNG_EXPORT_TERMINALS\.md$/);
});
