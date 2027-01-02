const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');

// The browser tool of the workability article (PR #263): assets/js/workability-engine.js and
// assets/js/workability-page.js, with the stored record of NOAA buoy 42002, 2021 to 2023.
// The engine is checked against the Deckhand tools' own compute() (campaign_weather_downtime and
// scatter_workability), on the stored record and on pasted tables; the page is run in JSDOM.
const root = path.resolve(__dirname, '../..');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');
const json = rel => JSON.parse(read(rel));
const E = require(path.join(root, 'assets/js/workability-engine.js'));
const tool = name => require(path.join(root, 'mcp-server/tools', `${name}.js`));
const fixtures = 'tests/js/fixtures/articles/workability-ndbc-42002';
const station = json('assets/data/workability/ndbc-42002-2021-2023.json');
const years = [2021, 2022, 2023];
const records = years.map(y => json(`${fixtures}/campaign_weather_downtime_${y}.json`));
const ARTICLE_JOB = { hs: 1.5, tp: null, hours: 18, prepHours: 12, prepHs: 2.5 };
const ACTIVITIES = records[0].activities;
const round = (x, n) => x.toFixed(n);

const downtime = args => tool('campaign-weather-downtime').compute(args).result;

/** The Deckhand activities for an engine job. */
const activities = job => [
  ...(job.prepHours ? [{ name: 'prep', hours: job.prepHours, hs_limit_m: job.prepHs, interruptible: true }] : []),
  { name: 'main', hours: job.hours, hs_limit_m: job.hs, ...(job.tp != null ? { tp_limit_s: job.tp } : {}) },
];

/** Every month and the all-starts mean and P80 of the engine equal the Deckhand tool. */
function expectSameAsDeckhand(series, job) {
  const mine = E.analyseSeries(series, job);
  const args = { first_hour_utc: series.first_hour_utc, hs_m: series.hs_m, activities: activities(job) };
  if (job.tp != null) args.tp_s = series.tp_s;
  const ref = downtime(args);
  for (const m of ref.by_month) {
    const w = mine.months[m.month - 1].wait;
    if (m.wait_days.mean === null) { expect(w).toBeNull(); continue; }
    expect(w.mean).toBeCloseTo(m.wait_days.mean, 12);
    expect(w.p50).toBeCloseTo(m.wait_days.p50, 12);
    expect(w.p80).toBeCloseTo(m.wait_days.p80, 12);
    expect(w.finished).toBe(m.completed);
  }
  expect(mine.all.mean).toBeCloseTo(ref.all_starts.wait_days.mean, 12);
  expect(mine.all.p80).toBeCloseTo(ref.all_starts.wait_days.p80, 12);
  expect(mine.unfinished).toBe(ref.all_starts.censored);
  return mine;
}

describe('the stored record', () => {
  test('is the committed hourly Hs of 2021, 2022 and 2023 and the Table 3 scatter, unchanged', () => {
    expect(station.station).toBe('42002');
    expect(station.years).toEqual(years);
    expect(station.first_hour_utc).toBe('2021-01-01T00:00Z');
    expect(station.hs_m).toEqual(records.flatMap(r => r.hs_m));
    const sc = json(`${fixtures}/scatter_workability.json`);
    expect(station.scatter).toEqual({ Hs: sc.Hs, Tp: sc.Tp, counts: sc.counts });
    expect(ACTIVITIES).toEqual(activities(ARTICLE_JOB).map((a, i) => ({ ...a, name: ACTIVITIES[i].name })));
  });
});

