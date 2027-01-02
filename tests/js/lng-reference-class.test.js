// LNG overrun reference class article: the numbers in the prose, tables and
// charts must follow from Table 1 and Table 2, and no internal material ships.
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const file = path.resolve(__dirname, '../../content/blog/why-lng-terminals-overrun-reference-class.html');
const html = fs.readFileSync(file, 'utf8');
const doc = new JSDOM(html).window.document;

// Spreadsheet PERCENTILE.INC: rank h = (n - 1) p, linear between neighbours.
function percentile(values, p) {
  const v = [...values].sort((a, b) => a - b);
  const h = (v.length - 1) * p;
  const i = Math.floor(h);
  return i + 1 >= v.length ? v[i] : v[i] + (h - i) * (v[i + 1] - v[i]);
}
const round1 = x => Math.round(x * 10) / 10;
// Numbers in a cell, keeping a leading minus (ASCII or U+2212) so an underrun reads as negative.
// A hyphen right after a digit or a decimal point is a range dash, not a sign.
const numbers = text => (text.match(/(?<![\d.])[-\u2212]?\d+(?:\.\d+)?/g) || []).map(t => Number(t.replace('\u2212', '-')));

function rows(id) {
  return [...doc.querySelectorAll(`#${id} tbody tr`)].map(tr => [...tr.cells].map(td => td.textContent.trim()));
}

// Table 1 growth cell: "+47.6%" or "+15.6% to +32%"; low, high and central (midpoint, one decimal).
const cost = rows('table-1').map(cells => {
  const [low, high = low] = numbers(cells[4]);
  return { name: cells[0].replace(/\s*\*?\s*\(\d{4}\)$/, ''), low, high, central: round1((low + high) / 2) };
});
// Table 2 slip cell: "24" or "24 to 36".
const slip = rows('table-2').map(cells => {
  const [low, high = low] = numbers(cells[3]);
  return { low, high, central: (low + high) / 2 };
});
const central = cost.map(r => r.central);
const pct = p => ({
  central: percentile(central, p),
  low: percentile(cost.map(r => r.low), p),
  high: percentile(cost.map(r => r.high), p),
  slip: percentile(slip.map(r => r.central), p),
});

test('class sizes match the tables', () => {
  expect(cost).toHaveLength(18);
  expect(slip).toHaveLength(19);
  expect(doc.querySelector('#table-1 caption').textContent).toContain('18 projects');
  expect(doc.querySelector('#table-2 caption').textContent).toContain(`${slip.length} projects`);
});

test('Table 4 follows from Tables 1 and 2', () => {
  const table4 = rows('table-4');
  expect(table4.length).toBeGreaterThan(5);
  for (const [level, centralCell, rangeCell, slipCell] of table4) {
    const p = Number(level.replace('P', '')) / 100;
    const q = pct(p);
    expect(numbers(centralCell)[0]).toBe(Math.round(q.central));
    expect(numbers(rangeCell)).toEqual([Math.round(q.low), Math.round(q.high)]);
    expect(Number(slipCell)).toBe(Math.round(q.slip));
  }
});

test('summary, worked example and Figure 1 agree with the P50 and P80', () => {
  const p50 = Math.round(pct(0.5).central);
  const p80 = Math.round(pct(0.8).central);
  const summary = doc.querySelector('.summary').textContent;
  expect(summary).toContain(`about ${p50}% above its FID estimate for a P50 outcome, and about ${p80}% above it for P80`);
  const late = slip.filter(r => r.central > 0).length;
  expect(summary).toContain(`${late} of ${slip.length} projects with a public plan started late`);

  const fig1 = doc.querySelector('#figure-1 svg').textContent;
  expect(fig1).toContain(`P50 ${p50}%`);
  expect(fig1).toContain(`P80 ${p80}%`);
  expect(doc.querySelector('#figure-3 svg').textContent).toContain(`P80: +${p80}%`);

  // Figure 1 rows are ranked by central value and carry the same values as Table 1.
  const labels = [...doc.querySelectorAll('#figure-1 g.pt text')].map(t => Number(t.textContent.replace('%', '')));
  expect(labels).toEqual([...central].sort((a, b) => a - b));

  // Worked example: USD 10.5 billion times (1 + uplift), one decimal.
  const example = rows('table-5');
  expect(Number(example[1][2])).toBe(round1(10.5 * (1 + pct(0.5).central / 100)));
  expect(Number(example[2][2])).toBe(round1(10.5 * (1 + pct(0.8).central / 100)));
});

