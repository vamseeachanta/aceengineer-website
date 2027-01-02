const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');

// The workability from a wave scatter diagram article (PR #263). The worked case is
// NDBC buoy 42002, 2021 to 2023. The tool inputs are committed under
// tests/js/fixtures/articles/workability-ndbc-42002/: the Table 3 counts, the step 2
// Weibull inputs and the hourly Hs records of 2021, 2022 and 2023. From those, the tools'
// own compute() recomputes step 1 (72.7%), step 2 (P, calm and storm means, and the
// metocean_weibull_hs fit of the hourly values), every cell of Table 4 (each year and the
// three years together), the split by cause, the headline numbers and the Figure 1 bars
// and text. The 1 March 2023 start is replayed by hand from the record.
const root = path.resolve(__dirname, '../..');
const slug = 'workability-from-a-wave-scatter-diagram';
const TITLE = 'Offshore workability from wave data';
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

// Step 3: one committed hourly record per year, each exactly as the tool was called. The
// three-year columns come from the same tool's compute() on the three records joined
// (26,280 hours, under the tool's 26,352-hour maximum; too large for one server request,
// which is why the article ran the engine on them, and the engine gave the same numbers).
const years = [2021, 2022, 2023];
const records = Object.fromEntries(years.map(y => [y, fixture(`campaign_weather_downtime_${y}.json`)]));
const downtime = args => tool('campaign-weather-downtime').compute(args).result;
const runs = Object.fromEntries(years.map(y => [y, downtime(records[y])]));
const pooledRecord = { ...records[2021], hs_m: years.flatMap(y => records[y].hs_m) };
runs.all = downtime(pooledRecord);
const month = (key, m) => runs[key].by_month.find(b => b.month === m).wait_days;
const waits = key => Object.fromEntries(runs[key].wait_hours_by_limit.map(w => [w.limit, w.wait_hours]));
const table4 = [...article.querySelectorAll('#table-4 tbody tr')];
const table4All = [...article.querySelectorAll('#table-4 tfoot td')];
const columns = [2021, 2022, 2023, 'all'];

