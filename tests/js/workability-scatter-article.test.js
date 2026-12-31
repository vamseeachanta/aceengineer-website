const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');

// The workability from a wave scatter diagram article (PR #263). The worked case is
// NDBC buoy 42002, 2021 to 2023. The tool inputs are committed under
// tests/js/fixtures/articles/workability-ndbc-42002/: the Table 3 counts, the step 2
// Weibull inputs and the 2023 hourly record. From those, the tool's own compute()
// recomputes step 1 (72.7%), step 2 (P, calm and storm means) and the 2023 numbers of
// step 3 (all starts, the 2023 columns of Table 4, the split by cause). The 2021, 2022
// and three-year numbers (the other Table 4 columns, the 2021 split, the headline and
// Figure 1) have no committed input and are not recomputed here; the Figure 1 text is
// only checked against the three-year columns of Table 4.
const root = path.resolve(__dirname, '../..');
const slug = 'workability-from-a-wave-scatter-diagram';
const fixtures = path.join(root, 'tests/js/fixtures/articles/workability-ndbc-42002');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');
const fixture = name => JSON.parse(fs.readFileSync(path.join(fixtures, name), 'utf8'));
const doc = html => new JSDOM(html).window.document;
const article = doc(read(`content/blog/${slug}.html`));
const index = doc(read('content/blog/index.html'));
const text = article.querySelector('article').textContent.replace(/\s+/g, ' ');
const tool = name => require(path.join(root, 'mcp-server/tools', `${name}.js`));
const round = (x, n) => x.toFixed(n);

test('Table 3 holds exactly the scatter_workability input counts', () => {
  const args = fixture('scatter_workability.json');
  const rows = [...article.querySelectorAll('#table-3 tbody tr')];
  expect(rows).toHaveLength(args.counts.length + 1); // plus the total row
  args.counts.forEach((counts, i) => {
    const cells = [...rows[i].querySelectorAll('td')].map(td => Number(td.textContent));
    expect(cells.slice(0, -1)).toEqual(counts);
    expect(cells.at(-1)).toBe(counts.reduce((a, b) => a + b, 0));
    expect(rows[i].querySelector('th').textContent).toContain(`(${args.Hs[i]})`);
  });
  const total = args.counts.flat().reduce((a, b) => a + b, 0);
  expect(total).toBe(25647);
  expect(Number(rows.at(-1).querySelectorAll('td')[7].textContent)).toBe(total);
});

test('step 1: scatter_workability gives the stated 72.7%', () => {
  const pct = tool('scatter-workability').compute(fixture('scatter_workability.json')).result.operability_pct;
  expect(round(pct, 1)).toBe('72.7');
  expect(100 * (2959 + 9032 + 6661) / 25647).toBeCloseTo(pct, 10);
  expect(text).toContain('100 × 18,652 / 25,647 = 72.7%');
});

test('step 2: hs_persistence gives the stated P, calm and storm means', () => {
  const r = tool('hs-persistence').compute(fixture('hs_persistence.json')).result;
  expect(round(r.P_below, 3)).toBe('0.694');
  expect(round(r.tau_calm_mean_days, 2)).toBe('3.31');
  expect(round(r.tau_storm_mean_days, 2)).toBe('1.46');
  expect(text).toContain('The mean calm spell is 3.31 days and the mean storm 1.46 days');
});

