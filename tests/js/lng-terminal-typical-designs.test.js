const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');

const page = 'blog/what-an-lng-terminal-looks-like-typical-designs.html';
const seriesPage = 'blog/lng-and-ai-data-center-megaproject-series.html';
const root = path.resolve(__dirname, '../..');
const read = (dir, file = page) => fs.readFileSync(path.join(root, dir, file), 'utf8');
const doc = html => new JSDOM(html).window.document;
const article = doc(read('dist')).querySelector('article');
const rows = id => Array.from(article.querySelectorAll(`#${id} tbody tr:not(.grp)`),
  row => Array.from(row.cells, cell => cell.textContent.trim()));
const num = text => Number(text.replace(/,/g, ''));

test('source and built pages carry no planning labels, dashes or internal notes', () => {
  for (const html of [read('content'), read('dist'), read('content', seriesPage), read('dist', seriesPage)]) {
    expect(html).not.toMatch(/owner(?:['’]s)?\s+(?:brief|review|sign.off)|\(planned\)|for\s+LinkedIn|\[link\]/i);
    expect(html).not.toMatch(/\b(?:MP[A-Z]*\d+|LNGSER\d*)\b/);
    expect(html).not.toMatch(/[–—]/);
  }
});

test('Table 3 storage days follow from tank volume, capacity and 2.222 m3 per tonne', () => {
  const table = rows('table-3');
  expect(table.length).toBe(5);
  for (const [, tanks, total, mtpa, days] of table) {
    const [n, size] = tanks.split(' × ').map(num);
    expect(n * size).toBe(num(total));
    expect((num(total) / (num(mtpa) * 1e6 / 365 * 2.222)).toFixed(1)).toBe(days);
  }
});

test('Table 4 calls per mtpa and per berth follow from the stated calls', () => {
  for (const [, calls, mtpa, perMtpa, berths, perBerth] of rows('table-4')) {
    const [lo, hi = lo] = calls.split(' to ').map(num);
    const fmt = (a, b, d) => (a === b ? a.toFixed(d) : `${a.toFixed(d)} to ${b.toFixed(d)}`);
    expect(perMtpa).toBe(fmt(lo / num(mtpa), hi / num(mtpa), 1));
    expect(perBerth).toBe(fmt(lo / num(berths), hi / num(berths), 0));
  }
});

test('Table 5 area per mtpa and hectares follow from acres and capacity', () => {
  for (const [, acres, , mtpa, perMtpa, ha] of rows('table-5')) {
    const rate = num(acres) / num(mtpa);
    expect(rate.toFixed(1)).toBe(perMtpa);
    expect((rate * 0.404686).toFixed(1)).toBe(ha);
  }
});

test('Figure 4 plots one dot per Table 6 phase with the same train size', () => {
  const table = rows('table-6');
  const dots = Array.from(article.querySelectorAll('#figure-4 .pt title'), t => t.textContent);
  expect(table.length).toBe(31);
  expect(dots.length).toBe(table.length);
  for (const [name, , cap, trains, perTrain] of table) {
    expect((num(cap) / num(trains)).toFixed(2).replace(/\.?0+$/, '')).toBe(perTrain);
    expect(dots.some(t => t.startsWith(name + ',') && t.includes(`${perTrain} mtpa per train`))).toBe(true);
  }
  const large = table.filter(r => num(r[4]) >= 3 && !/FLNG|Arctic|Tortue/.test(r[0])).length;
  expect(large).toBe(25);
});

test('series map marks this part and links only pages that exist', () => {
  const map = article.querySelector('nav.rmt');
  expect(map.querySelectorAll('li')).toHaveLength(6);
  expect(map.querySelector('[aria-current="page"]').textContent).toContain('Part 3');
  for (const a of map.querySelectorAll('a')) {
    expect(fs.existsSync(path.join(root, 'dist/blog', a.getAttribute('href')))).toBe(true);
  }
  const series = doc(read('dist', seriesPage)).querySelector('article');
  for (const a of series.querySelectorAll('table a')) {
    expect(fs.existsSync(path.join(root, 'dist/blog', a.getAttribute('href')))).toBe(true);
  }
  expect(series.querySelectorAll('#table-1 tbody tr')).toHaveLength(6);
  expect(series.querySelectorAll('#table-2 tbody tr')).toHaveLength(6);
});
