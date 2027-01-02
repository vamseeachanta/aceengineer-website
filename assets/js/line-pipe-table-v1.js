// Line pipe wall table lookup: a direct port of digitalmodel
// src/digitalmodel/structural/analysis/line_pipe_table.py (pull request #9696).
// tests/js/line-pipe-table-parity.test.js checks it against the Python lookup.
//
// The table is split for the web by scripts/articles/line_pipe_web_table.py:
// `index` is index.json and `grade` is the file for one grade. Values are as
// in the Python table: required walls in 1e-7 mm (-1 unsupported, -2 failed)
// and wall utilisation per MPa or per metre.
//
// Statuses: "listed" (a table size at grid loads, the direct results),
// "interpolated" (between sizes or grid loads; log-log in load, t/D linear in
// diameter), "outside the table" (no value; nothing is extrapolated) and
// "invalid" (input that is not a number). No interpolation crosses the API
// RP 1111 burst switch at D/t = 15 or the DNV propagation range 15 < D/t2 < 45.
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.LinePipeTable = api;
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const UNSUPPORTED = -1;
  const FAILED = -2;
  const OD_TOL_MM = 1e-6;

  // Python's format(x, 'g'): six significant figures, no trailing zeros.
  function g(x) {
    if (x === 0) return '0';
    const exp = Math.floor(Math.log10(Math.abs(x)));
    if (exp < -4 || exp >= 6) {
      const [m, e] = x.toExponential(5).split('e');
      const mant = m.includes('.') ? m.replace(/0+$/, '').replace(/\.$/, '') : m;
      const n = Number(e);
      return mant + 'e' + (n < 0 ? '-' : '+') + String(Math.abs(n)).padStart(2, '0');
    }
    return String(Number(x.toPrecision(6)));
  }

  function bisectLeft(list, value) {
    let lo = 0;
    let hi = list.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (list[mid] < value) lo = mid + 1; else hi = mid;
    }
    return lo;
  }

  function decode(value, scale) {
    if (value === UNSUPPORTED) return [null, 'unsupported'];
    if (value === FAILED) return [null, 'failed'];
    return [value / scale, null];
  }

  function crossed(boundaries, ratios) {
    for (const b of boundaries) {
      if (new Set(ratios.map(r => r <= b)).size > 1) return b;
    }
    return null;
  }

  function interpolateLoad(nodes, codes, load, scale, odMm, boundaries) {
    const i = bisectLeft(nodes, load);
    if (i < nodes.length && nodes[i] === load) {
      const [value, reason] = decode(codes[i], scale);
      return [value, reason, false];
    }
    const a = i - 1;
    const b = i;
    const [ta] = decode(codes[a], scale);
    const [tb] = decode(codes[b], scale);
    if (ta === null || tb === null) return [null, 'no result at a neighbouring grid point', true];
    const edge = crossed(boundaries, [odMm / ta, odMm / tb]);
    if (edge !== null) return [null, `crosses D/t = ${g(edge)} between grid points`, true];
    const f = Math.log(load / nodes[a]) / Math.log(nodes[b] / nodes[a]);
    return [Math.exp(Math.log(ta) + f * (Math.log(tb) - Math.log(ta))), null, true];
  }

  function governing(required, indices, partial) {
    if (partial) indices = indices.filter(i => required[i] !== null);
    if (!indices.length || indices.some(i => required[i] === null)) return null;
    const largest = Math.max(...indices.map(i => required[i]));
    return indices.filter(i => required[i] === largest);
  }

  const outside = (reason, context) => ({ status: 'outside the table', reason, ...context });
  const finite = v => typeof v === 'number' && Number.isFinite(v);

  function walls(index, grade, k, loads, namedOnly) {
    const size = index.sizes[k];
    const keep = [];
    size.walls.forEach((w, j) => { if (w.labels.length || !namedOnly) keep.push(j); });
    const utilisation = index.checks.map((check, c) => {
      const source = check.same_as ?? c;
      const perUnit = grade.k_per_unit_load[source][k];
      const value = loads[check.load][1];
      return keep.map(j => (perUnit[j] === null ? null : value * perUnit[j]));
    });
    const passing = keep.map((_, j) => {
      const column = utilisation.map(row => row[j]);
      const known = column.filter(u => u !== null);
      if (known.length && Math.max(...known) > 1) return false;
      return known.length < column.length ? null : true;
    });
    const first = passing.findIndex(p => p !== false);
    return {
      nps: size.nps,
      walls: keep.map(j => size.walls[j]),
      utilisation,
      passing,
      lightest: first >= 0 && passing[first] ? first : null,
    };
  }

  // lookup(index, grade, {grade, pressure_mpa, depth_m, nps | od_mm, named_only})
  // `grade` may be null when the grade name is not in the index.
  function lookup(index, gradeData, query) {
    const { grade, pressure_mpa: pressure, depth_m: depth } = query;
    const hasNps = query.nps !== undefined && query.nps !== null;
    const hasOd = query.od_mm !== undefined && query.od_mm !== null;
    if (hasNps === hasOd) return { status: 'invalid', reason: 'give exactly one of nps and od_mm' };
    const sizes = index.sizes;
    const ods = sizes.map(s => s.od_mm);
    let od = query.od_mm;
    if (hasNps) {
      const k = sizes.findIndex(s => s.nps === query.nps);
      if (k < 0) return outside(`NPS ${g(query.nps)} is not a table size`, { nps: query.nps });
      od = ods[k];
    }
    if (!finite(od) || od <= 0) return { status: 'invalid', reason: 'outside diameter must be a positive number' };
    const context = { od_mm: od, grade, pressure_mpa: pressure, depth_m: depth };
    if (!Object.prototype.hasOwnProperty.call(index.grades, grade)) {
      return outside(`grade '${grade}' is not in the table`, context);
    }
    const loads = {
      pressure_mpa: [index.pressures_mpa, pressure],
      depth_m: [index.depths_m, depth],
    };
    for (const [name, [nodes, value]] of Object.entries(loads)) {
      if (!finite(value)) return { status: 'invalid', reason: `${name} must be a finite number`, ...context };
      if (!(nodes[0] <= value && value <= nodes[nodes.length - 1])) {
        return outside(`${name} ${g(value)} outside ${g(nodes[0])} to ${g(nodes[nodes.length - 1])}`, context);
      }
    }
    if (!gradeData || gradeData.grade !== grade) throw new Error('grade file does not match ' + grade);
    const near = [];
    ods.forEach((d, k) => { if (Math.abs(d - od) <= OD_TOL_MM) near.push(k); });
    let picks;
    if (near.length) {
      picks = [near[0]];
    } else {
      const j = bisectLeft(ods, od);
      if (j === 0 || j === ods.length) {
        return outside(`od_mm ${g(od)} outside ${g(ods[0])} to ${g(ods[ods.length - 1])}`, context);
      }
      picks = [j - 1, j];
    }
    const scale = index.required_scale;
    const checks = index.checks;
    const axes = new Set();
    const required = [];
    const reasons = [];
    checks.forEach((check, c) => {
      const source = check.same_as ?? c;
      const [nodes, value] = loads[check.load];
      const series = picks.map(k => {
        const [t, reason, interpolated] = interpolateLoad(nodes, gradeData.required[source][k], value,
          scale, ods[k], check.d_over_t_boundaries);
        if (interpolated) axes.add(check.load);
        return [t, reason];
      });
      let t;
      let reason;
      if (picks.length === 2) {
        axes.add('diameter');
        const [[t0, r0], [t1, r1]] = series;
        const d0 = ods[picks[0]];
        const d1 = ods[picks[1]];
        let edge;
        if (t0 === null || t1 === null) {
          t = null;
          reason = r0 || r1;
          if (reason === 'unsupported' || reason === 'failed') reason = `${reason} at a neighbouring table size`;
        } else if ((edge = crossed(check.d_over_t_boundaries, [d0 / t0, d1 / t1])) !== null) {
          t = null;
          reason = `crosses D/t = ${g(edge)} between table sizes`;
        } else {
          const f = (od - d0) / (d1 - d0);
          t = od * (t0 / d0 + f * (t1 / d1 - t0 / d0));
          reason = null;
        }
      } else {
        [t, reason] = series[0];
      }
      required.push(t);
      reasons.push(reason);
    });
    const status = axes.size ? 'interpolated' : 'listed';
    const codes = [...new Set(checks.map(ch => ch.code))];
    const byCode = {};
    for (const code of codes) {
      byCode[code] = governing(required, checks.map((ch, i) => (ch.code === code ? i : -1)).filter(i => i >= 0));
    }
    const independent = checks.map((ch, i) => (ch.api_proxy ? -1 : i)).filter(i => i >= 0);
    const answer = {
      status,
      ...context,
      interpolated: [...axes].sort(),
      required_mm: required,
      reasons,
      governing_by_code: byCode,
      governing: governing(required, independent),
      governing_supported: governing(required, independent, true),
    };
    if (picks.length === 1 && !query.required_only) Object.assign(answer, walls(index, gradeData, picks[0], loads, Boolean(query.named_only)));
    else if (picks.length === 2) answer.between = [sizes[picks[0]].nps, sizes[picks[1]].nps];
    return answer;
  }

  return { lookup, interpolateLoad, formatG: g, UNSUPPORTED, FAILED };
}));
