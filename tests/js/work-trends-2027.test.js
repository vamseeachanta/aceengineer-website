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

const words = t => t.replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
const clean = el => el.textContent.replace(/\s+/g, ' ').trim();

const INDUSTRIES = [
  'Oil and gas', 'Power and data centres', 'Manufacturing and shipbuilding',
  'Construction and skilled trades', 'Software', 'Finance and professional services',
];

describe('2027 work-trends draft: Anthropic reports, the data test and predictions', () => {
  let doc;
  let facts;
  const method = fs.readFileSync(path.join(path.dirname(FACTS_CSV), 'method.md'), 'utf8');

  beforeAll(() => {
    if (!fs.existsSync(DIST_PAGE)) throw new Error('Run npm run build before running this suite');
    doc = new JSDOM(fs.readFileSync(DIST_PAGE, 'utf8')).window.document;
    facts = parseCsv(fs.readFileSync(FACTS_CSV, 'utf8'));
  });

  // Main text = <main> without charts, folds, and the references list.
  function mainText() {
    const main = doc.querySelector('main#main').cloneNode(true);
    main.querySelectorAll('svg, details').forEach(el => el.remove());
    let n = main.querySelector('#references');
    while (n) { const next = n.nextElementSibling; n.remove(); n = next; }
    return clean(main);
  }

  test('draft page is noindex and excluded from blog index, sitemap, llms.txt and RSS feed', () => {
    expect(doc.querySelector('meta[name="robots"]')?.content).toMatch(/\bnoindex\b/i);
    expect(doc.querySelectorAll('script[type="application/ld+json"]')).toHaveLength(0);
    expect(doc.querySelector('meta[property^="og:"]')).toBeNull();
    for (const rel of ['dist/sitemap.xml', 'dist/llms.txt', 'dist/blog/index.html', 'dist/newsletter/feed.xml']) {
      expect(fs.readFileSync(path.join(ROOT, rel), 'utf8')).not.toContain(SLUG);
    }
  });

  test('main text is at most about 1,300 words, plain, with one short quotation and the required notices', () => {
    const text = mainText();
    expect(words(text).length).toBeGreaterThan(900);
    expect(words(text).length).toBeLessThanOrEqual(1350);
    expect(text).not.toContain('?');
    const quotes = text.match(/“[^”]*”/g) || [];
    expect(quotes.length).toBeLessThanOrEqual(1);
    for (const q of quotes) expect(words(q).length).toBeLessThan(15);
    expect(text).toContain('not forecasts or share advice');
    expect(text).toContain('Nothing here is advice to buy or sell shares');
    expect((text.match(/\bsells\b/g) || []).length).toBe(1);
    expect(text).toMatch(/Anthropic sells AI/);
  });

  test('answer box: at most four sentences and 120 words, no string of percentages', () => {
    const answer = clean(doc.querySelector('main .answer'));
    const sentences = answer.replace(/^Answer\.\s*/, '').split(/(?<=\.)\s+(?=[A-Z])/);
    expect(sentences.length).toBeLessThanOrEqual(4);
    expect(words(answer).length).toBeLessThanOrEqual(120);
    expect((answer.match(/\d%/g) || []).length).toBeLessThanOrEqual(1);
  });

  test('order: Anthropic reports, then the data test, then predictions; MCP link near the end; continual improvement', () => {
    const ids = [...doc.querySelectorAll('main h2')].map(h => h.id);
    const at = id => ids.indexOf(id);
    for (const id of ['use', 'anthropic', 'test', 'industries', 'future', 'decide', 'trust', 'reads', 'limits', 'improve', 'references']) {
      expect(at(id)).toBeGreaterThanOrEqual(0);
    }
    expect(at('use')).toBeLessThan(at('anthropic'));
    expect(at('anthropic')).toBeLessThan(at('test'));
    expect(at('test')).toBeLessThan(at('future'));
    expect(at('future')).toBeLessThan(at('decide'));
    const mcp = [...doc.querySelectorAll('main a[href="/mcp/"]')];
    expect(mcp).toHaveLength(1);
    expect(mcp[0].closest('p').previousElementSibling.id === 'trust' || mcp[0].closest('p').previousElementSibling.previousElementSibling.id === 'trust').toBe(true);
    expect(doc.querySelector('h2#improve')?.textContent.trim()).toBe('Continual improvement');
    expect(doc.querySelectorAll('section[aria-labelledby="improve"] li').length).toBeGreaterThanOrEqual(2);
  });

  test('claim table: one row per claim, short data cells, a verdict word in each row, and all three verdicts used', () => {
    const table = doc.querySelector('#claim-table');
    expect([...table.querySelectorAll('thead th')].map(th => clean(th).toLowerCase()))
      .toEqual(['anthropic’s claim', 'what the data show', 'verdict']);
    const rows = [...table.querySelectorAll('tbody tr')];
    expect(rows.length).toBeGreaterThanOrEqual(6);
    expect(rows.length).toBeLessThanOrEqual(10);
    const verdicts = [];
    for (const tr of rows) {
      const [data, verdict] = tr.querySelectorAll('td');
      const cell = clean(data);
      expect(cell).toMatch(/\.$/);
      expect(cell.split(/(?<=\.)\s+(?=[A-Z])/).length).toBeLessThanOrEqual(2);
      const figures = (cell.match(/\d[\d.,]*\d|\d/g) || []).filter(n => !/^(19|20)\d\d$/.test(n));
      expect(figures.length).toBeLessThanOrEqual(4);
      expect(cell).not.toMatch(/\b(SAAR|BTOS|CapEx|FY\d\d|C30|NAICS|JOLTS)\b/);
      const v = clean(verdict);
      expect(v).toMatch(/^(Agrees|Does not agree|Cannot be told)\b/);
      verdicts.push(...(v.match(/Agrees|Does not agree|Cannot be told/g)));
    }
    for (const word of ['Agrees', 'Does not agree', 'Cannot be told']) expect(verdicts).toContain(word);
  });

  test('every number in the Anthropic section, the answer and the claim table is in facts.csv', () => {
    const haystack = facts.rows.map(r => `${r.definition} ${r.measure}`).join(' | ');
    const values = new Set(facts.rows.map(r => Number(r.value)));
    const blocks = [doc.querySelector('main .answer'), doc.querySelector('#anthropic + p + ul.claims'), doc.querySelector('#claim-table tbody')];
    const missing = [];
    for (const block of blocks) {
      expect(block).not.toBeNull();
      for (const n of clean(block).match(/\d+(?:\.\d+)?/g) || []) {
        if (/^(19|20)\d\d$/.test(n)) continue;
        if (values.has(Number(n)) || haystack.includes(n)) continue;
        missing.push(n);
      }
    }
    expect(missing).toEqual([]);
  });

  test('six industries, short cells, and the figures fold per industry', () => {
    const table = doc.querySelector('#industry-table');
    expect([...table.querySelectorAll('tbody th')].map(clean)).toEqual(INDUSTRIES);
    for (const td of table.querySelectorAll('tbody td')) {
      expect(clean(td)).toMatch(/\.$/);
      expect(words(clean(td)).length).toBeLessThanOrEqual(16);
    }
    const fold = doc.querySelector('#figures + details');
    expect([...fold.querySelectorAll('h3')].map(clean)).toEqual(INDUSTRIES);
    for (const ul of fold.querySelectorAll('h3 + ul')) expect(ul.querySelectorAll('li').length).toBeGreaterThanOrEqual(5);
    expect(fold.textContent).toContain('February 2020, which is set to 100');
    for (const n of ['USD 144,910', '163.2 (February 2020 = 100)', '137.7 (February 2020 = 100)', '82.0 (February 2020 = 100)', 'USD 90,090', '318,512']) {
      expect(fold.textContent).toContain(n);
    }
  });

  test('predictions to 2030: few, each with basis, a confidence word and the sign that would prove it wrong', () => {
    const items = doc.querySelectorAll('#future ~ ol.predictions > li');
    expect(items.length).toBeGreaterThanOrEqual(3);
    expect(items.length).toBeLessThanOrEqual(6);
    for (const li of items) {
      const t = clean(li);
      expect(t).toMatch(/Basis:/);
      expect(t).toMatch(/Confidence: (likely|even chance|unlikely)\b/);
      expect(t).toMatch(/Wrong if:/);
    }
  });

  test('decision cards: three roles, two short items each', () => {
    const cards = doc.querySelectorAll('.decisions .card');
    expect([...cards].map(c => clean(c.querySelector('h3')))).toEqual(['Chief executive', 'Hiring manager', 'Team leader']);
    for (const card of cards) {
      const items = card.querySelectorAll('li');
      expect(items).toHaveLength(2);
      for (const li of items) expect(words(clean(li)).length).toBeLessThanOrEqual(12);
    }
  });

  test('Anthropic publications fold lists each read publication with a date and an anthropic.com link', () => {
    const items = doc.querySelectorAll('#anthropic-reads ol.reads > li');
    expect(items.length).toBeGreaterThanOrEqual(20);
    for (const li of items) {
      expect(clean(li)).toMatch(/^\d{1,2} [A-Z][a-z]{2} 20(25|26):/);
      expect(li.querySelector('a').href).toMatch(/^https:\/\/www\.anthropic\.com\//);
    }
    const text = doc.querySelector('#anthropic-reads').textContent;
    for (const slug of ['labor-market-impacts', 'economic-index-december-2026-report', 'working-with-ai', 'the-anthropic-economic-index']) {
      expect(doc.querySelector(`#anthropic-reads a[href*="${slug}"]`)).not.toBeNull();
    }
    expect(text).toContain('Dec 2026');
  });

  test('the one-week limit names the usage samples it covers', () => {
    const limit = method.split('\n').find(line => line.includes('**One-week samples.'));
    expect(limit).not.toMatch(/1 (?:to|through) 11/);
    expect(limit).toContain('Publications 3, 8, 9 and 11');
    expect(limit).toMatch(/Claude\.ai sample in publication 4/);
  });

  test('robot costs cover only tasks robots can perform and use time-adjusted compensation', () => {
    const link = 'https://www.anthropic.com/research/what-work-can-robots-do';
    const entry = doc.querySelector(`#anthropic-reads a[href="${link}"]`).closest('li');
    const study = method.split('\n').find(line => line.includes(link));
    for (const summary of [clean(entry), study]) {
      expect(summary).toContain('19,000 O*NET task descriptions');
      expect(summary).toContain('7,594 physical tasks');
      expect(summary).toMatch(/For (tasks robots could perform|exposed tasks only).*annual robot costs.*total compensation.*time spent/i);
    }
    expect(facts.rows.find(r => r.link === link)).toMatchObject({ value: '0.3', unit: 'percent of all US work time' });
    expect(clean(doc.querySelector('.claims'))).toContain('0.3% of all U.S. work time');
  });

  test('the first Economic Index dates both observations to the December sample in Appendix E', () => {
    const samples = facts.rows.filter(r => r.link.endsWith('/the-anthropic-economic-index'));
    expect(samples.map(r => r.year)).toEqual(['2024', '2024']);
    for (const row of samples) {
      expect(row.measure).toContain('16 to 23 Dec 2024');
      expect(row.source).toContain('10 Feb 2025');
    }
  });

  test('March alone compares unemployment in the highest exposure quartile with zero exposure', () => {
    expect(clean(doc.querySelector('.claims'))).toMatch(
      /March[^.]*no statistically detectable increase in unemployment[^.]*highest exposure quartile[^.]*zero exposure/);
    const row = [...doc.querySelectorAll('#claim-table tbody tr')]
      .find(tr => /unemployment/i.test(clean(tr.querySelector('th'))));
    expect(clean(row.querySelector('th'))).toMatch(/March.*highest exposure quartile.*zero exposure/);
    expect(clean(row.querySelector('td:last-child'))).toMatch(/^Cannot be told/);
    const claim = method.split('\n').find(line => line.includes('LNS14000000'));
    expect(claim).toMatch(/highest exposure quartile.*zero exposure \(10\) \|/);
    expect(claim).toContain('Cannot be told');
  });

  test('charts are accessible and their numbers match facts.csv', () => {
    const svgs = doc.querySelectorAll('main figure svg.chart');
    expect(svgs).toHaveLength(2);
    for (const svg of svgs) {
      expect(svg.getAttribute('role')).toBe('img');
      expect(svg.querySelector('title')?.textContent.trim().length).toBeGreaterThan(20);
      expect(svg.querySelector('desc')?.textContent.trim().length).toBeGreaterThan(40);
    }
    const svgText = [...svgs].map(s => s.textContent).join(' ');
    for (const check of ['48.7%', '43.2%', '36.5%', '24.8%', '18.4%', '15.6%', '9.5%', '178.2', '82.0', 'All U.S. postings', '107.1']) {
      expect(svgText).toContain(check);
    }
  });

  test.each([
    // Cash dividends to shareholders, cash repurchases and selected capital spending, USD millions.
    ['2019', [[14652, 594, 24361], [8959, 4039, 14116], [1500, 3500, 6636], [15198, 10188, 23919], [6946, 1511, 15418]]],
    ['2025', [[17231, 20273, 28358], [12751, 12079, 17347], [3995, 5018, 12553], [8472, 13879, 20915], [5059, 4486, 13221]]],
  ])('five majors use shareholder cash flows and unrounded spending in %s', (year, accounts) => {
    const companies = ['ExxonMobil', 'Chevron', 'ConocoPhillips', 'Shell', 'BP'];
    const measures = ['cash dividends to shareholders', 'share repurchases', 'capital expenditures'];
    const rows = facts.rows.filter(r => r.industry === 'Oil_Gas' && r.year === year);
    let cash = 0, spending = 0;
    for (const [index, company] of companies.entries()) {
      const amounts = measures.map(measure => {
        const matches = rows.filter(r => r.measure === `${company} ${measure} (${year})`);
        expect(matches).toHaveLength(1);
        expect(matches[0].unit).toBe('USD million');
        return Number(matches[0].value);
      });
      expect(amounts).toEqual(accounts[index]);
      const subtotal = amounts[0] + amounts[1];
      const payout = rows.find(r => r.measure === `${company} dividends plus buybacks (${year})`);
      expect(payout).toMatchObject({ value: (subtotal / 1000).toFixed(3), unit: 'USD billion' });
      cash += subtotal;
      spending += amounts[2];
    }
    for (const [measure, amount] of [['dividends plus buybacks', cash], ['capital expenditures', spending]]) {
      const total = rows.find(r => r.measure === `Five oil majors combined ${measure} (${year})`);
      expect(total).toMatchObject({ value: (amount / 1000).toFixed(3), unit: 'USD billion' });
    }
    const ratio = (100 * cash / spending).toFixed(1);
    expect(method).toContain(`USD ${(cash / 1000).toFixed(3)}B (${ratio}% of USD ${(spending / 1000).toFixed(3)}B)`);
    if (year === '2025') {
      const figures = clean(doc.querySelector('#figures + details'));
      expect(figures).toContain(`USD ${(cash / 1000).toFixed(3)}B`);
      expect(figures).toContain(`${ratio}% of`);
    }
  });

  test('technology spending compares cash purchases with each preceding fiscal year', () => {
    // Cash flow statements, USD millions, in Microsoft, Alphabet and Meta order.
    const prior = [64551, 52535, 37256];
    const latest = [115948, 91447, 69691];
    const companies = ['Microsoft', 'Alphabet', 'Meta Platforms'];
    const amounts = companies.map((company, i) => {
      const row = facts.rows.find(r => r.measure.startsWith(`${company} cash additions to PP&E`));
      expect(row.year).toBe(i === 0 ? '2026' : '2025');
      expect(row.definition).toContain(`$${(prior[i] / 1000).toFixed(3)}B`);
      expect(row.unit).toBe('USD billion');
      return Math.round(Number(row.value) * 1000);
    });
    expect(amounts).toEqual(latest);
    const base = prior.reduce((a, b) => a + b);
    const sum = amounts.reduce((a, b) => a + b);
    const growth = (100 * (sum / base - 1)).toFixed(2);
    const total = facts.rows.find(r => r.measure.startsWith('Microsoft Alphabet and Meta combined'));
    expect(total.value).toBe((sum / 1000).toFixed(3));
    expect(total.definition).toContain(`$${(base / 1000).toFixed(3)}B`);
    expect(total.definition).toContain(`${growth}%`);
    expect(method).toContain(`${growth}% from USD ${base / 1000}B to USD ${sum / 1000}B`);
  });

  test('factory payrolls use the 2020 average and the first eleven months of 2026', () => {
    const row = facts.rows.find(r => r.measure === 'Total manufacturing payroll employment (2026 YTD)');
    expect(row.definition).toContain('12,125.0k in 2020');
    const rise = (100 * (Number(row.value) / 12125 - 1)).toFixed(1);
    expect(clean(doc.querySelector('#industry-table'))).toContain(`Factory jobs +${rise}%`);
    expect(clean(doc.querySelector('#figures + details'))).toContain(
      `January to November 2026, ${rise}% above the 2020 average`);
    expect(method).toContain(`manufacturing payrolls +${rise}%`);
  });

  test('EU information vacancies compare the 2025 quarterly mean with 2022', () => {
    const row = facts.rows.find(r => r.measure.startsWith('EU27 Information & communication (NACE J) job vacancy'));
    const base = (4.2 + 4.3 + 4.2 + 3.9) / 4;
    expect(row.definition).toContain(`${base.toFixed(2)}% in 2022`);
    const average = (2.5 + 2.4 + 2.2 + 2.2) / 4;
    expect(row.value).toBe(average.toFixed(2));
    const decline = Math.round(100 * (1 - average / base));
    const comparison = `${row.value}% in 2025, ${decline}% below 2022`;
    expect(clean(doc.querySelector('#figures + details'))).toContain(`${comparison} (${base.toFixed(2)}%)`);
    expect(method).toContain(comparison);
    expect(method).toContain('(4.2 + 4.3 + 4.2 + 3.9) / 4 = 4.15%');
  });

  test('the figures distinguish the industry baseline from annual company changes', () => {
    const intro = clean(doc.querySelector('#figures + details > p'));
    expect(intro).toMatch(/Industry changes [^.]*2020/);
    expect(intro).toContain('Company changes compare consecutive fiscal years');
  });

  test.each([
    ['SLB', 'FY2024 to FY2025', ['−2%', '+9%', '+121%']],
    ['GE Vernova', 'FY2024 to FY2025', ['+26%']],
    ['Quanta Services', 'FY2024 to FY2025', ['+27.3%', '+19.0%']],
    ['JPMorgan Chase', 'FY2024 to FY2025', ['+12.2%']],
    ['Accenture', 'FY2025 to FY2026', ['+4.5%']],
    ['Microsoft', 'FY2025 to FY2026', ['5,000 fewer']],
  ])('%s changes name both fiscal years in the figures and method', (company, period, changes) => {
    const item = [...doc.querySelectorAll('#figures + details li')].map(clean)
      .find(text => text.startsWith(company));
    expect(item).toContain(period);
    for (const change of changes) expect(item).toContain(change);
    expect(method).toContain(`${company}, ${period}`);
  });

  test('total payroll growth names the two November observations', () => {
    const [start, end] = ['2022', '2026'].map(year => Number(facts.rows.find(r =>
      r.measure.startsWith(`Total nonfarm payroll employment (Nov ${year}`)).value));
    const change = (100 * (end / start - 1)).toFixed(1);
    const period = `${change}% from November 2022 to November 2026`;
    expect(clean(doc.querySelector('#claim-table'))).toContain(period);
    expect(method).toContain(period);
  });

  test('December compares workers with above- and below-average exposure on unemployment and pay growth', () => {
    expect(clean(doc.querySelector('.claims'))).toMatch(
      /December[^.]*unemployment gap[^.]*real hourly pay growth[^.]*above- and below-average exposure/);
    const row = [...doc.querySelectorAll('#claim-table tbody tr')]
      .find(tr => clean(tr.querySelector('th')).includes('pay'));
    expect(clean(row.querySelector('th'))).toMatch(/December.*real hourly pay growth.*above- and below-average exposure/);
    expect(clean(row.querySelector('td:last-child'))).toMatch(/^Cannot be told/);
    const claim = method.split('\n').find(line => line.includes('BLS OEWS sector medians'));
    expect(claim).toMatch(/real hourly pay growth.*above- and below-average exposure \(23\) \|.*Cannot be told/);
    expect(method.split('\n').find(line => line.startsWith('| 23 |'))).toMatch(
      /unemployment.*real hourly pay growth.*above- and below-average exposure/);
  });

  test('the software prediction and its quarterly test use the Indeed index baseline', () => {
    const prediction = doc.querySelector('.predictions li:nth-child(2)');
    expect(clean(prediction.querySelector('strong'))).toContain('February 2020');
    expect(clean(prediction)).toMatch(/Wrong if:.*February 2020.*quarter/);
    expect(method.split('\n').find(line => line.startsWith('| 2. Entry-level'))).toContain('February 2020');
  });

  test('Figure 1 compares high adoption in shared sectors without claiming identical rankings', () => {
    for (const selector of ['#fig-ai-use-t', '#fig-ai-use > text']) {
      const heading = clean(doc.querySelector(selector));
      expect(heading).toMatch(/lowest in mining and oil and gas among the sectors shown/i);
    }
    const note = clean(doc.querySelector('#figure-1 .fignote'));
    expect(note).toMatch(/high AI use in information and professional services/i);
    expect(note).not.toMatch(/same (way|order|rank)/i);
  });

  test('the industry unemployment threshold is an editorial assumption', () => {
    const prediction = method.split('\n').find(line => line.startsWith('| 1. No AI-driven'));
    expect(prediction).toMatch(/one percentage point above the national rate.*editorial assumption/i);
    expect(prediction).not.toContain('report 10 says it would detect');
    expect(clean(doc.querySelector('.predictions li'))).toContain('one percentage point above the national rate');
  });

  test('BLS projected growth for 335000 covers appliances and components as well as electrical equipment', () => {
    const industry = 'electrical equipment, appliance, and component manufacturing';
    // Table 2.11, employment in thousands in 2025 and 2035.
    const growth = (100 * (478.6 / 429.1 - 1)).toFixed(1);
    expect(clean(doc.querySelector('#figures + details'))).toContain(`${industry} will grow ${growth}%`);
    const row = facts.rows.find(r => r.measure.toLowerCase().includes(industry));
    expect(row).toMatchObject({ year: '2025-2035', value: growth, unit: 'percent' });
    expect(row.definition).toContain('BLS code 335000');
    const manufacturing = method.split('\n').find(line => line.startsWith('| **Manufacturing and shipbuilding**'));
    expect(manufacturing).toContain(`${industry} (BLS code 335000) will grow ${growth}%`);
  });

  test('BLS welding openings compare two forecasts for the same occupation', () => {
    const projections = facts.rows.filter(r => r.measure.includes('51-4121') && r.unit === 'openings/year');
    expect(projections.map(r => [r.year, r.value]).sort()).toEqual([
      ['2024-2034', '45600'], ['2025-2035', '40300'],
    ]);
    const figures = clean(doc.querySelector('#figures + details'));
    expect(figures).toMatch(/40,300 annual openings.*2025.*2035/);
    const revision = (100 * (1 - 40300 / 45600)).toFixed(1);
    expect(figures).toContain(`${revision}% below`);
    expect(figures).toContain('six occupations');
  });

  test('graduate unemployment uses the ACS observation year separately from the publication year', () => {
    const outcomes = facts.rows.filter(r => r.measure.startsWith('Recent college graduates unemployment rate'));
    expect(outcomes).toHaveLength(5);
    for (const row of outcomes) {
      expect(row.year).toBe('2024');
      expect(row.source).toContain('2026');
      expect(row.unit).toBe('percent');
    }
    expect(Object.fromEntries(outcomes.map(r => [r.measure.split(': ')[1], r.value]))).toEqual({
      'Computer Science': '6.99', 'Computer Engineering': '7.78', 'Electrical Engineering': '3.16',
      'Civil Engineering': '2.26', Overall: '4.21',
    });
    for (const selector of ['#claim-table', '#figures + details']) {
      expect(clean(doc.querySelector(selector))).toMatch(/2024[^.]*6\.99%[^.]*4\.21%/);
    }
  });

  test('facts.csv schema, industries, links and the new test series', () => {
    expect(facts.header).toEqual([
      'industry', 'measure', 'definition', 'place', 'year', 'value', 'unit', 'source', 'link', 'date read',
    ]);
    const industries = new Set(facts.rows.map(r => r.industry));
    for (const expected of [
      'Cross_Industry_AI', 'Oil_Gas', 'Power_DC', 'Manufacturing_Shipbuilding',
      'Construction_Trades', 'Software', 'Finance_ProfServices', 'Anthropic_Reports', 'Cross_Industry_Jobs',
    ]) {
      expect(industries.has(expected)).toBe(true);
    }
    for (const row of facts.rows) {
      for (const col of facts.header) expect(row[col]).toMatch(/\S/);
      expect(row.value).toMatch(/^-?\d+(?:\.\d+)?$/);
      expect(Number.isFinite(Number(row.value))).toBe(true);
      expect(row.link).toMatch(/^https:\/\//);
    }
    for (const row of facts.rows.filter(r => r.industry === 'Anthropic_Reports')) {
      expect(row.link).toMatch(/^https:\/\/www\.anthropic\.com\//);
    }
    const value = m => Number(facts.rows.find(r => r.measure === m)?.value);
    expect(value('U.S. total job postings index (4 Dec 2026)')).toBe(107.13);
    expect(value('U.S. total job openings (Oct 2026)')).toBe(7739);
    // derived changes quoted in the claim table
    const pct = (a, b) => Math.round((a / b - 1) * 1000) / 10;
    expect(pct(value('U.S. total job openings (Oct 2026)'), value('U.S. total job openings (2019 average)'))).toBe(8.2);
    expect(pct(value('U.S. layoffs and discharges (Oct 2026)'), value('U.S. layoffs and discharges (2019 average)'))).toBe(-13.8);
    expect(pct(value('U.S. total job postings index (4 Dec 2026)'), value('U.S. total job postings index peak (31 Mar 2022)'))).toBe(-33.5);
    const q3 = value('U.S. nonfarm business labour productivity index (Q3 2026)');
    const q4 = value('U.S. nonfarm business labour productivity index (Q4 2022)');
    expect(Math.round(((q3 / q4) ** (1 / 3.75) - 1) * 1000) / 10).toBe(2.8);
  });
});
