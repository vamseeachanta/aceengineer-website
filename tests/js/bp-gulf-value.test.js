/** The BP Gulf study, one main page and four appendices, must quote the saved results and stay a 2027 draft. */
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const root = path.resolve(__dirname, '../..');
const main = 'bp-gulf-of-america-value-five-platforms-two-hubs';
const PAGES = {
  main,
  A: 'bp-gulf-appendix-a-hub-by-hub-valuation',
  B: 'bp-gulf-appendix-b-method-assumptions-and-sensitivity',
  C: 'bp-gulf-appendix-c-sources-and-reconciliation',
  D: 'bp-gulf-appendix-d-roadmap-and-alternatives',
};
const assets = path.join(root, 'assets/articles', main);
const results = JSON.parse(fs.readFileSync(path.join(assets, 'results.json'), 'utf8'));
const scenarios = JSON.parse(fs.readFileSync(path.join(assets, 'scenarios.json'), 'utf8'));
const sources = Object.fromEntries(Object.entries(PAGES)
  .map(([key, slug]) => [key, fs.readFileSync(path.join(root, 'content/blog', `${slug}.html`), 'utf8')]));
const docs = Object.fromEntries(Object.entries(sources).map(([key, html]) => [key, new JSDOM(html).window.document]));
const { low, mid, high } = results.decks;
const { tornado, volume_cases: cases, checks } = results;
const round = (value, places = 1) => (Math.floor(Math.abs(value) * 10 ** places + 0.5 + 1e-6) / 10 ** places).toFixed(places);
const bn = (value) => round(value / 1000);
const producing = (set, get = (x) => x.npv10) => get(set['operated base']) + get(set['non-operated']);
const text = (key) => docs[key].querySelector('article').textContent.replace(/\s+/g, ' ');
const svg = (id) => docs.main.querySelector(`#${id} svg`).textContent;
const numbers = (row) => [...row.querySelectorAll('td')].map((c) => Number(c.textContent.replace(/,/g, '')));

test('the main article keeps the agreed size and opens with the answer and its infographic', () => {
  const article = docs.main.querySelector('article');
  const copy = article.cloneNode(true);
  copy.querySelectorAll('header, figure, table, #appendices, .follow').forEach((node) => node.remove());
  const words = copy.textContent.split(/\s+/).filter((word) => /\w/.test(word)).length;
  expect(words).toBeGreaterThanOrEqual(500);
  expect(words).toBeLessThanOrEqual(950);
  expect(article.querySelectorAll('figure').length).toBeLessThanOrEqual(5);
  expect(article.querySelectorAll('table').length).toBeLessThanOrEqual(1);
  expect(article.querySelector('header + .answer + figure svg.info')).not.toBeNull();
  expect(docs.main.querySelectorAll('#conditions li')).toHaveLength(5);
  expect(docs.main.querySelectorAll('#uncertainty li')).toHaveLength(3);
});

test('the infographics show the study results in text large enough for a phone', () => {
  const answer = svg('figure-1');
  for (const name of Object.keys(mid)) if (name !== 'total') expect(answer).toContain(bn(mid[name].npv10));
  expect(answer).toContain(`about $${Math.round(mid.total.npv10 / 1000)} billion at $70 Brent`);
  expect(answer).toContain(`At $60 Brent: ${bn(low.total.npv10)}. At $80: ${bn(high.total.npv10)}.`);
  const later = checks.npv10_at_2031;
  for (const value of [producing(mid), mid['new hubs'].npv10, mid.total.npv10,
    producing(later, (x) => x), later['new hubs'], later.total]) expect(svg('figure-2')).toContain(bn(value));
  for (const value of [cases.booked.total.npv10, cases.high.total.npv10, tornado.price.low.total, tornado.price.high.total,
    tornado.recoverable.low.total, tornado.recoverable.high.total]) expect(svg('figure-3')).toContain(bn(value));
  for (const node of docs.main.querySelectorAll('svg.info')) {
    expect(node.getAttribute('viewBox')).toMatch(/^0 0 360 /);
    node.querySelectorAll('[font-size]').forEach((t) => expect(Number(t.getAttribute('font-size'))).toBeGreaterThanOrEqual(13));
  }
});