test('no internal or unfinished material in the public page', () => {
  const text = doc.body.textContent;
  for (const banned of [/\[link\]/i, /owner review/i, /owner's brief/i, /for linkedin/i, /\bdesk\//, /\b(MPLNG|MPDS|WIND)\d/i, /\bMP-P\b/, /\bLNG 1\b/]) {
    expect(text).not.toMatch(banned);
  }
  expect(doc.querySelector('.li-box, .signoff')).toBeNull();
});

test('the number reader keeps signs and ranges', () => {
  expect(numbers('+15.6% to +32%')).toEqual([15.6, 32]);
  expect(numbers('\u22125%')).toEqual([-5]);
  expect(numbers('-5% to +3%')).toEqual([-5, 3]);
  expect(numbers('12-18')).toEqual([12, 18]);
  expect(numbers('n/a')).toEqual([]);
});

// The series map and cross-references follow the published road map on Part 1.
test('series label, series map and part numbers match the published series', () => {
  const part1 = new JSDOM(fs.readFileSync(path.resolve(__dirname, '../../content/blog/lng-export-terminals-megaproject-cost-and-constraints.html'), 'utf8')).window.document;
  // Part 1's road map: "Part N: title." when published, "Part N: title; in preparation." or "; planned." when not.
  const road = new Map([...part1.querySelectorAll('#road li li')].map(li => {
    const m = li.textContent.trim().match(/^Part (\d+): (.*?)(; (?:in preparation|planned))?\.?$/);
    return [Number(m[1]), { title: m[2], published: !m[3] }];
  }));
  const title = doc.querySelector('h1').textContent.trim();
  const own = [...road].find(([, r]) => r.title === title)[0];
  expect(own).toBe(6);
  expect(doc.querySelector('.label').textContent.trim()).toBe(`Energy Street \u00b7 Megaprojects \u00b7 LNG export terminals, Part ${own}`);

  const map = [...doc.querySelectorAll('aside.series li')].map(li => {
    const m = li.textContent.trim().match(/^Part (\d+): (.*?)(; (?:in preparation|planned))?\.?( You are here\.)?$/);
    return { n: Number(m[1]), title: m[2], link: li.querySelector('a') };
  });
  expect(map.map(r => r.n)).toEqual([...road.keys()].sort((x, y) => x - y));
  for (const { n, title: t, link } of map) {
    expect(t).toBe(road.get(n).title);
    // Every other published part is linked; this part and unpublished parts are not.
    expect(Boolean(link)).toBe(n !== own && road.get(n).published);
  }
  const partNo = start => [...road].find(([, r]) => r.title.startsWith(start))[0];
  const s8 = doc.querySelector('#s8').closest('section').textContent;
  expect(s8).toContain(`Part ${partNo('Choosing the solution')} of the series will cover solution selection`);
  expect(s8).toContain(`Part ${partNo('The sanctioned pipeline')} of the series, on the sanctioned pipeline`);
  // Every "Part N" the page names exists in the published series.
  for (const m of doc.body.textContent.matchAll(/\bPart (\d+)\b/g)) expect(road.has(Number(m[1]))).toBe(true);
});

test('Woodfibre currency is marked assumed, not stated as fact', () => {
  const ref = doc.getElementById('ref-52').textContent;
  expect(ref).not.toMatch(/owner's statement/);
  expect(ref).toContain('Currency not stated; assumed US dollars');
  expect(ref).toContain('US$');
  expect(doc.querySelector('a[href="https://www.enbridge.com/media-center/news/details?id=123859"]')).not.toBeNull();
  const body = doc.body.textContent;
  expect(body).toContain('the source gives no currency, and US dollars are assumed');
  expect(body).toContain('fixed-price (lump-sum) EPC contract');
});