describe('the engine against the Deckhand tools', () => {
  test('the checked case gives the article numbers: every three-year Table 4 cell, 73.1%, best months', () => {
    const r = expectSameAsDeckhand(station, ARTICLE_JOB);
    const article = new JSDOM(read('content/blog/workability-from-a-wave-scatter-diagram.html')).window.document;
    const rows = [...article.querySelectorAll('#table-4 tbody tr')];
    rows.forEach((tr, i) => {
      const td = tr.querySelectorAll('td');
      expect(round(r.months[i].wait.mean, 2)).toBe(td[6].textContent);
      expect(round(r.months[i].wait.p80, 2)).toBe(td[7].textContent);
    });
    const foot = article.querySelectorAll('#table-4 tfoot td');
    expect(round(r.all.mean, 2)).toBe(foot[6].textContent);
    expect(round(r.all.p80, 2)).toBe(foot[7].textContent);
    expect(round(r.share_pct, 1)).toBe('73.1');
    expect(r.hours_with_data).toBe(25977);
    expect(round(r.months[2].share_pct, 1)).toBe('54.4'); // the article's March share
    expect(round(r.months[6].share_pct, 1)).toBe('97.1'); // and July
    expect(r.best_months).toEqual([7, 6, 9]);
  });

  test('the scatter share is scatter_workability: 72.7% at 1.5 m, and with a period limit', () => {
    const sc = station.scatter;
    expect(E.scatterShare(sc, { hs: 1.5 }).pct).toBe(tool('scatter-workability').compute({ ...sc, limits: 1.5 }).result.operability_pct);
    expect(round(E.scatterShare(sc, { hs: 1.5 }).pct, 1)).toBe('72.7');
    // A Tp limit of 9 s is an Hs limit of 0 above 9 s.
    const perTp = sc.Tp.map(t => (t <= 9 ? 2 : 0));
    const zeroRow = sc.Hs[0] <= 0; // no bin centre is at 0 m, so a 0 m limit admits nothing
    expect(zeroRow).toBe(false);
    expect(E.scatterShare(sc, { hs: 2, tp: 9 }).pct).toBeCloseTo(tool('scatter-workability').compute({ ...sc, limits: perTp }).result.operability_pct, 12);
  });

  test('a missing month cannot rank as a best start just because work resumes later', () => {
    const series = E.parseTable('2023-03-01 00:00, 0.5\n2023-07-01 00:00, 0.5\n2023-07-01 01:00, 0.5');
    const result = E.analyseSeries(series, { ...ARTICLE_JOB, hours: 2, prepHours: 0 });
    expect(result.best_months).toEqual([7, 3]);
  });

  test('invalid numbers cannot count as calm hours in the replay', () => {
    const series = { first_hour_utc: '2023-07-01T00:00Z', hs_m: [1, 1], tp_s: [7, 7] };
    const job = { ...ARTICLE_JOB, hours: 1, prepHours: 1, tp: 8 };
    for (const bad of [NaN, Infinity, true, false, new Date(0), '1', '1+2j', undefined]) {
      for (const key of ['hs_m', 'tp_s']) {
        expect(() => E.analyseSeries({ ...series, [key]: [bad, 1] }, job)).toThrow(TypeError);
      }
      for (const key of ['hs', 'tp', 'hours', 'prepHours', 'prepHs']) {
        if (bad === undefined && ['tp', 'prepHours'].includes(key)) continue;
        expect(() => E.analyseSeries(series, { ...job, [key]: bad })).toThrow(TypeError);
      }
    }
  });

  test('the replay needs a valid UTC hour and matching hourly columns', () => {
    const series = { first_hour_utc: '2023-07-01T00:00Z', hs_m: [1, 1], tp_s: [7, 7] };
    const job = { ...ARTICLE_JOB, tp: 8 };
    for (const first_hour_utc of ['2023-02-29T00:00Z', '2023-07-01T00:30Z', 'bad', new Date(0)]) {
      expect(() => E.analyseSeries({ ...series, first_hour_utc }, job)).toThrow(TypeError);
    }
    for (const tp_s of [[7], null, undefined]) {
      expect(() => E.analyseSeries({ ...series, tp_s }, job)).toThrow(TypeError);
    }
  });

  test.each([
    ['one unbroken window', { hs: 1.2, tp: null, hours: 6, prepHours: 0, prepHs: null }],
    ['a long job', { hs: 2.0, tp: null, hours: 72, prepHours: 24, prepHs: 3 }],
  ])('%s on the stored record matches campaign_weather_downtime', (_, job) => {
    expectSameAsDeckhand({ ...station, tp_s: null }, job);
  });
});