describe('step 3: campaign_weather_downtime on the 2023 record', () => {
  const args = fixture('campaign_weather_downtime_2023.json');
  const r = tool('campaign-weather-downtime').compute(args).result;
  const month = m => r.by_month.find(b => b.month === m).wait_days;
  const wait = Object.fromEntries(r.wait_hours_by_limit.map(w => [w.limit, w.wait_hours]));

  test('the record is the 2023 hourly Hs of buoy 42002 with its gaps', () => {
    expect(args.first_hour_utc).toBe('2023-01-01T00:00Z');
    expect(args.hs_m).toHaveLength(8760);
    expect(args.hs_m.filter(v => v === null)).toHaveLength(21);
    expect(args.activities).toEqual([
      { name: 'survey and rigging', hours: 12, hs_limit_m: 2.5, interruptible: true },
      { name: 'lift, lower and set down', hours: 18, hs_limit_m: 1.5 },
    ]);
  });

  test('all starts, by month and by cause match the article', () => {
    expect(r.all_starts.completed).toBe(364);
    expect(round(r.all_starts.wait_days.mean, 2)).toBe('1.07');
    expect(round(r.all_starts.wait_days.p50, 2)).toBe('0.00');
    expect(round(r.all_starts.wait_days.p80, 2)).toBe('1.99');
    expect(round(month(3).mean, 2)).toBe('3.40');
    expect(round(month(7).mean, 2)).toBe('0.00');
    expect([wait.hs, wait.missing]).toEqual([9162, 147]);
    expect(text).toContain('a mean wait of 1.07 days over all 364 finished starts, a P50 of 0 days and a P80 of 1.99 days');
    expect(text).toContain('9162 are charged to Hs and 147 to missing data');
    const rows = [...article.querySelectorAll('#table-4 tbody tr')];
    rows.forEach((tr, i) => {
      const td = tr.querySelectorAll('td');
      expect(td[4].textContent).toBe(round(month(i + 1).mean, 2));
      expect(td[5].textContent).toBe(round(month(i + 1).p80, 2));
    });
  });

  test('the start of 1 March 2023 waits 74 h, read from the record', () => {
    const hs = args.hs_m.slice(59 * 24); // 1 March is day 60 of 2023
    let t = 0; let need = 12;
    for (; need > 0; t += 1) if (hs[t] !== null && hs[t] < 2.5) need -= 1;
    let run = 0;
    for (; run < 18; t += 1) run = hs[t] !== null && hs[t] < 1.5 ? run + 1 : 0;
    expect(t - 30).toBe(74);
    expect(text).toContain('The wait is 104 − 30 = 74 hours, or 3.08 days');
  });
});

test('the Figure 1 text names the longer and shorter months as the three-year columns of Table 4 give them', () => {
  const rows = [...article.querySelectorAll('#table-4 tbody tr')].slice(0, 12);
  const col = (months, j) => months.map(m => Number(rows[m - 1].querySelectorAll('td')[j].textContent));
  const longer = [11, 12, 1, 2, 3, 4, 5];
  const shorter = [6, 7, 8, 9, 10];
  const lo = j => Math.min(...col(longer, j));
  const hi = j => Math.max(...col(shorter, j));
  expect(lo(6)).toBeGreaterThan(hi(6));
  expect(lo(7)).toBeGreaterThan(hi(7));
  const f = x => x.toFixed(2);
  expect(article.getElementById('f1-desc').textContent).toContain(
    `Waits are longer from November to May (mean at least ${f(lo(6))} days, P80 at least ${f(lo(7))} days) `
    + `and shorter from June to October (mean at most ${f(hi(6))} days, P80 at most ${f(hi(7))} days).`);
});

test('step 2 names the Deckhand Weibull tool on main and why the fit still runs outside it', () => {
  expect(fs.existsSync(path.join(root, 'mcp-server/tools/metocean-weibull-hs.js'))).toBe(true);
  expect(text).not.toMatch(/no tool for this fit|Deckhand does not make yet/);
  expect(text).toContain("Deckhand's metocean_weibull_hs tool fits a Weibull distribution to Hs samples by maximum likelihood. It does not take the row totals of a scatter table");
  expect(article.querySelector('#table-6').textContent).toContain("Deckhand's metocean_weibull_hs fits samples, not a scatter table");
});

test('report form: numbered tables and figures are cross-referenced and the article ends with Continual improvement', () => {
  for (const id of ['table-1', 'table-2', 'table-3', 'table-4', 'table-5', 'table-6', 'figure-1', 'figure-2']) {
    expect(article.getElementById(id)).not.toBeNull();
    expect(article.querySelector(`a[href="#${id}"]`)).not.toBeNull();
  }
  const sections = [...article.querySelectorAll('article > section')];
  expect(sections.at(-1).querySelector('h2').textContent).toBe('Continual improvement');
  expect(text).toContain('Screening result. Verify with a qualified engineer before use.');
  for (const t of ['scatter_workability', 'hs_persistence', 'campaign_weather_downtime']) {
    expect(article.querySelector(`a[href$="docs/mcp/tools/${t}.md"]`)).not.toBeNull();
  }
});

test('the MCP product is named Deckhand and the blog index lists the article under offshore installation', () => {
  for (const t of [article.body.textContent, index.body.textContent]) expect(t).not.toMatch(/AceEngineer MCP/i);
  const topics = index.querySelector('section.article-topics');
  const offshore = [...topics.querySelectorAll('details')]
    .find(d => d.querySelector('summary').textContent === 'Offshore installation, incidents and safety');
  expect(offshore.querySelector(`a[href="${slug}.html"]`)).not.toBeNull();
  const card = index.querySelector(`.blog-post h2 a[href="${slug}.html"]`).closest('.blog-post');
  expect(card.previousElementSibling).toBe(topics);
});
