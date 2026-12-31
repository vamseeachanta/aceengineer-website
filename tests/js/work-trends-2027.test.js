/**
 * @jest-environment ./tests/setup/page-environment.js
 *
 * Contract checks for the unlisted decision-maker draft article
 * content/blog/where-engineering-and-trade-work-is-going-2027.html
 * and its backing dataset docs/research/2027-work-trends/facts.csv.
 */
const fs = require('fs');
const path = require('path');
/* global JSDOM -- supplied by the page environment */

const ROOT = path.resolve(__dirname, '..', '..');
const DIST_PAGE = path.join(ROOT, 'dist', 'blog', 'where-engineering-and-trade-work-is-going-2027.html');
const FACTS_CSV = path.join(ROOT, 'docs', 'research', '2027-work-trends', 'facts.csv');
const SLUG = 'where-engineering-and-trade-work-is-going-2027.html';

function parseCsv(text) {
  const rows = [];
  let row = [], field = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === ',') {
      row.push(field); field = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      if (row.length || field) { row.push(field); rows.push(row); row = []; field = ''; }
    } else if (c === '"' && !field) {
      quoted = true;
    } else {
      field += c;
    }
  }
  if (row.length || field) { row.push(field); rows.push(row); }
  const header = rows.shift();
  return { header, rows: rows.map(r => Object.fromEntries(header.map((k, idx) => [k, r[idx]]))) };
}

describe('2027 work-trends decision-maker draft and dataset', () => {
  let doc;
  let facts;

  beforeAll(() => {
    if (!fs.existsSync(DIST_PAGE)) throw new Error('Run npm run build before running this suite');
    doc = new JSDOM(fs.readFileSync(DIST_PAGE, 'utf8')).window.document;
    facts = parseCsv(fs.readFileSync(FACTS_CSV, 'utf8'));
  });

  test('draft page is noindex and excluded from blog index, sitemap, llms.txt and RSS feed', () => {
    expect(doc.querySelector('meta[name="robots"]')?.content).toMatch(/\bnoindex\b/i);
    expect(doc.querySelectorAll('script[type="application/ld+json"]')).toHaveLength(0);
    expect(doc.querySelector('meta[property^="og:"]')).toBeNull();
    for (const rel of ['dist/sitemap.xml', 'dist/llms.txt', 'dist/blog/index.html', 'dist/newsletter/feed.xml']) {
      expect(fs.readFileSync(path.join(ROOT, rel), 'utf8')).not.toContain(SLUG);
    }
  });

  test('article stays within 1,300 words and carries no question-style sentences or share advice', () => {
    const main = doc.querySelector('main#main').cloneNode(true);
    main.querySelectorAll('svg').forEach(el => el.remove());
    const text = main.textContent.replace(/\s+/g, ' ').trim();
    const words = text.split(' ').filter(Boolean);
    expect(words.length).toBeGreaterThan(600);
    expect(words.length).toBeLessThanOrEqual(1300);
    expect(text).not.toContain('?');
    expect(text.toLowerCase()).toContain('not forecasts or share advice');
    expect(text.toLowerCase()).toContain('nothing here is advice to buy or sell shares');
  });

  test('required executive structure: 6-industry table, 4 SVG charts, 3 scenarios, 3x3 decisions, one /mcp/ link, continual improvement', () => {
    const table = doc.querySelector('main table');
    const headers = [...table.querySelectorAll('thead th')].map(th => th.textContent.trim().toLowerCase());
    expect(headers).toEqual([
      'industry',
      'what already changed (data)',
      'what comes next (forecast)',
      'the sign to watch',
    ]);
    const rows = [...table.querySelectorAll('tbody th')].map(th => th.textContent.trim());
    expect(rows).toEqual([
      'Oil and gas',
      'Power and data centres',
      'Manufacturing and shipbuilding',
      'Construction and skilled trades',
      'Software',
      'Finance and professional services',
    ]);

    const svgs = doc.querySelectorAll('main figure svg.chart');
    expect(svgs).toHaveLength(4);
    for (const svg of svgs) {
      expect(svg.getAttribute('role')).toBe('img');
      expect(svg.querySelector('title')?.textContent.trim().length).toBeGreaterThan(20);
      expect(svg.querySelector('desc')?.textContent.trim().length).toBeGreaterThan(40);
    }

    const scenarios = doc.querySelectorAll('#scenarios + p + ol > li');
    expect(scenarios).toHaveLength(3);
    for (const li of scenarios) expect(li.textContent).toMatch(/Early sign:/i);

    const cards = doc.querySelectorAll('.decisions .card');
    expect(cards).toHaveLength(3);
    expect([...cards].map(c => c.querySelector('h3').textContent.trim())).toEqual([
      'Chief executive',
      'Hiring manager',
      'Team leader',
    ]);
    for (const card of cards) expect(card.querySelectorAll('li')).toHaveLength(3);

    const mcpLinks = [...doc.querySelectorAll('main a[href="/mcp/"]')];
    expect(mcpLinks).toHaveLength(1);
    expect(doc.querySelector('h2#improve')?.textContent.trim()).toBe('Continual improvement');
  });

  test('facts.csv schema, six industries, and chart numbers match', () => {
    expect(facts.header).toEqual([
      'industry', 'measure', 'definition', 'place', 'year', 'value', 'unit', 'source', 'link', 'date read',
    ]);
    const industries = new Set(facts.rows.map(r => r.industry));
    for (const expected of [
      'Cross_Industry_AI', 'Oil_Gas', 'Power_DC', 'Manufacturing_Shipbuilding',
      'Construction_Trades', 'Software', 'Finance_ProfServices',
    ]) {
      expect(industries.has(expected)).toBe(true);
    }
    for (const row of facts.rows) {
      for (const col of facts.header) expect(row[col]?.trim()).not.toBe('');
      expect(row.link).toMatch(/^https:\/\//);
    }
    // Chart values present in rendered SVGs match facts.csv
    const svgText = [...doc.querySelectorAll('main figure svg.chart')].map(s => s.textContent).join(' ');
    for (const check of ['48.7%', '43.2%', '36.5%', '24.8%', '18.4%', '15.6%', '9.5%', '87.9%', '178.2', '82.0', '105.2', '149.4']) {
      expect(svgText).toContain(check);
    }
  });
});