describe('bring your own wave data', () => {
  // A pasted hourly series of 40 days with gaps and Tp, made from a fixed sequence.
  const start = Date.UTC(2024, 1, 20); // crosses the leap day and a month end
  const lines = ['time,hs_m,tp_s'];
  for (let i = 0; i < 40 * 24; i += 1) {
    if (i % 97 === 5) continue; // a missing hour
    const hs = 1.25 + 0.9 * Math.sin(i / 17) + 0.3 * Math.sin(i / 3.1); // 0.05 to 2.45 m
    const tp = 7 + 2 * Math.sin(i / 29);
    const iso = new Date(start + i * 3600e3).toISOString();
    lines.push(`${iso.slice(0, 10)} ${iso.slice(11, 16)}, ${hs.toFixed(2)}, ${i % 211 === 7 ? '99' : tp.toFixed(1)}`);
  }
  const pasted = lines.join('\n');

  test('a pasted hourly series is read hour by hour, gaps kept as missing', () => {
    const t = E.parseTable(pasted);
    expect(t.kind).toBe('series');
    expect(t.first_hour_utc).toBe('2024-02-20T00:00Z');
    expect(t.hs_m).toHaveLength(40 * 24);
    expect(t.hs_m.filter(v => v === null)).toHaveLength(Math.ceil((40 * 24 - 5) / 97));
    expect(t.tp_s.filter(v => v === null).length).toBeGreaterThan(t.hs_m.filter(v => v === null).length);
  });

  test.each([
    ['Hs only', { hs: 1.4, tp: null, hours: 8, prepHours: 4, prepHs: 2 }],
    ['Hs and Tp limits', { hs: 1.6, tp: 8.5, hours: 10, prepHours: 0, prepHs: null }],
  ])('the pasted series gives the campaign_weather_downtime result (%s)', (_, job) => {
    expectSameAsDeckhand(E.parseTable(pasted), job);
  });

  test('the example scatter table gives the share counted by hand and by scatter_workability', () => {
    const Page = require(path.join(root, 'assets/js/workability-page.js'));
    const t = E.parseTable(Page.EXAMPLE_TABLE);
    expect(t).toEqual({
      kind: 'scatter', Hs: [0.25, 0.75, 1.25, 1.75, 2.25, 2.75], Tp: [5, 7, 9, 11],
      counts: [[120, 60, 10, 0], [300, 220, 40, 5], [90, 250, 80, 10], [10, 150, 90, 15], [0, 40, 60, 20], [0, 5, 30, 15]],
    });
    // Hand count: rows 0.25 to 1.25 m are within 1.5 m: 190 + 565 + 430 = 1185 of 1620 hours.
    expect(E.scatterShare(t, { hs: 1.5 }).pct).toBeCloseTo(100 * 1185 / 1620, 12);
    expect(E.scatterShare(t, { hs: 1.5 }).pct).toBe(tool('scatter-workability').compute({ Hs: t.Hs, Tp: t.Tp, counts: t.counts, limits: 1.5 }).result.operability_pct);
  });

  test('a scatter table in bin ranges with a total row and column, tab separated, reads the same', () => {
    const t = E.parseTable('Hs (m)\t4-6\t6-8\tTotal\n0-0.5\t3\t1\t4\n0.5-1\t2\t5\t7\nTotal\t5\t6\t11');
    expect(t).toEqual({ kind: 'scatter', Hs: [0.25, 0.75], Tp: [5, 7], counts: [[3, 1], [2, 5]] });
  });

  test.each([
    ['', /empty/],
    ['   \n\n# only a comment', /empty/],
    ['Hs\\Tp, 5, 7\n0.5, 1', /one count for each of the 2 Tp bins/],
    ['Hs\\Tp, 5, 7\n0.5, 1, x', /every count must be a number/],
    ['Hs\\Tp, 5, 7\n0.5, 1, 1e999', /every count must be a number/],
    ['Hs\\Tp, 5, 7\n1.5, 1, 2\n0.5, 1, 2', /Hs bins must increase/],
    ['Hs\\Tp, 5, 7\n0.5, 0, 0', /add up to zero/],
    ['Hs\\Tp, five, 7\n0.5, 1, 2', /not a period/],
    ['hello world\nthis is not a wave table', /not a period/],
    ['Hs\\Tp, 5, 7\nlow, 1, 2', /Hs bin in metres/],
    ['2023-01-01 00:00, 1.0\n2023-01-01 00:00, 1.1', /must increase/],
    ['2023-01-01 00:00, 1.0\n2023-01-01 00:30, 1.1', /whole hour/],
    ['2023-01-01 00:00, 1.0\n2023-02-30 01:00, 1.1', /not a valid date/],
    ['2023-01-01 00:00, 1.0\n2023-01-01 01:00, abc', /not a number/],
    ['2023-01-01 00:00, NaN, 7\n2023-01-01 01:00, 1, 7', /not a number/],
    ['2023-01-01 00:00, 1, nan\n2023-01-01 01:00, 1, 7', /not a number/],
    ['2023-01-01 00:00, 45\n2023-01-01 01:00, 1', /outside the range/],
    ['2023-01-01 00:00, 1.0', /at least two hourly rows/],
    ['2023-01-01 00:00, 99\n2023-01-01 01:00, 99', /no Hs values/],
  ])('a wrong or empty table gives a plain message and no number: %j', (text, message) => {
    const t = E.parseTable(text);
    expect(t.kind).toBeUndefined();
    expect(t.error).toMatch(message);
  });
});

