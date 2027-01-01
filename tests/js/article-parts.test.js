'use strict';

const fs = require('node:fs');
const { JSDOM } = require('jsdom');
const { renderHtml } = require('../../build');

const read = file => fs.readFileSync('dist/' + file, 'utf8');
const sample = new JSDOM(read('data/_article-parts/index.html')).window.document;
const block = (kind, data) =>
  `<script type="application/json" data-article-part="${kind}">${JSON.stringify({ title: 'Sample', ...data })}</script>`;

test('build keeps the sample unlisted and loads assets once on pages with parts', async () => {
  expect(sample.querySelector('meta[name="robots"]').content).toBe('noindex');
  for (const file of ['sitemap.xml', 'llms.txt', 'llms-full.txt', 'index.html', 'blog/index.html']) {
    expect(read(file)).not.toContain('_article-parts');
  }
  expect(sample.querySelectorAll('link[href="/assets/css/article-parts.css"]')).toHaveLength(1);
  expect(sample.querySelectorAll('script[src]')).toHaveLength(1);
  expect(sample.querySelector('script[src]').src).toBe('/assets/js/article-parts.js');
  const plain = '<html><head><title>Plain</title></head><body>Text</body></html>';
  expect(await renderHtml(plain, {})).toBe(plain);
  expect(sample.querySelectorAll('main .ap, main .ap-appendix')).toHaveLength(7);
});

test('range and bubble geometry encode the supplied median, year and area', () => {
  const east = sample.querySelectorAll('.ap-range li')[1];
  // 48 is halfway from 18 to 78. The endpoints are 14/60 in from each end.
  expect(east.querySelector('b').style.left).toBe('50%');
  expect(east.querySelector('i').style.left).toBe('23.33%');
  expect(east.querySelector('i').style.right).toBe('23.33%');
  expect(east.textContent.replace(/\s+/g, ' ').trim()).toBe('East Basin · 32–64 L/s · Median 48 L/s Sample log B, 2024');
  const worked = sample.querySelector('.ap-worked');
  expect(worked.style.left).toBe('88.89%'); // 2024 is 8/9 of the way from 2016 to 2025.
  const diameter = node => parseFloat(node.style.getPropertyValue('--diameter'));
  const smaller = sample.querySelectorAll('.ap-lane span')[2];
  expect(diameter(worked) / diameter(smaller)).toBeCloseTo(2); // 48 / 12 = four times the area.
});

test('calendar gaps split both lines and never supply a zero or a partial moving average', async () => {
  const html = await renderHtml(block('history', {
    unit: 'm', values: { 2016: 0, 2017: 3, 2018: 6, 2020: 30, 2021: null, 2022: 3, 2023: 6, 2024: 9, 2025: 12 },
  }), {});
  const doc = new JSDOM(html).window.document;
  // 69/8 in both longer windows, 30/4 in the last five years.
  expect([...doc.querySelectorAll('label strong')].map(n => n.textContent)).toEqual(['8.63 m', '8.63 m', '7.5 m']);
  const window = doc.querySelector('.ap-w10');
  const commands = selector => window.querySelector(selector).getAttribute('d').replace(/[^ML]/g, '');
  expect(commands('.ap-value')).toBe('MLLMMLLL');
  expect(commands('.ap-moving')).toBe('MML');
  expect(window.querySelectorAll('li')).toHaveLength(10);
  expect(window.textContent).toContain('2019 · No data');
  expect(window.textContent).toContain('2023 · 6 m · Moving average No data');
  expect(window.textContent).toContain('2024 · 9 m · Moving average 6 m');
});

test('independent charts keep their own labels and reject misleading or unsafe input', async () => {
  const item = { label: 'A <em> B & C', group: 'Group', year: 2025, size: 3 };
  const chart = block('bubble', { unit: 'm', rows: [item, { ...item, worked: true }] });
  const doc = new JSDOM(await renderHtml(chart + chart, {})).window.document;
  expect(doc.querySelectorAll('.ap-lane')).toHaveLength(4); // Two coincident bubbles per chart.
  expect(doc.querySelector('em')).toBeNull();
  const ids = [...doc.querySelectorAll('[aria-labelledby]')].map(el => el.getAttribute('aria-labelledby'));
  expect(new Set(ids).size).toBe(4);
  for (const id of ids) expect(doc.getElementById(id).textContent).toContain(item.label);
  const bad = (kind, rows) => renderHtml(block(kind, { unit: 'm', rows }), {});
  await expect(bad('bubble', [item])).rejects.toThrow('one worked case');
  await expect(bad('range', [{ ...item, low: 0, median: 3, high: 2, source: 'Sample' }])).rejects.toThrow('median');
  await expect(bad('series', [{ ...item, current: true }, { ...item, href: 'javascript:alert(1)' }])).rejects.toThrow('local series link');
});
