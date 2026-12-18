/** The BP Gulf article must quote the saved study results and stay a 2027 draft. */
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const root = path.resolve(__dirname, '../..');
const slug = 'bp-gulf-of-america-value-five-platforms-two-hubs';
const assets = path.join(root, 'assets/articles', slug);
const source = fs.readFileSync(path.join(root, 'content/blog', `${slug}.html`), 'utf8');
const results = JSON.parse(fs.readFileSync(path.join(assets, 'results.json'), 'utf8'));
const document = new JSDOM(source).window.document;
const billion = (value) => value / 1000;

const rows = {
  'Thunder Horse': 'Thunder Horse', 'Mad Dog + Argos': 'Mad Dog + Argos', Atlantis: 'Atlantis', 'Na Kika': 'Na Kika',
  'Five operated platforms': 'operated base', 'Mars-Ursa': 'Mars-Ursa', 'Great White': 'Great White',
  'Non-operated': 'non-operated', Kaskida: 'Kaskida', 'Tiber-Guadalupe': 'Tiber-Guadalupe',
  'New hubs': 'new hubs', Total: 'total',
};

test('the value table matches the study results', () => {
  const found = [...document.querySelectorAll('#table-3 tbody tr')];
  expect(found).toHaveLength(Object.keys(rows).length);
  for (const row of found) {
    const name = row.querySelector('th').textContent;
    const key = rows[name];
    expect(key).toBeDefined();
    const cells = [...row.querySelectorAll('td')].map((c) => Number(c.textContent.replace(/,/g, '')));
    const { low, mid, high } = results.decks;
    const expected = [billion(low[key].npv10), billion(mid[key].npv10), billion(high[key].npv10),
      billion(mid[key].npv8), mid[key].net_mmboe, mid[key].npv10_per_boe];
    expected.forEach((value, i) => {
      const step = i === 4 ? 1 : 0.1; // volumes are whole numbers, the rest one decimal
      expect(Math.abs(cells[i] - value)).toBeLessThanOrEqual(step / 2 + 1e-6);
    });
  }
});

test('the project return table matches the study results', () => {
  const { Kaskida, 'Tiber-Guadalupe': Tiber } = results.checks.new_hubs;
  const percent = (hub) => ['60', '70', '80'].map((b) => `${(100 * hub.full_cycle_irr[b]).toFixed(1)}%`).join(' / ');
  const cells = document.querySelectorAll('#table-4 tbody tr:first-child td');
  expect(cells[0].textContent).toBe(percent(Kaskida));
  expect(cells[1].textContent).toBe(percent(Tiber));
});

test('every figure is numbered in order, captioned, described and present', () => {
  const figures = [...document.querySelectorAll('figure')];
  expect(figures).toHaveLength(5);
  figures.forEach((figure, i) => {
    expect(figure.querySelector('figcaption').textContent).toMatch(new RegExp(`^Figure ${i + 1}\\. `));
    const image = figure.querySelector('img');
    expect(image.getAttribute('alt').length).toBeGreaterThan(40);
    expect(fs.existsSync(path.join(assets, path.basename(image.getAttribute('src'))))).toBe(true);
  });
});

test('the page is marked as a 2027 draft and gives no investment language', () => {
  const text = document.querySelector('article').textContent;
  expect(text).toContain('Draft for 2027 release');
  expect(text).toContain('not investment advice');
  expect(text).not.toMatch(/\b(price target|outperform|undervalued|overvalued|we recommend|buy rating|sell rating)\b/i);
});