describe('the page', () => {
  const html = read('content/blog/workability-from-a-wave-scatter-diagram.html');
  const open = () => {
    const dom = new JSDOM(html, { runScripts: 'outside-only' });
    dom.window.eval(read('assets/js/workability-engine.js'));
    dom.window.eval(read('assets/js/workability-page.js'));
    const doc = dom.window.document;
    const page = dom.window.WorkabilityPage.init(doc, { engine: dom.window.WorkabilityEngine, station });
    const set = (id, v) => { doc.getElementById(id).value = v; };
    const text = id => doc.getElementById(id).textContent;
    return { doc, page, set, text };
  };

  test('the first result shows the checked case without typing: answer, chart, table', () => {
    const { doc, text } = open();
    expect(text('wk-error')).toBe('');
    expect(text('wk-answer')).toBe('Starting at any midnight of the year, a job of 12 h at Hs below 2.5 m, which can stop and restart, then 18 h without a break at Hs below 1.5 m '
      + 'at NOAA buoy 42002 (2021 to 2023) waits a mean of 1.04 days on weather (P80 1.88 days). The 1.5 m limit is met in 73.1% of the hours, about 267 days a year. '
      + 'Best start months: July, June and September.');
    expect(doc.querySelectorAll('#wk-chart svg rect').length).toBe(24 + 2);
    const rows = [...doc.querySelectorAll('#wk-table tbody tr')];
    expect(rows).toHaveLength(12);
    expect([...rows[2].querySelectorAll('td')].map(td => td.textContent)).toEqual(['54.4', '16.9', '2.55', '4.87', '93']);
    expect(text('wk-notes')).toContain('303 of 26280 hours have no Hs');
  });

  test('choosing March gives the March numbers of the article', () => {
    const { set, page, text } = open();
    set('wk-month', '3');
    page.run();
    expect(text('wk-answer')).toContain('Starting in March, a job of');
    expect(text('wk-answer')).toContain('waits a mean of 2.55 days on weather (P80 4.87 days). The 1.5 m limit is met in 54.4% of the hours, 16.9 days of the month.');
  });

  test('at both bin edges the stored scatter gives a separate share for all months', () => {
    const { set, page, text } = open();
    set('wk-tp', '8');
    page.run();
    expect(text('wk-answer')).toContain('waits a mean of 1.04 days');
    expect(text('wk-answer')).toContain('The 1.5 m limit is met in 73.1% of the hours');
    // Table 3, first three rows and columns: (2829 + 8816 + 6266) / 25647.
    expect(text('wk-notes')).toContain('Across all months, 69.8% of hours with both readings have Hs at or below 1.5 m and Tp at or below 8 s.');
  });

  test.each([
    ['1.3', '9', '64.8'],
    ['0.8', '30', '35.0'],
    ['1.5', '9', '73.1'],
  ])('the stored record gives no joint share inside a bin (Hs %s m, Tp %s s)', (hs, tp, share) => {
    const { set, page, text } = open();
    set('wk-hs', hs); set('wk-tp', tp);
    page.run();
    expect(text('wk-answer')).toContain(`The ${hs} m limit is met in ${share}% of the hours`);
    expect(text('wk-notes')).not.toContain('%');
    expect(text('wk-notes')).toContain('The hourly share and wait use Hs alone');
    expect(text('wk-notes')).toContain('both limits must fall on bin edges');
  });

  test('own scatter counts whole bins by centre even when a limit cuts a bin', () => {
    const { set, page, text } = open();
    set('wk-source', 'own'); set('wk-paste', 'Hs\\Tp, 6-8, 8-10\n1-1.5, 3, 1');
    set('wk-hs', '1.3');
    page.run();
    expect(text('wk-answer')).toContain('Whole bins with centres at or below 1.3 m for Hs account for 100.0%');
    set('wk-tp', '8.5');
    page.run();
    expect(text('wk-answer')).toContain('Whole bins with centres at or below 1.3 m for Hs and 8.5 s for Tp account for 75.0%');
    expect(text('wk-chart')).toContain('Hs bin centres');
    expect(text('wk-table')).toContain('75.0% by bin centre');
  });

  test('own data: the example table, a pasted series, an empty and a wrong table', () => {
    const { doc, set, page, text } = open();
    set('wk-source', 'own');
    doc.getElementById('wk-source').dispatchEvent(new doc.defaultView.Event('change'));
    expect(doc.getElementById('wk-own').hidden).toBe(false);
    expect(text('wk-error')).toMatch(/table is empty/);
    expect(text('wk-answer')).toBe('');
    doc.getElementById('wk-example').click();
    expect(text('wk-answer')).toContain('Whole bins with centres at or below 1.5 m for Hs account for 73.1% of the time, about 267 days a year');
    expect(text('wk-answer')).toContain('cannot give the wait');
    set('wk-paste', '2023-03-01 00:00, 1.0\n2023-03-01 01:00, 1.0\n2023-03-01 02:00, 2.0\n2023-03-01 03:00, 1.0\n2023-03-01 04:00, 1.0');
    set('wk-hours', '2'); set('wk-prep-hours', '0');
    page.run();
    // From midnight: hours 0 and 1 are calm, so the job finishes at hour 2 with no wait.
    expect(text('wk-answer')).toContain('Starting at any midnight of the year, a job of 2 h without a break at Hs below 1.5 m in your record waits a mean of 0.00 days');
    set('wk-paste', 'Hs\\Tp, 5, 7\n0.5, 1');
    page.run();
    expect(text('wk-error')).toMatch(/one count for each/);
    expect(text('wk-answer')).toBe('');
    expect(doc.getElementById('wk-table').innerHTML).toBe('');
  });

  // Ten days, Hs 0.5 m in every hour, Tp 7 s for the first 12 h of each day and 12 s for the last 12 h.
  const tenDays = (month = 3) => Array.from({ length: 240 }, (_, i) => {
    const d = new Date(Date.UTC(2023, month - 1, 1, i));
    return `${d.toISOString().slice(0, 13).replace('T', ' ')}:00, 0.5, ${i % 24 < 12 ? 7 : 12}`;
  }).join('\n');

  test('own series with a period limit: the share names both limits, not the Hs limit alone', () => {
    const { set, page, text } = open();
    set('wk-source', 'own'); set('wk-paste', tenDays());
    set('wk-hs', '1.5'); set('wk-tp', '8'); set('wk-hours', '6'); set('wk-prep-hours', '0');
    page.run();
    expect(text('wk-error')).toBe('');
    // Hs is within 1.5 m in all 240 hours; Hs and Tp together in the 120 hours with Tp 7 s: 50.0%.
    expect(text('wk-answer')).toContain('Hs at or below 1.5 m and Tp at or below 8 s hold in 50.0% of the hours, about 183 days a year.');
    expect(text('wk-answer')).not.toMatch(/limit is met/);
    // Without the period limit every hour is within the Hs limit.
    set('wk-tp', '');
    page.run();
    expect(text('wk-answer')).toContain('The 1.5 m limit is met in 100.0% of the hours');
  });

  test('own series: a start month the record does not hold says so, and the wording reads "in your record"', () => {
    const { set, page, text } = open();
    set('wk-source', 'own'); set('wk-paste', tenDays(3));
    set('wk-hs', '1.5'); set('wk-tp', ''); set('wk-hours', '6'); set('wk-prep-hours', '0');
    set('wk-month', '7');
    page.run();
    expect(text('wk-answer')).toBe('The record holds no data for July, so no number is given. Best start months: March.');
    expect(text('wk-answer')).not.toMatch(/at your record|record at your/);
    set('wk-month', '3');
    page.run();
    expect(text('wk-answer')).toContain('Starting in March, a job of 6 h without a break at Hs below 1.5 m in your record waits a mean of 0.00 days');
  });

  test('own series distinguishes July with Hs alone from a month without data', () => {
    const { set, page, text } = open();
    const march = tenDays(3).replaceAll(', 12', ', 7');
    const july = tenDays(7).replace(/, (7|12)$/gm, ',');
    set('wk-source', 'own'); set('wk-paste', [march, july].join('\n'));
    set('wk-month', '7'); set('wk-tp', '8');
    page.run();
    expect(text('wk-answer')).toContain('No hour in July has both Hs and Tp');
    expect(text('wk-answer')).not.toContain('no data');
    set('wk-tp', '');
    page.run();
    expect(text('wk-answer')).toContain('The 1.5 m limit is met in 100.0% of the hours');
    expect(text('wk-answer')).toContain('Best start months: July and March.');
  });

  test('own series with a fully missing period column cannot give a joint share', () => {
    const { set, page, text } = open();
    set('wk-source', 'own'); set('wk-tp', '8');
    set('wk-paste', 'time,hs_m,tp_s\n2023-07-01 00:00, 0.5,\n2023-07-01 01:00, 0.5,');
    page.run();
    expect(text('wk-answer')).toBe('');
    expect(text('wk-error')).toContain('no Tp values');
  });

  test('a job that can never finish says no start finished, not that starts near the end failed', () => {
    const { set, page, text } = open();
    set('wk-hs', '0.1'); set('wk-month', '0');
    page.run();
    expect(text('wk-answer')).toContain('no start at NOAA buoy 42002 (2021 to 2023) finishes before the record ends, so no number is given.');
    expect(text('wk-notes')).toContain('None of the 1095 starts finished before the record ends.');
    expect(text('wk-notes')).not.toMatch(/near the end/);
  });

  test('inputs outside the range give no number', () => {
    const { set, page, text } = open();
    set('wk-hs', '0');
    page.run();
    expect(text('wk-error')).toMatch(/0.1 to 10 m/);
    expect(text('wk-answer')).toBe('');
    set('wk-hs', '1.5'); set('wk-hours', '2.5');
    page.run();
    expect(text('wk-error')).toMatch(/whole number/);
  });

  test('nothing the reader gives is sent: the scripts make no request, the page fetches only the stored record', () => {
    for (const f of ['assets/js/workability-engine.js', 'assets/js/workability-page.js']) {
      expect(read(f)).not.toMatch(/fetch\(|XMLHttpRequest|sendBeacon|WebSocket|<form[^>]*action/);
    }
    const inline = [...new JSDOM(html).window.document.querySelectorAll('script:not([src]):not([type])')].map(s => s.textContent).join('\n');
    expect((inline.match(/fetch\(/g) || []).length).toBe(1);
    expect(inline).toContain("fetch(form.getAttribute('data-station'))");
    const form = new JSDOM(html).window.document.getElementById('wk-form');
    expect(form.getAttribute('data-station')).toBe('{{ rootPath }}assets/data/workability/ndbc-42002-2021-2023.json');
    expect(form.hasAttribute('action')).toBe(false);
  });

  test('the station list offers only the stored station; the coverage table says which regions are not covered', () => {
    const doc = new JSDOM(html).window.document;
    const options = [...doc.querySelectorAll('#wk-source option')].map(o => o.value);
    expect(options).toEqual(['station-42002', 'own']);
    const rows = [...doc.querySelectorAll('#table-coverage tbody tr')].map(tr => [...tr.cells].map(c => c.textContent));
    expect(rows.filter(r => r[2] !== 'None').map(r => r[2])).toEqual(['Buoy 42002, 2021 to 2023 (3 years)']);
    expect(rows.filter(r => r[3] === 'Not covered')).toHaveLength(rows.length - 1);
    // 11 + 8 + 7 buoys and 2 + 1 + 4 + 3 model entries, plus 5 tide gauges, as the coverage line says.
    expect(doc.getElementById('coverage').textContent).toContain('lists 41 legacy catalogue locations, which it marks as unverified: 26 NOAA wave buoys, 10 model or reanalysis points, and 5 tide gauges');
  });
});