test('the main article text matches the study results', () => {
  const body = text('main');
  const hubs = checks.new_hubs;
  const later = checks.npv10_at_2031;
  const change = (item) => bn(mid.total.npv10 - item.low.total);
  for (const phrase of [
    `about $${Math.round(mid.total.npv10 / 1000)} billion after tax`,
    `hold $${bn(mid['operated base'].npv10)} billion of that, its shares in Shell-operated hubs $${bn(mid['non-operated'].npv10)} billion`,
    `Kaskida and Tiber, $${bn(mid['new hubs'].npv10)} billion`,
    `make up ${round(100 * (mid['Thunder Horse'].npv10 + mid['Mad Dog + Argos'].npv10) / mid.total.npv10, 0)}% of the total`,
    `about $${round(mid['operated base'].npv10_per_boe, 0)} for each barrel`,
    `$${bn(producing(mid))} billion in January 2027 becomes $${bn(producing(later, (x) => x))} billion in January 2031`,
    `go from $${bn(mid['new hubs'].npv10)} billion to $${bn(later['new hubs'])} billion`,
    `the total is $${bn(checks.strategy_deck_npv10.total)} billion`,
    `takes $${change(tornado.no_infill)} billion off`,
    `has made ${round(results.analogues.best_cum_mmbbl, 0)} million barrels`,
    `around $${round(hubs['Tiber-Guadalupe'].breakeven_full_cycle_10, 0)} to $${round(hubs.Kaskida.breakeven_full_cycle_10, 0)}`,
    `${round(100 * hubs.Kaskida.full_cycle_irr['70'])}% at Kaskida and ${round(100 * hubs['Tiber-Guadalupe'].full_cycle_irr['70'])}% at Tiber`,
    `$${bn(cases.booked.total.npv10)} to $${bn(cases.high.total.npv10)} billion`,
    `${round(results.volume_evidence.history['2012'].ratio)} times what it listed at the end of 2012`,
    `about $${change(tornado.price)} billion for every $10`,
    `25% less removes about $${change(tornado.recoverable)} billion`,
  ]) expect(body).toContain(phrase);
});

test('Table A2 gives the value of every hub from the study results', () => {
  const rows = {
    'Five operated platforms': 'operated base', 'Non-operated': 'non-operated', 'New hubs': 'new hubs', Total: 'total',
  };
  const found = [...docs.A.querySelectorAll('#table-a2 tbody tr')];
  expect(found).toHaveLength(Object.keys(mid).length);
  for (const row of found) {
    const name = row.querySelector('th').textContent;
    const key = rows[name] || name;
    const expected = [low[key].npv10 / 1000, mid[key].npv10 / 1000, high[key].npv10 / 1000,
      mid[key].npv8 / 1000, mid[key].net_mmboe, mid[key].npv10_per_boe];
    const cells = numbers(row);
    expected.forEach((value, i) => {
      const step = i === 4 ? 1 : 0.1; // volumes are whole numbers, the rest one decimal
      expect(Math.abs(cells[i] - value)).toBeLessThanOrEqual(step / 2 + 1e-6);
    });
  }
});

test('Table A3 gives the project returns from the study results', () => {
  const rows = [...docs.A.querySelectorAll('#table-a3 tbody tr')];
  ['Kaskida', 'Tiber-Guadalupe'].forEach((name, i) => {
    const hub = checks.new_hubs[name];
    const cell = (row) => rows[row].querySelectorAll('td')[i].textContent;
    expect(cell(0)).toBe(['60', '70', '80'].map((b) => `${round(100 * hub.full_cycle_irr[b])}%`).join(' / '));
    ['breakeven_forward_10', 'breakeven_full_cycle_10', 'breakeven_full_cycle_15']
      .forEach((key, n) => expect(cell(n + 1)).toBe(`$${round(hub[key], 0)}`));
  });
});

