const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');

const read = file => fs.readFileSync(path.join(__dirname, '../../dist', file), 'utf8');
const series = 'series/landman-work.html';
const article = 'blog/mineral-royalty-and-working-interests.html';
const documentFor = file => new JSDOM(read(file), { url: 'https://www.aceengineer.com/' + file }).window.document;
const post = documentFor(article);
const rows = selector => [...post.querySelectorAll(selector)].map(row =>
  [...row.cells].map(cell => cell.textContent.trim()));
const number = n => Math.round(n).toLocaleString('en-US');
const dollars = n => '$' + number(n);

test('the blog, road map, article and source links resolve in the built site', () => {
  const blog = documentFor('blog/index.html');
  const map = documentFor(series);
  const sitemap = read('sitemap.xml');
  for (const doc of [map, post]) {
    expect([...blog.links].some(link => link.href === doc.URL)).toBe(true);
    expect(sitemap).toContain('<loc>' + doc.URL + '</loc>');
    for (const link of doc.querySelectorAll('article a[href]')) {
      const url = new URL(link.href);
      if (url.origin !== doc.location.origin) continue;
      const file = url.pathname.slice(1) + (url.pathname.endsWith('/') ? 'index.html' : '');
      if (url.hash) {
        const target = file === series ? map : file === article ? post : documentFor(file);
        expect(target.getElementById(url.hash.slice(1))).not.toBeNull();
      } else expect(read(file).length).toBeGreaterThan(0);
    }
  }
  expect(map.querySelector('#interests a').href).toBe(post.URL);
  for (const part of map.querySelectorAll('dl:not(.inventory) dd')) {
    expect(part.querySelector('a[href^="https:"]')).not.toBeNull();
    expect(part.querySelector('a[href^="#"]')).not.toBeNull();
  }
});

// The monthly extract has unquoted numeric fields and one state report URL per row.
const [header, ...months] = read('assets/data/landman-royalty.csv').trim().split('\n').map(line => line.split(','));
const sum = values => values.reduce((a, b) => a + b, 0);
const yearly = column => [2024, 2025].map(year =>
  sum(months.filter(([month]) => month.startsWith(String(year))).map(row => Number(row[column]))));
const combine = (a, b) => a.map((value, i) => value + b[i]);
const oil = combine(yearly(1), yearly(4));
const days = combine(yearly(2), yearly(5));

test('the published annual volumes and well-days sum the monthly report columns', () => {
  expect(header).toEqual(['month', 'oil_bbl_27921', 'days_27921', 'runs_bbl_27921',
    'oil_bbl_27922', 'days_27922', 'runs_bbl_27922', 'source_pdf']);
  expect(months).toHaveLength(24);
  months.forEach((row, i) => {
    const month = new Date(Date.UTC(2024, i, 1)).toISOString().slice(0, 7);
    expect(row[0]).toBe(month);
    expect(row[7]).toBe('https://www.dmr.nd.gov/oilgas/mpr/' + month.replace('-', '_') + '.pdf#page=3');
  });
  expect(rows('#production tbody tr, #production tfoot tr')).toEqual([
    ['27921', ...yearly(1).map(number), ...yearly(2).map(number)],
    ['27922', ...yearly(4).map(number), ...yearly(5).map(number)],
    ['Total', ...oil.map(number), ...days.map(number)],
  ]);
});

test('both lines in the production chart follow the monthly totals', () => {
  const lines = post.querySelectorAll('figure polyline');
  // Read the plotted values using the zero and upper ticks of each vertical axis.
  for (const [line, column, zero, upper, maximum] of [[lines[0], 1, 140, 40, 2000], [lines[1], 2, 300, 200, 80]]) {
    const points = line.getAttribute('points').split(' ');
    const plotted = points.map(point => Math.round((zero - Number(point.split(',')[1])) * maximum / (zero - upper)));
    expect(plotted).toEqual(months.map(row => Number(row[column]) + Number(row[column + 3])));
  }
});

test('the five year-end payments and sensitivities reproduce from the production extract', () => {
  const retention = oil[1] / oil[0];
  // EIA annual first purchase price and the unit example in the state reporting guide.
  const price = 58.91;
  const share = 0.01133669;
  const volumes = Array.from({ length: 5 }, (_, i) => oil[1] * retention ** (i + 1));
  const payments = volumes.map(volume => volume * price * share);
  const pv = payments.map((payment, i) => payment / 1.10 ** (i + 1));
  expect(rows('#cash-flow tbody tr')).toEqual(volumes.map((volume, i) => [
    String(2026 + i), number(volume), dollars(payments[i]), dollars(pv[i]),
  ]));
  expect(rows('#cash-flow tfoot tr')).toEqual([['Total', number(sum(volumes)), dollars(sum(payments)), dollars(sum(pv))]]);

  // Independently sum the geometric series for each change in Table 3.
  function value({ start = oil[1], factor = retention, discount = 0.10, barrel = price }) {
    const ratio = factor / (1 + discount);
    return start * barrel * share * ratio * (1 - ratio ** 5) / (1 - ratio);
  }
  const cases = [
    { start: yearly(1)[1] }, { barrel: 35.63 }, { discount: 0.20 }, { barrel: 70.04 },
    { factor: (oil[1] / days[1]) / (oil[0] / days[0]) },
  ];
  expect(rows('#scenarios tbody tr').map(row => row.slice(1))).toEqual(cases.map(inputs => {
    const present = value(inputs);
    const change = present - sum(pv);
    return [dollars(present), (change < 0 ? '−' : '+') + dollars(Math.abs(change))];
  }));
});
