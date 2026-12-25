const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');

const page = 'blog/what-an-lng-terminal-looks-like-typical-designs.html';
const appendixD = 'blog/lng-series-appendix-d-method-limits-and-sources.html';
const root = path.resolve(__dirname, '../..');
const read = (dir, file = page) => fs.readFileSync(path.join(root, dir, file), 'utf8');
const doc = html => new JSDOM(html).window.document;
const article = doc(read('dist')).querySelector('article');
const rows = id => Array.from(article.querySelectorAll(`#${id} tbody tr:not(.grp)`),
  row => Array.from(row.cells, cell => cell.textContent.trim()));
// A table cell as a number. Blank, 'n/a' or any other text is refused, so an emptied cell fails loudly.
const num = text => {
  if (!/^\d{1,3}(,\d{3})*(\.\d+)?$|^\d+(\.\d+)?$/.test(text)) throw new Error(`not a number: "${text}"`);
  return Number(text.replace(/,/g, ''));
};

test('source and built pages carry no planning labels, dashes or internal notes', () => {
  for (const html of [read('content'), read('dist')]) {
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
  expect(rows('table-4')).toHaveLength(5);
  for (const [, calls, mtpa, perMtpa, berths, perBerth] of rows('table-4')) {
    const [lo, hi = lo] = calls.split(' to ').map(num);
    const fmt = (a, b, d) => (a === b ? a.toFixed(d) : `${a.toFixed(d)} to ${b.toFixed(d)}`);
    expect(perMtpa).toBe(fmt(lo / num(mtpa), hi / num(mtpa), 1));
    expect(perBerth).toBe(fmt(lo / num(berths), hi / num(berths), 0));
  }
});

test('Table 5 area per mtpa and hectares follow from acres and capacity', () => {
  expect(rows('table-5')).toHaveLength(4);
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

test('Section 3 states the carrier loads that Table 3 gives for a 174,000 m3 carrier', () => {
  const loads = rows('table-3').map(([name, , total]) => [name, num(total) / 174000]);
  const commonwealth = loads.find(([name]) => name === 'Commonwealth')[1];
  const others = loads.filter(([name]) => name !== 'Commonwealth').map(([, v]) => v);
  const text = article.querySelector('#s3').parentElement.textContent;
  expect(text).toContain(`Total storage fills ${commonwealth.toFixed(1)} carriers of 174,000 m³ at Commonwealth`
    + ` and ${Math.min(...others).toFixed(1)} to ${Math.max(...others).toFixed(1)} at the other four.`);
  expect(text).not.toMatch(/two or more carriers/);
});

test('the page is Part 7 of the LNG export terminals series and its road map links only published pages', () => {
  expect(article.querySelector('.label').textContent).toMatch(/LNG export terminals, Part 7$/);
  expect(article.querySelector('.series-line').textContent).toMatch(/^Part 7 of the series LNG export terminals\./);
  const map = article.querySelector('#road');
  expect(map.querySelector('[aria-current="page"]').textContent).toMatch(/^Part 7: /);
  const parts = Array.from(map.querySelectorAll('.rm-c li'), li => Number(li.textContent.match(/^Part (\d):/)[1]));
  expect(parts.sort()).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
  for (const a of article.querySelectorAll('a[href*=".html"]:not([href*="://"])')) {
    expect(fs.existsSync(path.join(root, 'dist/blog', a.getAttribute('href').split('#')[0]))).toBe(true);
  }
  const text = article.textContent;
  expect(text).not.toMatch(/coming soon|LNG series, Part 3|Part 4 of this series|Parts 1 and 2, not here|six parts/i);
  expect(text).toContain('Part 6, on why terminals overrun, is in preparation');
  expect(text).toContain('Part 8 of this series, now planned');
});

test('every source is cited by its Appendix D number with the same text', () => {
  const full = new Map(Array.from(doc(read('dist', appendixD)).querySelectorAll('.refs li'), li => [li.id, li.textContent]));
  const cited = new Set(Array.from(article.querySelectorAll('a[href^="#ref-"]'), a => a.getAttribute('href').slice(1)));
  const listed = Array.from(article.querySelectorAll('.refs li'));
  expect(listed.map(li => li.id).sort()).toEqual([...cited].sort());
  for (const li of listed) expect(li.textContent).toBe(full.get(li.id));
  for (const a of article.querySelectorAll('a[href^="#ref-"]')) expect(a.textContent).toBe(`[${a.getAttribute('href').slice(5)}]`);
  expect(article.textContent).toContain(`The full list of ${full.size} sources is in Appendix D.`);
});