test('Tables B1 and B2 give the decline fits and volume cases from the study results', () => {
  for (const row of docs.B.querySelectorAll('#table-b1 tbody tr')) {
    const hub = results.decline.hubs[row.querySelector('th').textContent];
    const cells = numbers(row);
    [[hub.Di_fitted, 0.001], [hub.Di_per_year, 0.001], [hub.wells_per_year, 0.1], [hub.first_year_bopd, 100]]
      .forEach(([value, step], i) => expect(Math.abs(cells[i] - value)).toBeLessThanOrEqual(step / 2 + 1e-4));
  }
  const rows = [...docs.B.querySelectorAll('#table-b2 tbody tr')];
  [cases.booked, mid, cases.high].forEach((set, i) => {
    expect([...rows[i].querySelectorAll('td')].map((c) => c.textContent)).toEqual([
      bn(producing(set)), bn(set['new hubs'].npv10), bn(set.total.npv10), Math.round(set.total.net_mmboe).toLocaleString('en-US')]);
  });
  const alt = docs.B.querySelector('#figure-b1 img').alt;
  for (const row of Object.values(results.volume_evidence.history)) {
    for (const value of [row.remaining_then, row.produced_since]) expect(alt).toContain(Math.round(value).toLocaleString('en-US'));
  }
});

test('figures and tables are numbered in order, captioned and described, and every image exists', () => {
  const counts = { main: [5, 0], A: [3, 3], B: [3, 3], C: [0, 1], D: [0, 4] };
  const seen = [];
  for (const [key, doc] of Object.entries(docs)) {
    const prefix = key === 'main' ? '' : key;
    const figures = [...doc.querySelectorAll('figure')];
    const tables = [...doc.querySelectorAll('table')];
    expect([figures.length, tables.length]).toEqual(counts[key]);
    figures.forEach((figure, i) => {
      expect(figure.id).toBe(`figure-${prefix.toLowerCase()}${i + 1}`);
      expect(figure.querySelector('figcaption').textContent).toMatch(new RegExp(`^Figure ${prefix}${i + 1}\\. `));
      const image = figure.querySelector('img');
      if (!image) return expect(figure.querySelector('svg desc').textContent.length).toBeGreaterThan(40);
      expect(image.alt.length).toBeGreaterThan(40);
      seen.push(path.basename(image.getAttribute('src')));
    });
    tables.forEach((table, i) => {
      expect(table.id).toBe(`table-${prefix.toLowerCase()}${i + 1}`);
      expect(table.querySelector('caption').textContent).toMatch(new RegExp(`^Table ${prefix}${i + 1}\\. `));
    });
  }
  expect(seen.sort()).toEqual(fs.readdirSync(assets).filter((name) => name.endsWith('.svg')).sort());
});

test('every page links the other three, and every link inside the study resolves', () => {
  const keys = Object.fromEntries(Object.entries(PAGES).map(([key, slug]) => [`${slug}.html`, key]));
  for (const [key, doc] of Object.entries(docs)) {
    const linked = new Set();
    for (const link of doc.querySelectorAll('article a[href]')) {
      const [file, anchor] = link.getAttribute('href').split('#');
      if (/^https?:/.test(file)) continue;
      expect(keys[file]).toBeDefined();
      linked.add(keys[file]);
      if (anchor) expect(docs[keys[file]].getElementById(anchor)).not.toBeNull();
    }
    expect([...linked].sort()).toEqual(Object.keys(PAGES).filter((other) => other !== key).sort());
  }
});

test('every page is marked as a 2027 draft and gives no investment language', () => {
  for (const key of Object.keys(PAGES)) {
    expect(text(key)).toContain('Draft for 2027 release');
    expect(text(key)).toContain('not investment advice');
    expect(text(key)).not.toMatch(/\b(price target|outperform|undervalued|overvalued|we recommend|buy rating|sell rating)\b/i);
    expect(sources[key]).not.toMatch(/[\u2013\u2014]/);
  }
});

