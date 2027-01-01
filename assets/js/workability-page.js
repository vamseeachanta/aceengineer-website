/**
 * Page wiring for the workability tool in content/blog/workability-from-a-wave-scatter-diagram.html.
 * Uses WorkabilityEngine (assets/js/workability-engine.js). Everything runs in the browser: a pasted or
 * loaded table is read with FileReader and never sent anywhere. The stored record is a static file
 * on this site.
 */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.WorkabilityPage = api;
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const EXAMPLE_TABLE = [
    'Hs\\Tp, 5, 7, 9, 11',
    '0.25, 120, 60, 10, 0',
    '0.75, 300, 220, 40, 5',
    '1.25, 90, 250, 80, 10',
    '1.75, 10, 150, 90, 15',
    '2.25, 0, 40, 60, 20',
    '2.75, 0, 5, 30, 15',
  ].join('\n');

  const fmt = (x, n) => (x === null || x === undefined ? '–' : x.toFixed(n));
  const DAYS_IN_MONTH = [31, 28.25, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  const LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

  function esc(s) {
    return String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  }

  function list(names) {
    if (names.length <= 1) return names.join('');
    return `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
  }

  /** Reads and checks the job inputs. Returns { job } or { error }. */
  function readJob(doc) {
    const num = id => {
      const t = doc.getElementById(id).value.trim();
      return t === '' ? null : Number(t);
    };
    const job = {
      hs: num('wk-hs'), tp: num('wk-tp'), hours: num('wk-hours'),
      prepHours: num('wk-prep-hours') ?? 0, prepHs: num('wk-prep-hs'),
    };
    const month = Number(doc.getElementById('wk-month').value);
    if (!(job.hs >= 0.1 && job.hs <= 10)) return { error: 'Give a wave height limit from 0.1 to 10 m.' };
    if (job.tp !== null && !(job.tp >= 1 && job.tp <= 30)) return { error: 'Give a period limit from 1 to 30 s, or leave it empty.' };
    if (!(Number.isInteger(job.hours) && job.hours >= 1 && job.hours <= 720)) return { error: 'Give the calm hours the job needs without a break as a whole number from 1 to 720.' };
    if (!(Number.isInteger(job.prepHours) && job.prepHours >= 0 && job.prepHours <= 720)) return { error: 'Give the hours of work that may stop and restart as a whole number from 0 to 720.' };
    if (job.prepHours > 0 && !(job.prepHs >= 0.1 && job.prepHs <= 10)) return { error: 'Give a wave height limit from 0.1 to 10 m for the work that may stop and restart.' };
    return { job, month };
  }

  function jobText(job) {
    const tp = job.tp !== null ? ` and Tp below ${job.tp} s` : '';
    const lift = `${job.hours} h without a break at Hs below ${job.hs} m${tp}`;
    return job.prepHours > 0 ? `${job.prepHours} h at Hs below ${job.prepHs} m, which can stop and restart, then ${lift}` : lift;
  }

  function seriesChart(r, month) {
    const max = Math.max(1, ...r.months.map(m => (m.wait ? m.wait.p80 : 0)), ...r.months.map(m => (m.wait ? m.wait.mean : 0)));
    const top = Math.ceil(max);
    const sy = 200 / top;
    let s = `<svg viewBox="0 0 560 270" role="img" aria-labelledby="wk-chart-title" xmlns="http://www.w3.org/2000/svg" font-family="Arial, sans-serif" font-size="16" fill="#0b3d5c">`;
    s += `<title id="wk-chart-title">Mean and P80 wait on weather by start month</title>`;
    const step = top <= 6 ? 1 : Math.ceil(top / 6);
    for (let v = 0; v <= top; v += step) {
      const y = (230 - v * sy).toFixed(1);
      s += `<path d="M50 ${y}H540" stroke="#d0d7de"/><text x="42" y="${(230 - v * sy + 4).toFixed(1)}" text-anchor="end">${v}</text>`;
    }
    r.months.forEach((m, i) => {
      const x = 54 + i * 40.8;
      const sel = month === m.month;
      if (m.wait) {
        const hm = m.wait.mean * sy;
        const hp = m.wait.p80 * sy;
        s += `<rect x="${x.toFixed(1)}" y="${(230 - hm).toFixed(1)}" width="15" height="${hm.toFixed(1)}" fill="#0d7680"/>`;
        s += `<rect x="${(x + 16).toFixed(1)}" y="${(230 - hp).toFixed(1)}" width="15" height="${hp.toFixed(1)}" fill="#8a450b"/>`;
      }
      s += `<text x="${(x + 15.5).toFixed(1)}" y="248" text-anchor="middle"${sel ? ' font-weight="bold"' : ''}>${m.name[0]}</text>`;
    });
    s += '<path d="M50 30V230H540" fill="none" stroke="#0b3d5c"/>';
    s += '<text transform="translate(14 130) rotate(-90)" text-anchor="middle">Wait (days)</text>';
    s += '<text x="295" y="266" text-anchor="middle">Start month</text>';
    s += '<rect x="370" y="12" width="12" height="12" fill="#0d7680"/><text x="388" y="23">Mean</text>';
    s += '<rect x="450" y="12" width="12" height="12" fill="#8a450b"/><text x="468" y="23">P80</text></svg>';
    return s;
  }

  function seriesTable(r, month) {
    let t = '<table class="comparison-table"><caption>Result by start month. Share of hours with Hs (and Tp) at or below the limit; wait from each UTC midnight.</caption>';
    t += '<thead><tr><th scope="col">Month</th><th scope="col">Hours within the limit (%)</th><th scope="col">Days of workable hours</th><th scope="col">Mean wait (days)</th><th scope="col">P80 wait (days)</th><th scope="col">Starts</th></tr></thead><tbody>';
    r.months.forEach((m, i) => {
      const days = m.share_pct === null ? null : m.share_pct / 100 * DAYS_IN_MONTH[i];
      t += `<tr${month === m.month ? ' class="wk-selected"' : ''}><th scope="row">${m.name}</th><td>${fmt(m.share_pct, 1)}</td><td>${fmt(days, 1)}</td>`
        + `<td>${m.wait ? fmt(m.wait.mean, 2) : 'no finished start'}</td><td>${m.wait ? fmt(m.wait.p80, 2) : '–'}</td><td>${m.wait ? m.wait.finished : 0}</td></tr>`;
    });
    t += `</tbody><tfoot><tr><th scope="row">All</th><td>${fmt(r.share_pct, 1)}</td><td>${fmt(r.share_pct === null ? null : r.share_pct * 3.6525, 0)}</td>`
      + `<td>${r.all ? fmt(r.all.mean, 2) : '–'}</td><td>${r.all ? fmt(r.all.p80, 2) : '–'}</td><td>${r.all ? r.all.finished : 0}</td></tr></tfoot></table>`;
    return t;
  }

  /**
   * Takes an analyseSeries result, the checked job from readJob and month 0 (all) or 1 to 12.
   * place is the phrase that names the record in the sentence: "at NOAA buoy ..." or "in your record".
   * job.tp is null unless the period limit was applied to this record.
   */
  function renderSeries(r, job, month, place) {
    const m = month ? r.months[month - 1] : null;
    const share = m ? m.share_pct : r.share_pct;
    const wait = m ? m.wait : r.all;
    const when = m ? `Starting in ${LONG[month - 1]}` : 'Starting at any midnight of the year';
    const limits = job.tp !== null ? `Hs at or below ${job.hs} m and Tp at or below ${job.tp} s hold` : `The ${job.hs} m limit is met`;
    let answer;
    if (m && m.hours === 0) {
      answer = job.tp !== null
        ? `No hour in ${LONG[month - 1]} has both Hs and Tp, so the share cannot be calculated.`
        : `The record holds no data for ${LONG[month - 1]}, so no number is given.`;
    } else if (share === null || !wait) {
      answer = `${when}, no start ${place} finishes before the record ends, so no number is given.`;
    } else {
      const days = m ? `${fmt(share / 100 * DAYS_IN_MONTH[month - 1], 1)} days of the month` : `about ${fmt(share * 3.6525, 0)} days a year`;
      answer = `${when}, a job of ${jobText(job)} ${place} waits a mean of ${fmt(wait.mean, 2)} days on weather (P80 ${fmt(wait.p80, 2)} days). `
        + `${limits} in ${fmt(share, 1)}% of the hours, ${days}.`;
    }
    if (r.best_months.length) answer += ` Best start months: ${list(r.best_months.map(k => LONG[k - 1]))}.`;
    const notes = [];
    if (r.missing_hours) notes.push(`${r.missing_hours} of ${r.record_hours} hours have no Hs; a missing hour blocks work.`);
    if (r.unfinished) {
      const starts = r.unfinished + (r.all ? r.all.finished : 0);
      notes.push(r.all ? `${r.unfinished} of ${starts} starts, near the end of the record, did not finish and are left out.`
        : `None of the ${starts} starts finished before the record ends.`);
    }
    if (r.all && r.start_years < 10) notes.push(`The finished starts cover ${r.start_years} year(s); a few years do not establish long-term weather downtime.`);
    return { answer, notes, chart: seriesChart(r, month), table: seriesTable(r, month) };
  }

  /** Takes a scatter diagram from parseTable, the checked job from readJob and WorkabilityEngine. */
  function renderScatter(sc, job, E) {
    const res = E.scatterShare(sc, { hs: job.hs, tp: job.tp });
    const tp = job.tp !== null ? ` and ${job.tp} s for Tp` : '';
    const answer = `Whole bins with centres at or below ${job.hs} m for Hs${tp} account for ${fmt(res.pct, 1)}% of the time, about ${fmt(res.pct * 3.6525, 0)} days a year. `
      + 'A limit inside a bin makes this an estimate. A scatter diagram has no time order, so it cannot give the wait. Load an hourly series for that.';
    const rows = sc.Hs.map((h, i) => ({ h, total: sc.counts[i].reduce((s, v) => s + v, 0) }));
    const peak = Math.max(...rows.map(r => r.total));
    const w = 490 / rows.length;
    let s = `<svg viewBox="0 0 560 270" role="img" aria-labelledby="wk-chart-title" xmlns="http://www.w3.org/2000/svg" font-family="Arial, sans-serif" font-size="16" fill="#0b3d5c">`;
    s += '<title id="wk-chart-title">Counts by wave height. Green marks Hs bin centres at or below the Hs limit.</title>';
    rows.forEach((r, i) => {
      const hgt = peak ? 190 * r.total / peak : 0;
      const ok = r.h <= job.hs + 1e-9;
      s += `<rect x="${(52 + i * w).toFixed(1)}" y="${(230 - hgt).toFixed(1)}" width="${(w - 3).toFixed(1)}" height="${hgt.toFixed(1)}" fill="${ok ? '#0d7680' : '#8a450b'}"/>`;
      s += `<text x="${(52 + i * w + w / 2).toFixed(1)}" y="248" text-anchor="middle">${r.h}</text>`;
    });
    s += '<path d="M50 30V230H540" fill="none" stroke="#0b3d5c"/><text x="295" y="266" text-anchor="middle">Hs bin centre (m)</text>';
    s += '<text transform="translate(18 130) rotate(-90)" text-anchor="middle">Count</text></svg>';
    let t = '<table class="comparison-table"><caption>Share of the time by Hs bin.</caption><thead><tr><th scope="col">Hs bin centre (m)</th><th scope="col">Count</th><th scope="col">Share (%)</th><th scope="col">Centre at or below the Hs limit</th></tr></thead><tbody>';
    rows.forEach(r => { t += `<tr><th scope="row">${r.h}</th><td>${r.total}</td><td>${fmt(100 * r.total / res.total, 1)}</td><td>${r.h <= job.hs + 1e-9 ? 'yes' : 'no'}</td></tr>`; });
    t += `</tbody><tfoot><tr><th scope="row">All</th><td>${res.total}</td><td>100.0</td><td>${fmt(res.pct, 1)}% by bin centre</td></tr></tfoot></table>`;
    return { answer, notes: [], chart: s, table: t, share: res.pct };
  }

  function show(doc, out) {
    doc.getElementById('wk-error').textContent = out.error || '';
    doc.getElementById('wk-answer').textContent = out.answer || '';
    doc.getElementById('wk-notes').textContent = (out.notes || []).join(' ');
    doc.getElementById('wk-chart').innerHTML = out.chart || '';
    doc.getElementById('wk-table').innerHTML = out.table || '';
  }

  /** Reads the workability form, with the stored 42002 record (or null) and WorkabilityEngine. */
  function run(doc, state, E) {
    const read = readJob(doc);
    if (read.error) { const out = { error: read.error }; show(doc, out); return out; }
    const { job, month } = read;
    let out;
    if (doc.getElementById('wk-source').value === 'own') {
      const table = E.parseTable(doc.getElementById('wk-paste').value);
      if (table.error) out = { error: table.error };
      else if (table.kind === 'scatter') out = renderScatter(table, job, E);
      else if (job.tp !== null && !table.tp_s) out = { error: 'The time series has no Tp values. Leave the period limit empty or add Tp readings.' };
      else out = renderSeries(E.analyseSeries(table, job), job, month, 'in your record');
    } else if (!state.station) {
      out = { error: 'The stored record has not loaded. Reload the page or bring your own data.' };
    } else {
      const st = state.station;
      const hourlyJob = { ...job, tp: null };
      out = renderSeries(E.analyseSeries(st, hourlyJob), hourlyJob, month, `at NOAA buoy ${st.station} (${st.years[0]} to ${st.years.at(-1)})`);
      if (job.tp !== null) {
        // Table 3 uses upper-inclusive bins every 0.5 m and 2 s. Never round a limit to a bin centre.
        const joint = job.hs % 0.5 === 0 && job.tp % 2 === 0
          ? `Across all months, ${fmt(E.scatterShare(st.scatter, job).pct, 1)}% of hours with both readings have Hs at or below ${job.hs} m and Tp at or below ${job.tp} s.`
          : 'For a joint share from the station scatter table, both limits must fall on bin edges (every 0.5 m for Hs and 2 s for Tp).';
        out.notes.unshift(`The hourly share and wait use Hs alone because the stored hourly record has no Tp. ${joint}`);
      }
    }
    show(doc, out);
    return out;
  }

  /**
   * Connects the form. options.station is the stored record, or options.load() returns a promise of it.
   * options.engine is WorkabilityEngine. Returns { run } for tests.
   */
  function init(doc, options) {
    const E = options.engine;
    const state = { station: options.station || null };
    const go = () => run(doc, state, E);
    const source = doc.getElementById('wk-source');
    const own = doc.getElementById('wk-own');
    const sync = () => { own.hidden = source.value !== 'own'; };
    source.addEventListener('change', () => { sync(); go(); });
    sync();
    doc.getElementById('wk-form').addEventListener('submit', e => { e.preventDefault(); go(); });
    ['wk-hs', 'wk-tp', 'wk-hours', 'wk-prep-hours', 'wk-prep-hs', 'wk-month'].forEach(id => doc.getElementById(id).addEventListener('change', go));
    doc.getElementById('wk-example').addEventListener('click', () => { doc.getElementById('wk-paste').value = EXAMPLE_TABLE; go(); });
    doc.getElementById('wk-file').addEventListener('change', e => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      if (file.size > 5e6) { show(doc, { error: 'The file is larger than 5 MB. Give ten years of hourly values or less.' }); return; }
      const reader = new doc.defaultView.FileReader();
      reader.onload = () => { doc.getElementById('wk-paste').value = String(reader.result); go(); };
      reader.readAsText(file);
    });
    if (state.station) go();
    else if (options.load) {
      options.load().then(d => { state.station = d; go(); }, () => go());
    }
    return { run: go, state };
  }

  return { EXAMPLE_TABLE, init, readJob, renderSeries, renderScatter };
}));