describe('step 3: campaign_weather_downtime on the 2021, 2022 and 2023 records', () => {
  test.each([[2021, 196], [2022, 86], [2023, 21]])('the %i record is the hourly Hs of buoy 42002 with %i gaps', (y, gaps) => {
    const args = records[y];
    expect(args.first_hour_utc).toBe(`${y}-01-01T00:00Z`);
    expect(args.hs_m).toHaveLength(8760);
    expect(args.hs_m.filter(v => v === null)).toHaveLength(gaps);
    expect(args.activities).toEqual([
      { name: 'survey and rigging', hours: 12, hs_limit_m: 2.5, interruptible: true },
      { name: 'lift, lower and set down', hours: 18, hs_limit_m: 1.5 },
    ]);
  });

  test('the joined record has 26,280 hours and 303 gaps, as the article states', () => {
    expect(pooledRecord.hs_m).toHaveLength(26280);
    expect(pooledRecord.hs_m.filter(v => v === null)).toHaveLength(303);
    expect(text).toContain('303 hours missing');
  });

  test('every cell of Table 4, by month and for all starts, is the tool result rounded to 0.01 day', () => {
    expect(table4).toHaveLength(12);
    columns.forEach((key, c) => {
      table4.forEach((tr, i) => {
        const td = tr.querySelectorAll('td');
        expect(td[2 * c].textContent).toBe(round(month(key, i + 1).mean, 2));
        expect(td[2 * c + 1].textContent).toBe(round(month(key, i + 1).p80, 2));
      });
      expect(table4All[2 * c].textContent).toBe(round(runs[key].all_starts.wait_days.mean, 2));
      expect(table4All[2 * c + 1].textContent).toBe(round(runs[key].all_starts.wait_days.p80, 2));
    });
  });

  test('the 2023 all-starts sentence and the split by cause in 2023 and 2021 match the tool', () => {
    expect([runs[2021].all_starts.completed, runs[2022].all_starts.completed, runs[2023].all_starts.completed]).toEqual([364, 361, 364]);
    const all = runs[2023].all_starts.wait_days;
    expect(text).toContain(`a mean wait of ${round(all.mean, 2)} days over all 364 finished starts, a P50 of ${round(all.p50, 0)} days and a P80 of ${round(all.p80, 2)} days`);
    const w23 = waits(2023); const w21 = waits(2021);
    expect(text).toContain(`${w23.hs + w23.missing} hours were waited: ${w23.hs} are charged to Hs and ${w23.missing} to missing data`);
    expect(text).toContain(`For 2021 the split is ${w21.hs} hours to Hs and ${w21.missing} to missing data`);
    const pct = (w, n) => round(100 * w.missing / (w.hs + w.missing), n);
    expect(text).toContain(`charged ${pct(w23, 1)}% of the hours waited in 2023 (${w23.missing} of ${w23.hs + w23.missing}, with 21 hours missing) but ${pct(w21, 0)}% in 2021 (${w21.missing} of ${w21.hs + w21.missing}, with 196 hours missing)`);
  });

  test('the headline and recommendations are the rounded three-year and single-year results', () => {
    const mar = month('all', 3); const jul = month('all', 7);
    expect(text).toContain(`waited a mean of ${round(mar.mean, 1)} days on weather when it started in March, and ${round(jul.mean, 1)} days when it started in July`);
    expect(text).toContain(`allow about ${round(mar.p80, 0)} days of waiting on weather. The P80 wait was ${round(mar.p80, 1)} days.`);
    expect(text).toContain(`The P80 wait was ${round(mar.p80, 1)} days. The March means in 2021 and 2023 were ${round(month(2021, 3).mean, 1)} and ${round(month(2023, 3).mean, 1)} days.`);
    const summer = [6, 7, 8, 9];
    const pooledMax = Math.max(...summer.map(m => month('all', m).p80));
    expect(pooledMax).toBeLessThanOrEqual(0.6);
    const yearly = years.flatMap(y => summer.map(m => ({ y, m, p80: month(y, m).p80 })));
    const worst = yearly.reduce((a, b) => (b.p80 > a.p80 ? b : a));
    expect([worst.y, worst.m]).toEqual([2022, 8]);
    expect(text).toContain(`In those months the P80 wait over the three years was 0.6 days or less. One month stands out: starts in August 2022 had a P80 wait of ${round(worst.p80, 1)} days`);
    const mar22 = month(2022, 3).mean;
    expect(mar22).toBeLessThan(Math.min(month(2021, 3).mean, month(2023, 3).mean) / 2);
    expect(text).toContain(`The March mean of 2022 was ${round(mar22, 2)} days, less than half the March mean of 2021 or 2023`);
  });

  test('the tool warning quoted for one year is the one the tool gives', () => {
    expect(tool('campaign-weather-downtime').compute(records[2023]).warnings).toContain(
      'The finished starts cover 1 start year(s). Month and date statistics from a few years do not establish long-term weather downtime.');
    expect(text).toContain('"The finished starts cover 1 start year(s). Month and date statistics from a few years do not establish long-term weather downtime."');
  });

  test('the start of 1 March 2023 waits 74 h, read from the record', () => {
    const hs = records[2023].hs_m.slice(59 * 24); // 1 March is day 60 of 2023
    let t = 0; let need = 12;
    for (; need > 0; t += 1) if (hs[t] !== null && hs[t] < 2.5) need -= 1;
    let run = 0;
    for (; run < 18; t += 1) run = hs[t] !== null && hs[t] < 1.5 ? run + 1 : 0;
    expect(t - 30).toBe(74);
    expect(text).toContain('The wait is 104 − 30 = 74 hours, or 3.08 days');
  });
});

test('Figure 1 draws the three-year mean and P80 of each month at 35 px per day from y = 240', () => {
  const bars = [...article.querySelectorAll('#figure-1 svg rect')].slice(0, 24);
  for (let m = 1; m <= 12; m += 1) {
    const w = month('all', m);
    [w.mean, w.p80].forEach((v, j) => {
      const r = bars[2 * (m - 1) + j];
      expect(Math.abs(Number(r.getAttribute('height')) - 35 * v)).toBeLessThanOrEqual(0.05 + 1e-9); // drawn to 0.1 px
      expect(Number(r.getAttribute('y')) + Number(r.getAttribute('height'))).toBeCloseTo(240, 6);
    });
  }
});