test('the LinkedIn edition is about 1,300 characters, links the main page and has its image', () => {
  const folder = path.join(root, '.planning/dhc1/packages/2027-BP-GULF');
  const post = fs.readFileSync(path.join(folder, 'post.txt'), 'utf8').trim();
  expect(post.length).toBeGreaterThanOrEqual(1200);
  expect(post.length).toBeLessThanOrEqual(1400);
  expect(post.match(/https?:\S+/g)).toEqual([`https://www.aceengineer.com/blog/${main}.html`]);
  for (const name of ['operated base', 'non-operated', 'new hubs', 'Mad Dog + Argos', 'Thunder Horse']) {
    expect(post).toContain(`$${bn(mid[name].npv10)} billion`);
  }
  expect(post).toContain(`$${bn(low.total.npv10)} billion at $60 Brent and $${bn(high.total.npv10)} billion at $80`);
  expect(fs.existsSync(path.join(folder, 'post.png'))).toBe(true);
});

const at = (key, year) => scenarios[key].kboed.total[scenarios.years.indexOf(year)];
const k = (value) => Math.round(value).toLocaleString('en-US');

test('the summary stands alone: answer first, no links and no pointers to later sections', () => {
  const answer = docs.main.querySelector('.answer');
  expect(answer.querySelectorAll('a')).toHaveLength(0);
  expect(answer.textContent).not.toMatch(/\b(below|appendix|section|figure|table|see)\b/i);
  expect(answer.textContent).toContain(`about ${k(at('plan', 2027))},000 boe a day`);
  expect(answer.textContent).toContain(`about ${k(at('no_new_hubs', 2035))},000 by 2035`);
  expect(answer.textContent).toContain(`about ${k(scenarios.brownfield.kboed.added[scenarios.years.indexOf(2035)])},000 of that`);
  // Name the first and last year above the 2027 level, with no year between them below it.
  const level = at('plan', 2027);
  const above = scenarios.years.filter((y) => y > 2027 && at('plan', y) > level);
  const [from, until] = [above[0], above[above.length - 1]];
  expect(above).toEqual(scenarios.years.filter((y) => y >= from && y <= until));
  const span = `from ${from} until ${until}`;
  expect(answer.textContent).toContain(`above its 2027 level of about ${k(level)},000 boe a day ${span}`);
  expect(text('main')).toContain(`above the 2027 level ${span}`);
  expect(text('D')).toContain(`above the 2027 level ${span}`);
});

test('added projects carry all their capital and the text quotes their returns', () => {
  const { inputs, brownfield } = scenarios;
  // Capital at working interest (BP net / 0.875 royalty) must all fall in 2027 to 2035; sustaining spend comes on top.
  for (const [key, spec] of [['tiebacks', inputs.near_host_tieback], ['boosting', inputs.boosting_and_injection]]) {
    const capital = spec.first_oil.length * spec.capex_musd_gross * spec.bp_net_factor / 0.875;
    expect(brownfield[key].capex).toBeGreaterThanOrEqual(capital);
  }
  const irr = [brownfield.tiebacks.irr, brownfield.boosting.irr].map((x) => round(100 * x, 0));
  expect(irr[0]).toBe(irr[1]);
  expect(text('D')).toContain(`They return about ${irr[0]}% each on these inputs`);
  expect(text('main')).toContain(`in 2035 for about $${bn(brownfield.capex_2027_2035 - scenarios.no_new_hubs.capex_2027_2035)} billion`);
  const cost = inputs.near_host_tieback.capex_musd_gross / inputs.near_host_tieback.mmboe_gross;
  expect(text('D')).toContain(`The cost, $${cost} a boe, is about twice Ballymore's ($1.6 billion for more than 150 million boe, at most $${round(1600 / 150, 0)} a boe)`);
});

