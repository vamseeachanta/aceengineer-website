/**
 * Mudmat installation weather windows and standby (rewritten to the article standard, 1 Jan 2027).
 * Reads the built page in dist/ (run `npm run build` first). The window screen on the page must
 * reproduce Table 4 from the embedded January 2024 record, and the page keeps the standard's shape.
 */
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { JSDOM } = require('jsdom');

const html = fs.readFileSync(path.resolve(__dirname, '../../dist/blog/mudmat-installation-weather-windows.html'), 'utf8');
const doc = new JSDOM(html).window.document;
const article = doc.querySelector('article');

// Run the calculation part of the tool script without a document.
const context = {};
vm.runInNewContext(doc.getElementById('ww-tool-js').textContent, context);
const { WW } = context;

const cells = row => Array.from(row.cells, c => c.textContent.trim());
const words = node => node.textContent.trim().split(/\s+/).filter(w => /\w/.test(w)).length;

test('the window screen reproduces every row of Table 4', () => {
  const rows = Array.from(doc.querySelectorAll('#table-4 tbody tr'), cells);
  expect(rows).toHaveLength(6);
  for (const [, alpha, trigger, s12, s18, s24, p90, wait23] of rows) {
    const got = [12, 18, 24].map(w => WW.screen(2.5, Number(alpha), w));
    expect({ alpha, trigger: got[0].trigger.toFixed(3) }).toEqual({ alpha, trigger });
    expect(got.map(r => String(r.starts))).toEqual([s12, s18, s24]);
    expect(got.map(r => r.p90).join(' / ')).toBe(p90);
    expect(got.map(r => String(WW.waitFrom(r, 176)))).toEqual([wait23, wait23, wait23]);
  }
});

test('the worked case shown before any input matches the screen', () => {
  const r = WW.screen(2.5, 0.85, 12);
  expect([r.starts, r.testable, r.min, r.p50, r.p90, r.mean.toFixed(1), WW.waitFrom(r, 176)])
    .toEqual([176, 245, 0, 0, 24, '6.0', 33]);
  expect(doc.getElementById('ww-answer').textContent).toBe(
    'Trigger 2.125 m, 12 h window: 176 of 245 arrival times start at once; the median wait is 0 h, ' +
    'the mean 6.0 h and P90 24 h. A vessel ready at 00:00 UTC on 23 January waits 33 h.');
  const bars = Array.from(doc.querySelectorAll('#ww-chart li > span:first-child'), s => s.textContent);
  expect(bars).toEqual(['Project case: 2.125 m, 12 h · 0–24 h · Median 0 h', 'No forecast factor: 2.5 m, 12 h · 0–15 h · Median 0 h']);
});

test('outside the tested range the screen gives no number', () => {
  expect(WW.screen(2.6, 0.85, 12).error).toMatch(/1\.0 to 2\.5 m/);
  expect(WW.screen(2.5, 0.4, 12).error).toMatch(/0\.5 to 1\.0/);
  expect(WW.screen(2.5, 0.85, 15).error).toMatch(/12, 18 or 24/);
  expect(WW.waitFrom(WW.screen(2.5, 0.85, 12), 245)).toBeNull();
});

test('the page keeps the article standard: short main text, folds A to L, no price', () => {
  const main = article.cloneNode(true);
  main.querySelectorAll('details, figure, script, style, svg, form').forEach(n => n.remove());
  expect(words(main)).toBeLessThanOrEqual(750);
  const summary = main.querySelector('#summary');
  expect(words(summary)).toBeLessThanOrEqual(120);
  expect(article.querySelector('#summary figure.ap-range')).not.toBeNull();
  const letters = Array.from(article.querySelectorAll('details.ap-appendix > summary'), s => s.textContent.match(/^Appendix ([A-Z])\./)[1]);
  expect(letters.join('')).toBe('ABCDEFGHIJKL');
  expect(article.querySelector('details.ap-appendix:last-of-type summary').textContent).toBe('Appendix L. References');
  expect(article.querySelector('#appendix-k').closest('details').textContent).toContain('weather_window');
  expect(article.querySelector('#appendix-k').closest('details').querySelector('a[href="/mcp/"]')).not.toBeNull();
  expect(article.textContent).not.toMatch(/USD|\$\s?\d/);
  expect(article.querySelectorAll('.tool-notice')[0].textContent).toBe('Screening result. Verify with a qualified engineer before use.');
});
