/**
 * Workability engine for the article "Workability from a wave scatter diagram".
 *
 * Pure functions, no DOM. Runs in the browser (window.WorkabilityEngine) and in Node (module.exports).
 * Nothing leaves the page: every number is worked out from the table the reader gives or from the
 * stored record of NDBC buoy 42002.
 *
 * - parseTable(text): reads a pasted wave table, either a scatter diagram (Hs rows, Tp columns) or an
 *   hourly time series (time, Hs, optional Tp). Returns { kind, ... } or { error }.
 * - scatterShare(scatter, limits): share of the counts with Hs (and Tp, if given) at or below the limits,
 *   the rule of Deckhand scatter_workability (bin centres).
 * - analyseSeries(series, job): share of hours that meet the limits by month, and the wait on weather
 *   from every UTC midnight, the replay of Deckhand campaign_weather_downtime
 *   (digitalmodel HourlyCampaign): limits strictly below, a missing hour blocks, starts that do not finish
 *   before the record ends are left out.
 */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.WorkabilityEngine = api;
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const MAX_HOURS = 10 * 8784; // ten years of hourly values
  const MISSING = new Set(['', 'na', 'mm', '-', '99', '99.0', '99.00', '999', '999.0', '9999']);

  /** numpy.percentile(values, q), linear, on sorted values. */
  function percentileSorted(sorted, q) {
    const n = sorted.length;
    const v = (n - 1) * (q / 100);
    const lo = Math.min(Math.max(Math.floor(v), 0), n - 1);
    const hi = Math.min(lo + 1, n - 1);
    const t = v - Math.floor(v);
    const a = sorted[lo];
    const d = sorted[hi] - a;
    return t >= 0.5 ? sorted[hi] - d * (1 - t) : a + d * t;
  }

  /** P80 of whole hours in fifths of an hour, as campaign_weather_downtime, returned in days. */
  function p80Days(sorted) {
    const n = sorted.length;
    const k = Math.floor((4 * (n - 1)) / 5);
    const r = (4 * (n - 1)) % 5;
    const upper = r ? k + 1 : k;
    return ((5 - r) * sorted[k] + r * sorted[upper]) / 120;
  }

  function stats(waitHours) {
    if (!waitHours.length) return null;
    const sorted = [...waitHours].sort((a, b) => a - b);
    const days = sorted.map(h => h / 24);
    return {
      finished: sorted.length,
      mean: days.reduce((s, d) => s + d, 0) / days.length,
      p50: percentileSorted(days, 50),
      p80: p80Days(sorted),
    };
  }

  // ---------------------------------------------------------------- parsing

  function splitRow(line) {
    const t = line.trim();
    if (/[\t;]/.test(t)) return t.split(/[\t;]/).map(s => s.trim());
    if (t.includes(',')) return t.split(',').map(s => s.trim());
    return t.split(/\s+/);
  }

  function isNumber(s) {
    return typeof s === 'string' && /^[+-]?(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?$/.test(s) && Number.isFinite(Number(s));
  }

  /** A bin label "1-1.5", "1–1.5" or "0.75" gives its centre. */
  function binCentre(s) {
    const t = String(s).replace(/\(.*\)/, '').replace(/[ms]$/i, '').trim();
    if (isNumber(t)) return Number(t);
    const m = t.match(/^([+-]?\d*\.?\d+)\s*(?:-|–|to)\s*([+-]?\d*\.?\d+)$/);
    if (m) return (Number(m[1]) + Number(m[2])) / 2;
    return null;
  }

  // 2023-01-01 00:00, 2023-01-01T00:00Z, 2023-01-01T00:00:00Z, 2023-01-01 00, or "2023 01 01 00 [00]".
  const TIME = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2})(?::(\d{2}))?(?::(\d{2}))?Z?$/;

  function parseSeries(lines) {
    const rows = [];
    for (let n = 0; n < lines.length; n += 1) {
      let cells = splitRow(lines[n]);
      let stamp = null;
      // NDBC standard meteorological order: YY MM DD hh [mm] ... is not read here; give time, Hs, Tp.
      if (cells.length >= 2 && /^\d{4}-\d{2}-\d{2}$/.test(cells[0]) && /^\d{2}(:\d{2}){0,2}Z?$/.test(cells[1])) {
        stamp = `${cells[0]}T${cells[1]}`;
        cells = cells.slice(2);
      } else {
        stamp = cells[0];
        cells = cells.slice(1);
      }
      const m = String(stamp).match(TIME);
      if (!m) {
        if (n === 0 && rows.length === 0) continue; // a header line
        return { error: `Line ${n + 1}: the first value must be a UTC time such as 2023-03-01 00:00.` };
      }
      if ((m[5] && m[5] !== '00') || (m[6] && m[6] !== '00')) {
        return { error: `Line ${n + 1}: give one value per whole hour (minutes 00).` };
      }
      const ms = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]));
      const d = new Date(ms);
      if (d.getUTCMonth() !== Number(m[2]) - 1 || d.getUTCDate() !== Number(m[3]) || Number(m[4]) > 23) {
        return { error: `Line ${n + 1}: ${stamp} is not a valid date and hour.` };
      }
      const value = (s, name) => {
        if (s === undefined || MISSING.has(String(s).toLowerCase())) return { v: null };
        if (!isNumber(s)) return { error: `Line ${n + 1}: ${name} "${s}" is not a number.` };
        const v = Number(s);
        if (v < 0 || v > 30 && name === 'Hs' || v > 60) return { error: `Line ${n + 1}: ${name} ${s} is outside the range of wave data.` };
        return { v };
      };
      const hs = value(cells[0], 'Hs');
      if (hs.error) return hs;
      const tp = cells.length > 1 ? value(cells[1], 'Tp') : { v: null };
      if (tp.error) return tp;
      rows.push({ ms, hs: hs.v, tp: tp.v, hasTp: cells.length > 1 });
    }
    if (rows.length < 2) return { error: 'Give at least two hourly rows: time, Hs (m) and, if you have it, Tp (s).' };
    for (let i = 1; i < rows.length; i += 1) {
      if (rows[i].ms <= rows[i - 1].ms) return { error: 'The times must increase from one row to the next.' };
    }
    const first = rows[0].ms;
    const hours = (rows.at(-1).ms - first) / 3600e3 + 1;
    if (hours > MAX_HOURS) return { error: 'The record is longer than ten years. Give ten years or less.' };
    const hs = new Array(hours).fill(null);
    const withTp = rows.some(r => r.hasTp && r.tp !== null);
    const tp = withTp ? new Array(hours).fill(null) : null;
    for (const r of rows) {
      const i = (r.ms - first) / 3600e3;
      hs[i] = r.hs;
      if (tp) tp[i] = r.tp;
    }
    if (!hs.some(v => v !== null)) return { error: 'The record has no Hs values.' };
    return { kind: 'series', first_hour_utc: new Date(first).toISOString().slice(0, 16) + 'Z', hs_m: hs, tp_s: tp };
  }

  function parseScatter(lines) {
    const head = splitRow(lines[0]);
    // The header starts with a corner cell ("Hs\Tp") unless it is one cell shorter than the rows.
    const rowLength = splitRow(lines[1]).length;
    const tpCells = binCentre(head[0]) !== null && head.length === rowLength - 1 ? head : head.slice(1);
    const Tp = [];
    let totalColumn = false;
    for (let j = 0; j < tpCells.length; j += 1) {
      if (/^total$/i.test(tpCells[j]) && j === tpCells.length - 1) { totalColumn = true; break; }
      const c = binCentre(tpCells[j]);
      if (c === null) return { error: `The header must hold the Tp bins in seconds. "${tpCells[j]}" is not a period.` };
      Tp.push(c);
    }
    if (!Tp.length) return { error: 'The header must hold at least one Tp bin.' };
    const Hs = [];
    const counts = [];
    for (let i = 1; i < lines.length; i += 1) {
      const cells = splitRow(lines[i]);
      if (/^total/i.test(cells[0])) continue;
      const h = binCentre(cells[0]);
      if (h === null) return { error: `Row ${i + 1}: the first cell must be the Hs bin in metres, not "${cells[0]}".` };
      const values = cells.slice(1, 1 + Tp.length);
      if (values.length !== Tp.length || cells.length > Tp.length + 1 + (totalColumn ? 1 : 0)) {
        return { error: `Row ${i + 1}: give one count for each of the ${Tp.length} Tp bins.` };
      }
      if (values.some(v => !isNumber(v) || Number(v) < 0)) {
        return { error: `Row ${i + 1}: every count must be a number of zero or more.` };
      }
      Hs.push(h);
      counts.push(values.map(Number));
    }
    if (!Hs.length) return { error: 'Give at least one Hs row under the Tp header.' };
    const increasing = a => a.every((v, i) => i === 0 || v > a[i - 1]);
    if (!increasing(Hs)) return { error: 'The Hs bins must increase down the table.' };
    if (!increasing(Tp)) return { error: 'The Tp bins must increase across the table.' };
    const total = counts.flat().reduce((s, v) => s + v, 0);
    if (!(total > 0)) return { error: 'The counts add up to zero, so the table gives no share of time.' };
    return { kind: 'scatter', Hs, Tp, counts };
  }

  /** Reads a pasted table. A first cell that is a time makes it a time series; otherwise a scatter diagram. */
  function parseTable(text) {
    const lines = String(text || '').split(/\r?\n/).map(l => l.trim()).filter(l => l && !l.startsWith('#'));
    if (!lines.length) return { error: 'The table is empty. Paste a scatter diagram or an hourly time series.' };
    // A time series has a date in the first cell of the first or (after a header) the second line.
    if (lines.slice(0, 2).some(l => /^\d{4}-\d{2}-\d{2}/.test(splitRow(l)[0]))) return parseSeries(lines);
    if (lines.length < 2) return { error: 'A scatter diagram needs a header of Tp bins and at least one Hs row.' };
    return parseScatter(lines);
  }

  // ---------------------------------------------------------------- scatter diagram

  /** Share (%) of the counts whose Hs centre, and Tp centre if a period limit is given, are at or below the limits. */
  function scatterShare(scatter, limits) {
    const tol = (v, lim) => v <= lim || Math.abs(v - lim) <= 1e-9 * Math.max(Math.abs(v), Math.abs(lim));
    let total = 0;
    let ok = 0;
    scatter.Hs.forEach((h, i) => scatter.Tp.forEach((t, j) => {
      const c = scatter.counts[i][j];
      total += c;
      if (tol(h, limits.hs) && (limits.tp == null || tol(t, limits.tp))) ok += c;
    }));
    return { total, workable: ok, pct: total ? (ok === total ? 100 : 100 * ok / total) : null };
  }

  // ---------------------------------------------------------------- hourly replay

  /** Eligible hours (interruptible) or window starts (unbroken) of one activity. */
  function eligible(series, act) {
    const n = series.hs_m.length;
    const tp = series.tp_s;
    const bad = new Uint8Array(n);
    for (let i = 0; i < n; i += 1) {
      const h = series.hs_m[i];
      if (h === null || h >= act.hs) bad[i] = 1;
      if (act.tp != null && tp) {
        const t = tp[i];
        if (t === null || t >= act.tp) bad[i] = 1;
      }
    }
    const out = [];
    if (act.interruptible) {
      for (let i = 0; i < n; i += 1) if (!bad[i]) out.push(i);
    } else {
      let run = 0;
      for (let i = 0; i < n; i += 1) {
        run = bad[i] ? 0 : run + 1;
        if (run >= act.hours) out.push(i - act.hours + 1);
      }
    }
    return out;
  }

  function searchLeft(sorted, value) {
    let lo = 0;
    let hi = sorted.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (sorted[mid] < value) lo = mid + 1; else hi = mid;
    }
    return lo;
  }

  /**
   * Takes the stored record or a parsed hourly series (UTC start, finite readings, null gaps).
   * The job from readJob has finite limits and whole hours. The job is prepHours of work that may stop and restart at
   * Hs below prepHs, then hours without a break at Hs (and Tp) below the limits. Returns the share of hours
   * that meet the limits (at or below, as on the scatter diagram) by month, and the wait by start month.
   */
  function analyseSeries(series, job) {
    const { hs, tp, hours, prepHours = 0, prepHs } = job;
    if (!Number.isFinite(hs) || (tp != null && !Number.isFinite(tp))
        || !Number.isInteger(hours) || hours < 1 || !Number.isInteger(prepHours) || prepHours < 0
        || ((prepHours > 0 || prepHs != null) && !Number.isFinite(prepHs))) {
      throw new TypeError('Give finite wave limits and whole hours for the job.');
    }
    const start = series.first_hour_utc;
    const t0 = Date.parse(start.length === 14 ? `${start.slice(0, 13)}:00Z` : start);
    const n = series.hs_m.length;
    if (typeof start !== 'string' || !TIME.test(start) || !start.endsWith('Z') || t0 % 3600e3 !== 0
        || new Date(t0).toISOString().slice(0, 10) !== start.slice(0, 10)
        || (tp != null && series.tp_s == null) || (series.tp_s != null && series.tp_s.length !== n)) {
      throw new TypeError('Give a UTC start hour and one reading per hour for each limit.');
    }
    for (const readings of [series.hs_m, series.tp_s ?? []]) {
      for (const v of readings) {
        if (v !== null && !Number.isFinite(v)) throw new TypeError('Give finite wave readings or null for gaps.');
      }
    }
    const steps = [];
    if (prepHours > 0) steps.push({ hours: prepHours, hs: prepHs, tp: null, interruptible: true });
    steps.push({ hours, hs, tp, interruptible: false });
    const lists = steps.map(s => eligible(series, s));
    const work = steps.reduce((s, a) => s + a.hours, 0);
    const useTp = tp != null;

    const share = Array.from({ length: 12 }, () => ({ hours: 0, ok: 0 }));
    const waits = Array.from({ length: 12 }, () => []);
    const years = new Set();
    let unfinished = 0;
    const atMost = (v, lim) => v <= lim || Math.abs(v - lim) <= 1e-9 * lim;
    for (let i = 0; i < n; i += 1) {
      const d = new Date(t0 + i * 3600e3);
      const m = d.getUTCMonth();
      const h = series.hs_m[i];
      if (h !== null && (!useTp || series.tp_s[i] !== null)) {
        share[m].hours += 1;
        if (atMost(h, hs) && (!useTp || atMost(series.tp_s[i], tp))) share[m].ok += 1;
      }
      if (d.getUTCHours() !== 0) continue;
      let cursor = i;
      let done = true;
      for (let a = 0; a < steps.length; a += 1) {
        const list = lists[a];
        const first = searchLeft(list, cursor);
        if (steps[a].interruptible) {
          const last = first + steps[a].hours - 1;
          if (last >= list.length) { done = false; break; }
          cursor = list[last] + 1;
        } else {
          if (first >= list.length) { done = false; break; }
          cursor = list[first] + steps[a].hours;
        }
      }
      if (!done) { unfinished += 1; continue; }
      waits[m].push(cursor - i - work);
      years.add(d.getUTCFullYear());
    }
    const months = MONTHS.map((name, m) => ({
      month: m + 1,
      name,
      share_pct: share[m].hours ? 100 * share[m].ok / share[m].hours : null,
      hours: share[m].hours,
      wait: stats(waits[m]),
    }));
    const allHours = share.reduce((s, x) => s + x.hours, 0);
    const allOk = share.reduce((s, x) => s + x.ok, 0);
    const ranked = months.filter(m => m.hours && m.wait).sort((a, b) => a.wait.mean - b.wait.mean || a.month - b.month);
    return {
      record_hours: n,
      missing_hours: series.hs_m.filter(v => v === null).length,
      share_pct: allHours ? 100 * allOk / allHours : null,
      hours_with_data: allHours,
      all: stats(waits.flat()),
      months,
      best_months: ranked.slice(0, 3).map(m => m.month),
      unfinished,
      start_years: years.size,
      work_hours: work,
    };
  }

  return { MONTHS, parseTable, scatterShare, analyseSeries };
}));