test('the Figure 1 text names the longer and shorter months as the three-year results give them', () => {
  const longer = [11, 12, 1, 2, 3, 4, 5];
  const shorter = [6, 7, 8, 9, 10];
  const lo = key => Math.min(...longer.map(m => month('all', m)[key]));
  const hi = key => Math.max(...shorter.map(m => month('all', m)[key]));
  expect(lo('mean')).toBeGreaterThan(hi('mean'));
  expect(lo('p80')).toBeGreaterThan(hi('p80'));
  const mar = month('all', 3);
  expect(article.getElementById('f1-desc').textContent).toContain(
    `Waits are longer from November to May (mean at least ${round(lo('mean'), 2)} days, P80 at least ${round(lo('p80'), 2)} days) `
    + `and shorter from June to October (mean at most ${round(hi('mean'), 2)} days, P80 at most ${round(hi('p80'), 2)} days). `
    + `March has the longest wait: mean ${round(mar.mean, 2)} days, P80 ${round(mar.p80, 2)} days.`);
});

test('step 2 names the Deckhand Weibull tool on main, why the fit still runs outside it, and what it gives here', () => {
  expect(fs.existsSync(path.join(root, 'mcp-server/tools/metocean-weibull-hs.js'))).toBe(true);
  expect(text).not.toMatch(/no tool for this fit|Deckhand does not make yet/);
  expect(text).toContain("Deckhand's metocean_weibull_hs tool [10] fits a Weibull distribution to Hs samples by maximum likelihood. It does not take the row totals of a scatter table");
  expect(article.querySelector('#table-6').textContent).toContain("Deckhand's metocean_weibull_hs fits samples, not a scatter table");
  const samples = pooledRecord.hs_m.filter(v => v !== null);
  const fit = tool('metocean-weibull-hs').compute({ hs_m: samples, n_params: 2 }).result;
  const kh = tool('hs-persistence').compute({ k: fit.weibull_shape, lam_m: fit.scale_m, h_t_m: 1.5 }).result;
  expect(text).toContain(`The tool's code, run from the repository on the ${samples.length.toLocaleString('en-US')} hourly Hs values of step 3 with two parameters, gives k = ${round(fit.weibull_shape, 3)} and scale ${round(fit.scale_m, 3)} m; the server takes requests of up to 64 KB, so this set cannot be sent to it. hs_persistence then gives P = ${round(kh.P_below, 3)} and a mean calm spell of ${round(kh.tau_calm_mean_days, 2)} days`);
  // The claim that this set cannot be sent: the request body is over the server's limit.
  const limit = Number(fs.readFileSync(path.join(root, 'mcp-server/server.js'), 'utf8').match(/const MAX_BODY_BYTES = (\d+) \* 1024;/)[1]) * 1024;
  expect(limit).toBe(65536);
  const body = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'metocean_weibull_hs', arguments: { hs_m: samples, n_params: 2 } } });
  expect(Buffer.byteLength(body)).toBeGreaterThan(limit);
  // Only the calls of Table 2 are said to have been made to the server.
  expect(text).toContain('Every call of Table 2 was made to the public server');
});

test('the JSON-LD word count is the article text without the SVG figures and chart data', () => {
  const body = article.querySelector('article').cloneNode(true);
  body.querySelectorAll('svg, script').forEach(s => s.remove());
  const words = body.textContent.split(/\s+/).filter(Boolean).length;
  const ld = JSON.parse(article.querySelector('script[type="application/ld+json"]').textContent);
  expect(ld.wordCount).toBe(String(words));
});

