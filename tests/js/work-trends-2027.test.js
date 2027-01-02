/**
 * @jest-environment ./tests/setup/page-environment.js
 *
 * Contract checks for the unlisted draft article on AI and U.S. jobs by industry
 * (content/blog/where-engineering-and-trade-work-is-going-2027.html) against its data file
 * docs/research/2027-work-trends/official-data.json, built by scripts/articles/ai_work_build.py.
 */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
/* global JSDOM -- supplied by the page environment */

const ROOT = path.resolve(__dirname, '..', '..');
const SLUG = 'where-engineering-and-trade-work-is-going-2027.html';
const DIST_PAGE = path.join(ROOT, 'dist', 'blog', SLUG);
const DATA = JSON.parse(fs.readFileSync(path.join(ROOT, 'docs/research/2027-work-trends/official-data.json'), 'utf8'));
const clean = el => el.textContent.replace(/\s+/g, ' ').trim();
const words = t => t.split(/\s+/).filter(Boolean).length;
const GICS = ['Energy', 'Materials', 'Industrials', 'Consumer discretionary', 'Consumer staples', 'Health care',
  'Financials', 'Information technology', 'Communication services', 'Utilities', 'Real estate'];

describe('AI and U.S. jobs by industry draft', () => {
  let doc;
  beforeAll(() => {
    if (!fs.existsSync(DIST_PAGE)) throw new Error('Run npm run build before running this suite');
    doc = new JSDOM(fs.readFileSync(DIST_PAGE, 'utf8')).window.document;
  });

  test('draft page is noindex and kept out of the blog index, sitemap, llms.txt and RSS feed', () => {
    expect(doc.querySelector('meta[name="robots"]')?.content).toMatch(/\bnoindex\b/i);
    for (const rel of ['dist/sitemap.xml', 'dist/llms.txt', 'dist/blog/index.html', 'dist/newsletter/feed.xml']) {
      expect(fs.readFileSync(path.join(ROOT, rel), 'utf8')).not.toContain(SLUG);
    }
  });

  test('the page blocks match the data file', () => {
    expect(() => execFileSync('python3', [path.join(ROOT, 'scripts/articles/ai_work_render.py'), '--check'])).not.toThrow();
  });

  test('short factual title and headings in the article-standard order', () => {
    const h1 = clean(doc.querySelector('h1'));
    expect(words(h1)).toBeLessThanOrEqual(8);
    const ids = [...doc.querySelectorAll('#ae-ai-work h2[id]')].map(h => h.id);
    const order = ['summary', 'use', 'claims', 'ranking', 'history', 'left-out', 'trust', 'limits', 'improve', 'appendices', 'references'];
    expect(ids.filter(id => order.includes(id))).toEqual(order);
    for (const h of doc.querySelectorAll('#ae-ai-work h1, #ae-ai-work h2')) expect(clean(h)).not.toMatch(/\?/);
  });

  test('executive summary stands alone: at most 120 words, no links, the notice, then one graphic', () => {
    const p = doc.querySelector('#summary-text');
    expect(words(clean(p))).toBeLessThanOrEqual(120);
    expect(p.querySelector('a')).toBeNull();
    expect(clean(p)).toMatch(/not a forecast or investment advice/);
    expect(p.nextElementSibling.matches('figure.ap-range')).toBe(true);
    expect(p.nextElementSibling.querySelectorAll('li')).toHaveLength(11);
  });

  test('main text before the appendices stays near 700 words', () => {
    const main = doc.querySelector('#ae-ai-work').cloneNode(true);
    main.querySelectorAll('table, figure, details, .ap, script').forEach(el => el.remove());
    let n = main.querySelector('#appendices');
    while (n) { const next = n.nextElementSibling; n.remove(); n = next; }
    expect(words(clean(main))).toBeLessThanOrEqual(800);
  });

  test('claims matrix: one row per claim with the base verdict from the data', () => {
    const rows = [...doc.querySelectorAll('#table-1 tbody tr')];
    expect(rows).toHaveLength(DATA.claims.length);
    expect(rows.length).toBeLessThanOrEqual(10);
    DATA.claims.forEach((c, i) => {
      expect(clean(rows[i].querySelector('th'))).toBe(c.claim);
      expect(clean(rows[i].querySelector('.v'))).toBe(c.verdicts.Base[1]);
    });
    const used = new Set(DATA.claims.map(c => c.verdicts.Base[1]));
    expect(used.size).toBeGreaterThanOrEqual(3);
  });

  test('source ratings follow the stated rule and Anthropic is not counted in the base verdict', () => {
    const w = DATA.rules.weights.Base;
    for (const c of DATA.claims) {
      const others = c.items.filter(i => i.source !== 'Anthropic');
      let num = 0, den = 0;
      for (const i of others) {
        const r = Object.keys(w).reduce((s, k) => s + w[k] * i.rating[k], 0);
        num += r * i.stance; den += r;
      }
      expect(c.verdicts.Base[0]).toBeCloseTo(den ? num / den : 0, 2);
    }
    expect(doc.querySelectorAll('#table-a2 tbody tr')).toHaveLength(DATA.claims.length);
  });

  test('industry matrix covers all 11 sectors, ranked as the data say, with the mapping shown', () => {
    expect(DATA.sectors.map(s => s.name).sort()).toEqual([...GICS].sort());
    const rows = [...doc.querySelectorAll('#table-2 tbody tr')];
    expect(rows).toHaveLength(11);
    const ranked = [...DATA.sectors].sort((a, b) => a.rank - b.rank);
    ranked.forEach((s, i) => {
      expect(clean(rows[i].querySelector('th'))).toBe(s.name);
      expect(clean(rows[i].querySelector('[data-label="How strongly"]'))).toBe(String(Math.round(s.strength + 1e-9)));
      expect(clean(rows[i].querySelector('[data-label="How fast"]'))).toBe(String(Math.round(s.speed + 1e-9)));
    });
    const components = DATA.sectors.reduce((n, s) => n + s.components.length, 0);
    expect(doc.querySelectorAll('#table-b1 tbody tr')).toHaveLength(components);
    for (const s of DATA.sectors) for (const c of s.components) expect(c.ces).toMatch(/^CES\d{10}$/);
  });

  test('missing inputs stay missing on the page and in the score', () => {
    const fin = DATA.sectors.find(s => s.name === 'Financials');
    expect(fin.indicators.pay_rel).toBeNull();
    const row = [...doc.querySelectorAll('#table-c1 tbody tr')].find(r => clean(r.querySelector('th')) === 'Financials');
    expect(clean(row.querySelector('[data-label="Hourly pay"]'))).toMatch(/^Missing/);
    for (const s of DATA.sectors) expect(s.strength_confidence).toBeLessThanOrEqual(100);
    expect(doc.querySelector('.notice').textContent).toMatch(/not a forecast or investment advice/);
  });

  test('market value per sector: dated source, shown beside the score, kept out of it', () => {
    const mv = DATA.market_value;
    expect(mv.url).toBe('https://pages.stern.nyu.edu/~adamodar/pc/datasets/DollarUS.xls');
    expect(mv.file_date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(mv.retrieved).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    const total = Object.values(mv.values).reduce((a, b) => a + b, 0);
    expect(Math.abs(total - mv.total_busd)).toBeLessThan(1);
    expect(new Set(mv.mapping.map(m => m.sector))).toEqual(new Set(GICS));
    const rows = [...doc.querySelectorAll('#table-2 tbody tr')];
    for (const r of rows) {
      const s = DATA.sectors.find(x => x.name === clean(r.querySelector('th')));
      expect(s.indicators.market_value).toBe(mv.values[s.name]);
      expect(s.missing).not.toContain('market_value');
      expect(Object.keys(s.normalised)).not.toContain('market_value');
      const cell = r.querySelector('[data-label="Market value (not scored)"]');
      expect(clean(cell)).toContain(`$${(s.indicators.market_value / 1000).toFixed(1)} tn`);
      expect(cell.querySelector('.mv-bar span').getAttribute('style')).toMatch(/^width:[\d.]+%$/);
    }
    expect(doc.querySelectorAll('#table-b2 tbody tr')).toHaveLength(11);
    expect(doc.querySelector('#ref-10 a[href$="DollarUS.xls"]')).not.toBeNull();
    let text = '', n = doc.querySelector('#ranking').nextElementSibling;
    while (n && n.tagName !== 'H2') { text += ' ' + clean(n); n = n.nextElementSibling; }
    expect(text).toMatch(/not part of it: it says how large a sector is on the stock market, not how AI affects it/);
  });

  test('a 20-year history chart per sector with 10- and 5-year windows', () => {
    const ranked = [...DATA.sectors].sort((a, b) => a.rank - b.rank);
    const folds = [...doc.querySelectorAll('#history ~ details.fold[id^="history-"]')];
    expect(folds).toHaveLength(11);
    folds.forEach((f, i) => {
      const fig = f.querySelector('figure.ap-history');
      expect(fig.querySelectorAll('input[type="radio"]')).toHaveLength(3);
      const years = Object.keys(ranked[i].history);
      expect(years).toHaveLength(20);
      expect(years[0]).toBe('2006');
      const first = fig.querySelector('.ap-w20 details li');
      expect(clean(first)).toContain(`2006 · ${ranked[i].history['2006']} thousand`);
    });
  });

  test('people the headline rate leaves out: each measure says what it measures and misses, with charts', () => {
    const rows = [...doc.querySelectorAll('#table-3 tbody tr')];
    expect(rows.length).toBe(9);
    for (const r of rows) {
      expect(clean(r.querySelector('[data-label="What it measures"]')).length).toBeGreaterThan(10);
      expect(clean(r.querySelector('[data-label="What it misses"]')).length).toBeGreaterThan(10);
    }
    expect(doc.querySelectorAll('details.fold[id^="people-"] figure.ap-history')).toHaveLength(7);
    const u6 = DATA.people.LNS13327709;
    expect(clean(rows[0])).toContain(`${u6.latest.toFixed(1)}%`);
    let text = '', n = doc.querySelector('#left-out').nextElementSibling;
    while (n && n.tagName !== 'H2') { text += ' ' + clean(n); n = n.nextElementSibling; }
    expect(text).toMatch(/None separates AI/);
    expect(text).not.toMatch(/\bAI (caused|drove|pushed|raised|cut)\b/);
  });

  test('appendices A to G fold at the end and every appendix link resolves', () => {
    const letters = [...doc.querySelectorAll('details.ap-appendix summary')].map(s => clean(s).match(/^Appendix ([A-Z])\./)[1]);
    expect(letters).toEqual(['A', 'B', 'C', 'D', 'E', 'F', 'G']);
    for (const a of doc.querySelectorAll('#ae-ai-work a[href^="#"]')) {
      expect(doc.getElementById(a.getAttribute('href').slice(1))).not.toBeNull();
    }
  });

  test('every series in the data file names an official source with its code and retrieval date', () => {
    expect(DATA.retrieved).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    for (const [k, p] of Object.entries(DATA.people)) {
      expect(p.series).toMatch(k === 'SNAP' ? /USDA/ : /^LN[SU]\d{8}$/);
      expect(Object.keys(p.history)).toHaveLength(20);
    }
    for (const url of Object.values(DATA.sources)) expect(url).toMatch(/^https:\/\//);
  });
});
