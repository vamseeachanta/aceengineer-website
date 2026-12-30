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

// Source 90: worldenergydata megaprojects_lng_export_terminals.csv at 91b2b036, the project table of the whole series.
const series = (() => {
  const [head, ...lines] = fs.readFileSync(path.join(root,
    'assets/articles/lng-export-terminals-megaproject-cost-and-constraints/data/lng_train_sizes.csv'), 'utf8').trim().split('\n');
  const keys = head.split(',');
  return lines.map(line => Object.fromEntries(line.split(',').map((v, i) => [keys[i], v])));
})();
const perTrain = (cap, trains) => (cap / trains).toFixed(2).replace(/\.?0+$/, '');
const median = xs => { const s = [...xs].sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const phases = () => {
  const out = { large: [], small: [], float: [] };
  for (const r of series.filter(r => r.CAPACITY_MTPA !== '' && r.TRAINS !== '')) {
    if (!/^[1-9]\d*$/.test(r.TRAINS)) throw new Error(`not a train count: "${r.TRAINS}"`);
    const cap = num(r.CAPACITY_MTPA), trains = Number(r.TRAINS), v = cap / trains;
    const group = /^(floating|nearshore)$/.test(r.CONCEPT) ? 'float' : v >= 3 ? 'large' : 'small';
    out[group].push({ ...r, v });
  }
  for (const g of Object.values(out)) g.sort((a, b) => b.v - a.v || (a.LNG_PROJECT < b.LNG_PROJECT ? -1 : 1));
  return out;
};

test('Table 6 lists every phase of the series project table (source 90) that has a capacity and a train count', () => {
  expect(series).toHaveLength(66);
  const g = phases();
  const expected = [...g.large, ...g.small, ...g.float].map(r => [r.LNG_PROJECT, r.COUNTRY, r.CAPACITY_MTPA, r.TRAINS,
    perTrain(num(r.CAPACITY_MTPA), Number(r.TRAINS)), `${r.FID_YEAR || 'n/a'}, ${r.DEVELOPMENT_TYPE || 'n/a'}`]);
  expect(expected).toHaveLength(55);
  expect(rows('table-6')).toEqual(expected);
  const heads = Array.from(article.querySelectorAll('#table-6 tr.grp'), tr => tr.textContent.trim());
  expect(heads).toEqual([`Onshore, large trains (${g.large.length})`, `Onshore, midscale and small trains (${g.small.length})`,
    `Floating and nearshore (${g.float.length})`]);
  const cameron = series.find(r => r.LNG_PROJECT_ID === 'cameron_lng_t1_3');
  expect(rows('table-6').find(r => r[0] === cameron.LNG_PROJECT).slice(2, 5)).toEqual(['13.5', '3', '4.5']);
});

test('Figure 4 plots one dot per Table 6 phase with the same train size', () => {
  const table = rows('table-6');
  const dots = Array.from(article.querySelectorAll('#figure-4 .pt title'), t => t.textContent);
  expect(dots.length).toBe(table.length);
  for (const [name, country, cap, trains, size] of table) {
    expect(perTrain(num(cap), num(trains))).toBe(size);
    const unit = trains === '1' ? '1 train' : `${trains} trains`;
    expect(dots).toContain(`${name}, ${country}: ${cap} mtpa in ${unit}, ${size} mtpa per train`);
  }
  const caption = article.querySelector('#figure-4 figcaption').textContent;
  expect(caption).toContain(`Capacity per train by build concept, ${table.length} project phases`);
  const unplotted = series.filter(r => r.CAPACITY_MTPA === '' || r.TRAINS === '').length;
  expect(caption).toContain(`The ${unplotted} projects with no train count in the table are not plotted.`);
  const t = id => series.find(r => r.LNG_PROJECT_ID === id).TRAINS;
  expect(caption).toContain(`Calcasieu Pass (${t('calcasieu_pass')} trains), Plaquemines (${t('plaquemines_p1')} and ${t('plaquemines_p2')})`
    + ` and CP2 (${t('cp2_lng_p1')} and ${t('cp2_lng_p2')}) are plotted`);
  expect(caption).not.toMatch(/leaves their train counts blank/);
});

test('the summary, Table 1 and Section 9 state the large-train count, range and median of source 90', () => {
  const g = phases();
  const all = g.large.length + g.small.length + g.float.length;
  const vs = g.large.map(r => r.v);
  const lo = String(Math.min(...vs)), hi = String(Math.max(...vs)), med = median(vs).toFixed(1);
  expect([g.large.length, all, lo, hi, med]).toEqual([38, 55, '3.25', '8', '5.2']);
  const summary = article.querySelector('#summary').parentElement.textContent;
  expect(summary).toContain(`In the series' project table, ${g.large.length} of the ${all} phases with both a capacity and a train count`
    + ` use onshore trains of ${lo} to ${hi} mtpa. The median is ${med} mtpa`);
  const row = rows('table-1').find(r => r[0] === 'Train size, large onshore');
  expect(row[1]).toBe(`${lo} to ${hi} mtpa; median ${med} mtpa (${g.large.length} phases)`);
  expect(row[3]).toBe('[90]');
  const s9 = article.querySelector('#s9').parentElement.textContent;
  expect(s9).toContain(`Onshore trains of ${lo} to ${hi} mtpa make up ${g.large.length} of the ${all} phases in Table 6.`);
  expect(article.textContent).not.toMatch(/25 of the 31|31 project phases|median 4\.5/);
});

test('the nitrogen-expander 30% figure cites the listed Linde paper', () => {
  const row = rows('table-2').find(r => r[0] === 'Nitrogen expander');
  expect(row[1]).toContain('about 30% more power');
  expect(row[3]).toContain('[135]');
  const ref = doc(read('dist', appendixD)).querySelector('#ref-135').textContent;
  expect(ref).toMatch(/Small-scale LNG: what refrigeration technology is the best\?.*March 2014/);
  expect(ref).toContain('https://www.digitalrefining.com/article/1000909/139');
  expect(article.textContent).not.toMatch(/7238b93|curated table, 38 phases/);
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

test('Table 2 and Section 6 claim only what Linde (137) and JPT (173) state', () => {
  const mfc = rows('table-2').find(r => r[0] === 'Mixed fluid cascade (Linde)');
  expect(mfc[1]).toBe('Three refrigeration cycles; the liquefaction and subcooling cycles use mixed refrigerants,'
    + ' and the pre-cooling cycle uses propane or, in the arctic version built at Hammerfest, a third mixed refrigerant.');
  expect(mfc[2]).not.toMatch(/Snøhvit/);
  expect(mfc[3]).toContain('[137]');
  const cascade = rows('table-2').find(r => r[0] === 'Optimized Cascade (ConocoPhillips)');
  expect(cascade[1]).toContain('Can be arranged as two parallel strings in one train.');
  const text = article.textContent;
  expect(text).toContain('Cedar LNG is a 3.3 mtpa floating plant at Kitimat that will run on renewable electricity from BC Hydro [173].');
  expect(text).not.toMatch(/moored at the shore|Three mixed refrigerant cycles|per hour per berth/);
  expect(text).toContain('About 12,000 m³ per hour per carrier at Calcasieu Pass');
});

test('JSON-LD wordCount is the word count of the source article without SVG, script or style', () => {
  const source = doc(read('content'));
  const stated = JSON.parse(source.querySelector('script[type="application/ld+json"]').textContent).wordCount;
  const body = source.querySelector('article').cloneNode(true);
  body.querySelectorAll('svg, script, style').forEach(e => e.remove());
  expect(Number(stated)).toBe(body.textContent.trim().split(/\s+/).length);
});