test('Table D4 gives the last year with output and the host ages then', () => {
  const rows = Object.fromEntries([...docs.D.querySelectorAll('#table-d4 tbody tr')]
    .map((row) => [row.querySelector('th').textContent, [...row.querySelectorAll('td')].map((c) => c.textContent)]));
  for (const [hub, end] of Object.entries(scenarios.producing_end_year)) {
    const cells = rows[hub];
    expect(cells[5]).toBe(String(end));
    expect(cells[6]).toBe(cells[1].split(' and ').map((first) => String(end - Number(first))).join(' and '));
  }
});

test('the roadmap and route infographics show the scenario results', () => {
  const roadmap = svg('figure-4');
  for (const label of ['Kaskida', 'Tiber-Guadalupe', 'Thunder Horse subsea pump', 'Argos Southwest Extension']) {
    expect(roadmap).toContain(label);
  }
  const routes = svg('figure-5');
  for (const key of ['plan', 'defer', 'selldown', 'hold_by_infill', 'brownfield', 'no_new_hubs']) {
    expect(routes).toContain(`${Math.round(at(key, 2030))} in 2030, ${Math.round(at(key, 2035))} in 2035`);
  }
  expect(routes).toContain(`2027 level, ${Math.round(at('plan', 2027))}`);
});

test('the alternatives text matches the scenario results', () => {
  const body = text('main');
  const plan = scenarios.plan;
  const capital = (key) => round((plan.capex_2027_2035 - scenarios[key].capex_2027_2035) / 1000);
  for (const phrase of [
    `falls from about ${k(at('plan', 2027))},000 boe a day in 2027 to about ${k(at('no_new_hubs', 2035))},000 in 2035`,
    `about ${Math.round(scenarios.hold_by_infill.infill_wells_2027_2035)} wells to 2035, against ${Math.round(plan.infill_wells_2027_2035)}`,
    `BP spends $${capital('selldown')} billion less`,
    `2035 output is about ${k(at('selldown', 2035))},000`,
    `dips to about ${k(at('defer', 2030))},000 in 2030`,
    `falls by $${round((plan.npv10 - scenarios.defer.npv10) / 1000)} billion, or by $${round((plan.npv10 - scenarios.late.npv10) / 1000)} billion`,
    `Thunder Horse would be ${scenarios.producing_end_year['Thunder Horse'] - 2008} years old and Na Kika ${scenarios.producing_end_year['Na Kika'] - 2003} in their last year of output`,
  ]) expect(body).toContain(phrase);
});

test('Table D2 gives every route from the scenario results', () => {
  const rows = [...docs.D.querySelectorAll('#table-d2 tbody tr')];
  const keys = ['plan', 'defer', 'late', 'selldown', 'hold_by_infill', 'brownfield', 'no_new_hubs'];
  expect(rows).toHaveLength(keys.length);
  rows.forEach((row, i) => {
    const v = scenarios[keys[i]];
    expect(numbers(row)).toEqual([Math.round(at(keys[i], 2030)), Math.round(at(keys[i], 2035)),
      Number(round(v.capex_2027_2035 / 1000)), Number(round(v.npv10 / 1000))]);
  });
  expect(text('D')).toContain(`Atlantis alone would need about ${Math.round(scenarios.hold_by_infill.infill_wells_by_hub.Atlantis)}`);
});

test('the schema word count of each page matches its text', () => {
  for (const key of Object.keys(PAGES)) {
    const copy = docs[key].querySelector('article').cloneNode(true);
    copy.querySelectorAll('header, figure, table, #appendices, .follow').forEach((node) => node.remove());
    const words = copy.textContent.split(/\s+/).filter((word) => /\w/.test(word)).length;
    const stated = Number(sources[key].match(/"wordCount": "(\d+)"/)[1]);
    expect({ key, stated }).toEqual({ key, stated: words });
  }
});