test('report form: numbered tables and figures are cross-referenced; Continual improvement closes the main text and references come last', () => {
  for (const id of ['table-1', 'table-2', 'table-3', 'table-4', 'table-5', 'table-6', 'figure-1', 'figure-2']) {
    expect(article.getElementById(id)).not.toBeNull();
    expect(article.querySelector(`a[href="#${id}"]`)).not.toBeNull();
  }
  const sections = [...article.querySelectorAll('article > section')];
  expect(sections.at(-1).querySelector('h2').textContent).toBe('References');
  expect(sections.at(-2).id).toBe('method');
  expect(sections.at(-3).querySelector('h2').textContent).toBe('Continual improvement');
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

// The page follows docs/article-standard.md (order, lead graphic, tool first, lettered appendices).
describe('article standard', () => {
  const E = require(path.join(root, 'assets/js/workability-engine.js'));
  const station = JSON.parse(read('assets/data/workability/ndbc-42002-2021-2023.json'));
  const words = node => node.textContent.split(/\s+/).filter(Boolean).length;

  test('the parts come in the order of the standard, with lettered appendices and references last', () => {
    const ids = [...article.querySelectorAll('article > section')].map(s => s.id);
    expect(ids).toEqual(['summary', 'what', 'tool', 'example', 'trust', 'limits-short', 'improve', 'method', 'references']);
    expect(article.querySelectorAll('#what li')).toHaveLength(3);
    // The series map follows Continual improvement, before the appendices.
    const series = article.querySelector('script[data-article-part="series"]');
    expect(series.previousElementSibling.id).toBe('improve');
    expect(series.nextElementSibling.id).toBe('method');
    const rows = JSON.parse(series.textContent).rows;
    expect(rows.filter(r => r.current).map(r => r.label)).toEqual([TITLE]);
    for (const r of rows.filter(r => !r.current)) expect(fs.existsSync(path.join(root, 'content', `${r.href}`))).toBe(true);
    // Every appendix is a shared appendix fold, lettered A to J in order; Reproduce it with Deckhand is the last.
    const folds = [...article.querySelectorAll('#method > details.ap-appendix')];
    expect(article.querySelectorAll('#method > details')).toHaveLength(folds.length);
    const parts = folds.map(d => JSON.parse(d.querySelector('script[data-article-part="appendix"]').textContent));
    expect(parts.map(p => p.letter).join('')).toBe('ABCDEFGHIJ');
    expect(parts.at(-1).title).toBe('Reproduce it with Deckhand');
    expect(folds.at(-1).querySelector('#reproduce')).not.toBeNull();
    for (const id of ['table-1', 'table-2', 'table-3', 'table-4', 'table-5', 'table-6', 'table-coverage', 'figure-1', 'figure-2']) {
      expect(article.getElementById(id).closest('details.ap-appendix')).not.toBeNull();
    }
    // Each appendix link points at a letter that exists.
    for (const a of article.querySelectorAll('a[href^="#appendix-"]')) {
      expect(parts.map(p => p.letter.toLowerCase())).toContain(a.getAttribute('href').slice(-1));
    }
  });

  test('the short factual title is the same on the page, in the head, the structured data and the blog index', () => {
    expect(article.querySelector('h1').textContent).toBe(TITLE);
    expect(article.querySelector('title').textContent).toBe(`${TITLE} | AceEngineer`);
    for (const p of ['og:title']) expect(article.querySelector(`meta[property="${p}"]`).content).toBe(TITLE);
    expect(article.querySelector('meta[name="twitter:title"]').content).toBe(TITLE);
    const ld = [...article.querySelectorAll('script[type="application/ld+json"]')].map(s => JSON.parse(s.textContent));
    expect(ld[0].headline).toBe(TITLE);
    expect(ld[1].itemListElement.at(-1).name).toBe(TITLE);
    const links = [...index.querySelectorAll(`a[href="${slug}.html"]`)];
    expect(links.filter(a => a.textContent === TITLE)).toHaveLength(2);
    expect(article.body.textContent + index.body.textContent).not.toContain('Which months');
    expect(TITLE).not.toContain('?');
    for (const h of article.querySelectorAll('article h2, article h3')) expect(h.textContent).not.toContain('?');
  });

  // Lead graphic: the share of hours within 1.5 m by month at buoy 42002, lowest, median and highest year.
  const yearly = [2021, 2022, 2023].map((y, k) => E.analyseSeries(
    { first_hour_utc: `${y}-01-01T00:00Z`, hs_m: station.hs_m.slice(8760 * k, 8760 * (k + 1)) },
    { hs: 1.5, hours: 18, prepHours: 12, prepHs: 2.5 }));
  const spread = vals => { const s = [...vals].sort((a, b) => a - b); return [s[0], s[1], s[2]]; };
  const rangeRows = el => JSON.parse(el.textContent).rows.map(r => [r.label, r.low, r.median, r.high]);

  test('the graphic directly under the summary is the monthly share at the 1.5 m limit from the stored record', () => {
    const box = article.querySelector('#summary .highlight-box');
    const lead = box.nextElementSibling;
    expect(lead.getAttribute('data-article-part')).toBe('range');
    expect(JSON.parse(lead.textContent).title).toContain('Hs at or below 1.5 m, the lift limit');
    const want = E.MONTHS.map((_, m) => [expect.any(String), ...spread(yearly.map(r => Number(round(r.months[m].share_pct, 1))))]);
    expect(rangeRows(lead)).toEqual(want);
    expect(rangeRows(lead).map(r => r[0])).toEqual(['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']);
    // The summary's seasonal sentence is the three years together.
    const pooled = E.analyseSeries(station, { hs: 1.5, hours: 18, prepHours: 12, prepHs: 2.5 }).months.map(m => m.share_pct);
    expect(Math.min(...pooled.slice(5, 9))).toBeGreaterThan(90);
    expect(Math.round(Math.min(...pooled.slice(0, 4)))).toBe(54);
    expect(Math.round(Math.max(...pooled.slice(0, 4)))).toBe(57);
    expect(box.textContent).toContain('over 90% from June to September, 54% to 57% from January to April');
  });

  test('the public example chart is the yearly mean wait by start month, as in Table 4', () => {
    const chart = article.querySelector('#example script[data-article-part="range"]');
    const want = E.MONTHS.map((_, m) => [expect.any(String), ...spread(yearly.map(r => Number(round(r.months[m].wait.mean, 2))))]);
    expect(rangeRows(chart)).toEqual(want);
    const ex = article.getElementById('example').textContent.replace(/\s+/g, ' ');
    const summer = yearly.flatMap((r, k) => [5, 6, 7, 8].map(m => ({ y: 2021 + k, m, v: r.months[m].wait.mean })));
    const rest = summer.filter(x => !(x.y === 2022 && x.m === 7));
    expect(round(Math.max(...rest.map(x => x.v)), 2)).toBe('0.42');
    expect(round(yearly[1].months[7].wait.mean, 2)).toBe('1.66');
    expect(ex).toContain('Starts from June to September waited a mean of 0.42 days or less in every year, except August 2022 at 1.66 days.');
    const mar = spread(yearly.map(r => r.months[2].wait.mean)).map(v => round(v, 2));
    expect(ex).toContain(`March starts waited ${mar[0]} to ${mar[2]} days.`);
  });

  test('the executive summary stands alone in at most 120 words and its numbers are the tool result', () => {
    const box = article.querySelector('#summary .highlight-box');
    expect(words(box)).toBeLessThanOrEqual(120);
    expect(box.querySelector('a')).toBeNull();
    expect(box.textContent).not.toMatch(/[Ss]ection|[Tt]able \d|[Ff]igure \d|[Ss]ee below|[Ss]ee above|later/);
    const r = E.analyseSeries(station, { hs: 1.5, hours: 18, prepHours: 12, prepHs: 2.5 });
    expect(box.textContent).toContain(`Hs was at or below 1.5 m in ${round(r.share_pct, 1)}% of the hours, about ${round(r.share_pct * 3.6525, 0)} days a year`);
    for (const job of ['an installation', 'a lift', 'a dive', 'a survey', 'an inspection']) expect(box.textContent).toContain(job);
    expect(box.textContent).toContain('choose the season and the waiting time to budget');
  });

  test('the main text before the appendices is about 700 words at most, the tool comes before any method', () => {
    const top = article.querySelector('article').cloneNode(true);
    top.querySelectorAll('svg, script, details, #references, #improve, table, pre, noscript, form').forEach(n => n.remove());
    expect(words(top)).toBeLessThanOrEqual(700);
    const order = [...article.querySelectorAll('article > section')].map(s => s.id);
    expect(order.indexOf('tool')).toBeLessThan(order.indexOf('method'));
  });

  test('the notice is at the tool, the reproduce part has one prompt and one link to /mcp/, dated', () => {
    expect(article.getElementById('tool').textContent).toContain('Screening result. Verify with a qualified engineer before use.');
    const rep = article.getElementById('reproduce');
    expect(rep.querySelectorAll('pre')).toHaveLength(1);
    expect(rep.querySelectorAll('a[href="/mcp/"]')).toHaveLength(1);
    expect(rep.textContent).toContain('Called on 1 January 2027 (server commit 98b31490), scatter_workability returned 72.7%, as it did on 31 December 2026.');
    expect(rep.textContent).toContain('This sends the table to the Deckhand server.');
  });
});

test('docs/article-standard.md carries the owner standard of 1 January 2027, not the earlier question-title rule', () => {
  const std = read('docs/article-standard.md');
  for (const line of [
    '1. Title: short and factual, the subject in a few words ("Subsea pipeline wall thickness").',
    'Directly under it one graphic that carries the answer',
    'Labels name the project, not the reader: "Project design pressure", not "Your design pressure".',
    '9. Appendices, lettered, at the end, each in a fold',
    'References last.',
    '`python3 ~/ws/_pm/ref_links.py check PAGE.html`',
  ]) expect(std).toContain(line);
  expect(std).not.toMatch(/Title as the reader's question/);
  expect(read('AGENTS.md')).not.toContain('an article title and its summary question excepted');
});
