'use strict';

// The executive summary and the two plots of a report, built from the table in
// report-plots.js. The limit plot uses the saved result only. The sensitivity
// plot reruns the tool's own calculation locally around the checked case. It is
// drawn only when report-code.js finds the local code the same as the code that
// produced the saved result; otherwise the report says why it is left out.
const { atMost } = require('../../mcp-server/limits');
const { validate } = require('../../mcp-server/validate');
const { RefusedInput } = require('../../mcp-server/tools/common');
const { codeValuesProblem } = require('../../mcp-server/code-values');
const { number } = require('./report-answer');
const labels = require('./report-labels');
const plots = require('./report-plots');

const POINTS = 41;

function escape(value) {
  return String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;').replaceAll("'", '&#39;');
}

const blank = unit => !unit || unit === '—';
const withUnit = (text, unit) => {
  if (blank(unit) || unit === '1') return text;
  return unit === '°' ? text + unit : `${text} ${unit}`;
};
const lower = text => text[0].toLowerCase() + text.slice(1);

function entryFor(tool) {
  if (!Object.hasOwn(plots, tool)) throw new Error(`Missing report plot entry for ${tool}.`);
  return plots[tool];
}

// ---------------------------------------------------------------- limit rows

// A registered plot specification and a verified report view. Plot only
// finite value/limit pairs with a nonzero limit.
function limitRows(entry, e) {
  if (entry.limit.none) return { none: entry.limit.none };
  const spec = Array.isArray(entry.limit) ? { rows: entry.limit } : entry.limit;
  const rows = spec.rows.map(row => ({ ...row, value: row.value(e.inputs, e.result), limit: row.limit(e.inputs, e.result) }))
    .filter(row => Number.isFinite(row.value) && Number.isFinite(row.limit) && row.limit !== 0);
  if (!rows.length) return { none: spec.absent || 'The result holds no limit to compare.' };
  for (const row of rows) {
    row.ratio = row.value / row.limit;
    row.use = row.minimum ? row.limit / row.value : row.ratio; // above 1 means the limit is not met
    if (row.verdict) {
      // A withheld or unknown row cannot inherit another check's verdict.
      const saved = row.verdict(e.inputs, e.result);
      if (saved === 'FAIL' || saved === 'fail') row.status = 'fail';
      else if (saved === 'PASS' || saved === 'pass') row.status = 'ok';
      else row.status = 'warn';
      // The tool states the numbers but no verdict: the report gives no margin for this row.
      if (saved === 'not established') {
        row.unsettled = true;
        row.reason = row.reason?.(e.inputs, e.result) || 'the tool gives no verdict on it';
      }
    } else if (e.pass === null) row.status = 'warn';
    else if (e.pass === undefined) row.status = 'info'; // the tool gives no verdict on these numbers
    else if (e.pass === true) row.status = 'ok';
    else row.status = row.use > 1 ? 'fail' : 'ok';
  }
  // Sizing can be governed by a different check than the largest current ratio.
  const governing = rows.find(row => row.governs?.(e.result)) || rows.reduce((a, b) => (b.use > a.use ? b : a));
  return { rows, governing };
}

// ---------------------------------------------------------------- sensitivity

function axisOf(entry) {
  const [name, , unit] = labels[entry.input] || [];
  return { name: entry.xName || name, unit: entry.unit ?? unit, scale: entry.scale || 1 };
}

function sweepData(entry, toolDef, e) {
  if (entry.sweep.none) return { none: entry.sweep.none };
  const spec = entry.sweep;
  const i = e.inputs;
  const base = spec.base ? spec.base(i) : i[spec.input];
  const axis = axisOf(spec);
  if (!Number.isFinite(base)) return { none: spec.absent || `The checked case has no ${lower(axis.name)}, so no curve is drawn.` };
  const prop = toolDef.inputSchema.properties[spec.input] || {};
  let [lo, hi] = spec.range || spec.span.map(f => f * base);
  if (lo > hi) [lo, hi] = [hi, lo];
  if (lo === hi) return { none: `The checked ${lower(axis.name)} is zero, so no range around it is defined.` };
  lo = Math.max(lo, prop.minimum ?? prop.exclusiveMinimum ?? -Infinity);
  hi = Math.min(hi, prop.maximum ?? prop.exclusiveMaximum ?? Infinity);
  lo = Math.min(lo, base);
  hi = Math.max(hi, base);
  let xs = Array.from({ length: POINTS }, (_, k) => lo + (hi - lo) * k / (POINTS - 1));
  if (prop.type === 'integer') xs = xs.map(Math.round);
  xs = [...new Set([...xs, base])].sort((a, b) => a - b);
  const yKey = typeof spec.y === 'function' ? spec.y(i) : spec.y;
  const lineKey = spec.line && (typeof spec.line.key === 'function' ? spec.line.key(i) : spec.line.key);
  const lineValue = spec.line && (spec.line.value || ((args, r) => r[lineKey] ?? args[lineKey]));
  const points = xs.map(x => {
    const args = spec.vary ? spec.vary(i, x, base) : { ...i, [spec.input]: x };
    if (validate(toolDef.inputSchema, args) || toolDef.crossCheck(args) || codeValuesProblem(toolDef, args)) return { x };
    let r;
    try {
      r = toolDef.compute(args).result;
    } catch (error) {
      if (error instanceof RefusedInput) return { x };
      throw error;
    }
    const y = r[yKey];
    const line = lineValue ? lineValue(args, r) : undefined;
    return { x, y: Number.isFinite(y) ? y : undefined, line: Number.isFinite(line) ? line : undefined };
  });
  if (points.filter(p => p.y !== undefined).length < 2) {
    return { none: `The tool refuses the inputs around the checked ${lower(axis.name)}, so no curve is drawn.` };
  }
  if (!Number.isFinite(e.result[yKey])) return { none: 'The saved result has no value to mark on a curve.' };
  const [yName, , yUnit] = labels[yKey];
  const line = spec.line && points.some(p => p.line !== undefined) && {
    name: spec.line.name || labels[lineKey][0], unit: spec.line.unit || labels[lineKey][2],
  };
  return {
    points, base, yKey, checked: e.result[yKey], line,
    x: axis, y: { name: yName, unit: yUnit },
    excluded: points.filter(p => p.y === undefined).length,
  };
}

// ---------------------------------------------------------------- SVG helpers

function niceStep(span, count) {
  const raw = span / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const f = raw / mag;
  return (f >= 7.5 ? 10 : f >= 3.5 ? 5 : f >= 1.5 ? 2 : 1) * mag;
}

function nextStep(step) {
  const mag = 10 ** Math.floor(Math.log10(step) + 1e-9);
  const f = step / mag;
  return (f < 1.5 ? 2 : f < 3.5 ? 5 : 10) * mag;
}

function scaleFor(lo, hi, count = 5) {
  if (lo === hi) {
    const pad = Math.abs(lo) * 0.1 || 1;
    [lo, hi] = [lo - pad, hi + pad];
  }
  let step = niceStep(hi - lo, count);
  while ((hi - lo) / step > count + 1) step = nextStep(step);
  const start = Math.floor(lo / step + 1e-9) * step;
  const end = Math.ceil(hi / step - 1e-9) * step;
  const ticks = [];
  for (let k = 0; start + k * step <= end + step * 1e-9; k++) ticks.push(Number((start + k * step).toPrecision(12)));
  const largest = Math.max(...ticks.map(Math.abs));
  // Show a power of ten in the axis title rather than long tick labels.
  const power = largest >= 1e4 || (largest > 0 && largest < 1e-2) ? Math.floor(Math.log10(largest) / 3) * 3 : 0;
  return { lo: start, hi: end, ticks, power };
}

const SUPERSCRIPT = c => (c === '-' ? '⁻' : '⁰¹²³⁴⁵⁶⁷⁸⁹'[c]);
function axisTitle({ name, unit }, power) {
  const factor = power ? '10' + String(power).replace(/[-0-9]/g, SUPERSCRIPT) : '';
  const shown = [factor, blank(unit) || unit === '1' ? '' : unit].filter(Boolean).join(' ');
  if (shown) return `${name} (${shown})`;
  return unit === '1' ? `${name} (dimensionless)` : name;
}

function tickText(value, power) {
  const v = value / 10 ** power;
  return String(Number(v.toPrecision(6))).replace('-', '−');
}

const f1 = v => Number(v.toFixed(1));

function figure(id, title, body, height, caption) {
  return `<figure><svg viewBox="0 0 360 ${height}" role="img" aria-labelledby="${id}"><title id="${id}">${escape(title)}</title>
${body}</svg><figcaption>${caption}</figcaption></figure>`;
}

function shape(status, x, y, size = 5) {
  if (status === 'fail') return `<path class="fail" d="M${f1(x)} ${f1(y - size)}L${f1(x + size)} ${f1(y + size * 0.8)}H${f1(x - size)}Z"/>`;
  if (status === 'warn') return `<path class="warn" d="M${f1(x)} ${f1(y - size)}L${f1(x + size)} ${f1(y)}L${f1(x)} ${f1(y + size)}L${f1(x - size)} ${f1(y)}Z"/>`;
  if (status === 'ok') return `<circle class="ok" cx="${f1(x)}" cy="${f1(y)}" r="${size * 0.85}"/>`;
  return `<rect class="info" x="${f1(x - size * 0.75)}" y="${f1(y - size * 0.75)}" width="${size * 1.5}" height="${size * 1.5}"/>`;
}

const STATUS_WORDS = {
  ok: [' within limit', ' meets minimum'], fail: [' exceeds limit', ' below minimum'],
  warn: [' verdict withheld', ' verdict withheld'], info: ['', ''],
};
const UNSETTLED = ' not established';

// ---------------------------------------------------------------- limit plot

// Diagonal white lines across a failed bar, so it differs from a passing bar in black and white.
function hatch(x0, x1, y, h) {
  let d = '';
  for (let x = x0 - h; x < x1; x += 5) {
    const a = Math.max(x, x0);
    const b = Math.min(x + h, x1);
    if (b > a) d += `M${f1(a)} ${f1(y + h - (a - x))}L${f1(b)} ${f1(y + h - (b - x))}`;
  }
  return `<path class="hatch" d="${d}"/>`;
}

const ROW = 48;
const LINE = 12;
const CHARS = 60; // characters of 10-unit text across the plot width

// Each row: name, bar, and the value against its limit with the ratio, on two lines when one is too long.
function rowText(row) {
  // Extra digits should distinguish an exceedance, not turn strict equality into an apparent pass.
  const failed = row.status === 'fail' && !(row.strict && atMost(row.value, row.limit));
  const words = row.unsettled ? UNSETTLED
    : row.status === 'fail' && row.strict ? ` must be below ${row.limit}` : STATUS_WORDS[row.status][row.minimum ? 1 : 0];
  const value = withUnit(number(row.value, false, failed, row.limit), row.unit);
  const limit = withUnit(number(row.limit, false, failed, row.value), row.unit);
  const against = `${value} against ${row.limitName} ${limit}`;
  const ratio = `ratio ${number(row.ratio, false, failed)}${words ? ',' + words : ''}`;
  const one = `${against}; ${ratio}`;
  return one.length <= CHARS ? [one] : [against, ratio[0].toUpperCase() + ratio.slice(1)];
}

/** Height of the limit plot in SVG units (360 wide) for the rows shown. */
function limitPlotHeight(rows) {
  const content = rows.reduce((sum, row) => sum + ROW + (rowText(row).length - 1) * LINE, 0);
  return 24 + content + 30;
}

function limitPlot(limits, rows = limits.rows) {
  const left = 14;
  const right = 346;
  const top = 24;
  const height = limitPlotHeight(rows);
  const plotBottom = height - 30;
  const content = rows.reduce((sum, row) => sum + ROW + (rowText(row).length - 1) * LINE, 0);
  const axis = scaleFor(0, Math.max(1.25, ...rows.map(r => r.ratio * 1.08)), 5);
  const x = v => left + (right - left) * v / axis.hi;
  const parts = [];
  for (const t of axis.ticks) {
    parts.push(`<line class="grid" x1="${f1(x(t))}" y1="${top - 4}" x2="${f1(x(t))}" y2="${plotBottom}"/>`
      + `<line class="tickmark" x1="${f1(x(t))}" y1="${plotBottom}" x2="${f1(x(t))}" y2="${plotBottom + 4}"/>`
      + `<text class="tick" x="${f1(x(t))}" y="${plotBottom + 14}" text-anchor="middle">${tickText(t, 0)}</text>`);
  }
  parts.push(`<line class="axis" x1="${left}" y1="${plotBottom}" x2="${right}" y2="${plotBottom}"/>`);
  parts.push(`<line class="limit-line" x1="${f1(x(1))}" y1="${top - 10}" x2="${f1(x(1))}" y2="${plotBottom}"/>`
    + `<text class="label strong" x="${f1(x(1))}" y="${top - 13}" text-anchor="middle">Limit</text>`);
  let y0 = top + (plotBottom - top - content) / 2;
  for (const row of rows) {
    const failed = row.status === 'fail';
    const barEnd = x(Math.min(row.ratio, axis.hi));
    const lines = rowText(row);
    parts.push(`<text class="label strong halo" x="${left}" y="${f1(y0 + 10)}">${escape(row.name)}</text>`);
    parts.push(`<rect class="bar ${row.status}-fill" x="${left}" y="${f1(y0 + 15)}" width="${f1(Math.max(barEnd - left, 0.5))}" height="12"/>`);
    if (failed) parts.push(hatch(left, barEnd, y0 + 15, 12));
    parts.push(shape(row.status, barEnd, y0 + 21));
    lines.forEach((line, k) => parts.push(`<text class="label halo" x="${left}" y="${f1(y0 + 40 + k * LINE)}">${escape(line)}</text>`));
    y0 += ROW + (lines.length - 1) * LINE;
  }
  parts.push(`<text class="axis-title" x="${(left + right) / 2}" y="${height - 4}" text-anchor="middle">Result divided by its limit (dimensionless)</text>`);
  return { body: parts.join('\n'), height };
}

// ---------------------------------------------------------------- sensitivity plot

function sweepPlot(data) {
  const left = 50;
  const right = 346;
  const top = 26;
  const bottom = 138;
  const height = 170;
  const xs = data.points.map(p => p.x * data.x.scale);
  const values = data.points.flatMap(p => [p.y, p.line]).filter(v => v !== undefined).concat(data.checked ?? []);
  let lo = Math.min(...values);
  const hi = Math.max(...values);
  if (lo > 0 && lo < 0.6 * hi) lo = 0;
  const ya = scaleFor(lo, hi, 5);
  const xa = scaleFor(Math.min(...xs), Math.max(...xs), 6);
  const xmin = Math.min(...xs);
  const xmax = Math.max(...xs);
  const X = v => left + (right - left) * (v - xmin) / (xmax - xmin);
  const Y = v => bottom - (bottom - top) * (v - ya.lo) / (ya.hi - ya.lo);
  const parts = [];
  for (const t of ya.ticks) {
    parts.push(`<line class="grid" x1="${left}" y1="${f1(Y(t))}" x2="${right}" y2="${f1(Y(t))}"/>`
      + `<text class="tick" x="${left - 4}" y="${f1(Y(t) + 3.5)}" text-anchor="end">${tickText(t, ya.power)}</text>`);
  }
  for (const t of xa.ticks.filter(t => t >= xmin - 1e-9 && t <= xmax + 1e-9)) {
    parts.push(`<line class="tickmark" x1="${f1(X(t))}" y1="${bottom}" x2="${f1(X(t))}" y2="${bottom + 4}"/>`
      + `<text class="tick" x="${f1(X(t))}" y="${bottom + 14}" text-anchor="middle">${tickText(t, xa.power)}</text>`);
  }
  parts.push(`<path class="axis" d="M${left} ${top - 4}V${bottom}H${right}"/>`);
  const path = series => {
    let d = '';
    let pen = false;
    for (const p of data.points) {
      const v = p[series];
      if (v === undefined) { pen = false; continue; }
      d += `${pen ? 'L' : 'M'}${f1(X(p.x * data.x.scale))} ${f1(Y(v))}`;
      pen = true;
    }
    return d;
  };
  // Labels go where they cover neither the curve end nor each other.
  const width = text => text.length * 5.4;
  const boxes = [];
  const overlaps = box => boxes.some(o => box.x0 < o.x1 && box.x1 > o.x0 && box.y0 < o.y1 && box.y1 > o.y0);
  const curve = data.points.filter(p => p.y !== undefined).map(p => [X(p.x * data.x.scale), Y(p.y)]);
  const curveAt = px => curve.reduce((a, b) => (Math.abs(b[0] - px) < Math.abs(a[0] - px) ? b : a))[1];
  const crosses = box => curve.some(([px, py]) => px >= box.x0 - 3 && px <= box.x1 + 3 && py >= box.y0 - 3 && py <= box.y1 + 3);
  const inside = box => box.y0 >= top - 8 && box.y1 <= bottom - 2;
  if (data.line) {
    parts.push(`<path class="limit-line" d="${path('line')}"/>`);
    const shown = data.points.filter(p => p.line !== undefined);
    const text = withUnit(`${data.line.name} ${number(shown.at(-1).line)}`, data.line.unit);
    const w = width(text);
    const ends = [[shown.at(-1), 'end'], [shown[0], 'start']];
    const options = ends.flatMap(([p, anchor]) => [-5, 12].map(dy => {
      const tx = anchor === 'end' ? right : left + 4;
      const x0 = anchor === 'end' ? right - w : tx;
      const ty = Y(p.line) + dy;
      return { tx, ty, anchor, x0, x1: x0 + w, y0: ty - 10, y1: ty + 2 };
    })).filter(inside);
    const spot = options.find(o => !crosses(o)) || options[0] || { tx: right, ty: Y(shown.at(-1).line) - 5, anchor: 'end', x0: right - w, x1: right, y0: 0, y1: 0 };
    boxes.push(spot);
    parts.push(`<text class="label halo" x="${f1(spot.tx)}" y="${f1(spot.ty)}"${spot.anchor === 'end' ? ' text-anchor="end"' : ''}>${escape(text)}</text>`);
  }
  parts.push(`<path class="curve" d="${path('y')}"/>`);
  const cx = X(data.base * data.x.scale);
  const cy = Y(data.checked);
  const label = `Checked case: ${withUnit(number(data.checked), data.y.unit)}`;
  const w = width(label);
  const candidates = [[7, -9], [-7, -9], [7, 17], [-7, 17], [7, -22], [-7, -22], [7, 30], [-7, 30]].map(([dx, dy]) => {
    const x0 = dx > 0 ? cx + dx : cx + dx - w;
    return { x0, x1: x0 + w, y0: cy + dy - 10, y1: cy + dy + 2, anchor: dx > 0 ? 'start' : 'end', tx: cx + dx, ty: cy + dy };
  }).filter(c => c.x0 >= left - 40 && c.x1 <= right + 10 && c.y0 >= top - 8 && c.y1 <= bottom - 2);
  const spot = candidates.find(c => !overlaps(c) && !crosses(c))
    || candidates.find(c => !overlaps(c) && Math.abs(curveAt(c.x0 + w / 2) - (c.y0 + c.y1) / 2) > 9)
    || candidates.find(c => !overlaps(c)) || candidates[0] || { tx: cx + 7, ty: cy - 9, anchor: 'start' };
  parts.push(`<circle class="marker" cx="${f1(cx)}" cy="${f1(cy)}" r="4.5"/>`);
  parts.push(`<text class="label strong halo" x="${f1(spot.tx)}" y="${f1(spot.ty)}"${spot.anchor === 'end' ? ' text-anchor="end"' : ''}>${escape(label)}</text>`);
  parts.push(`<text class="axis-title" x="${left - 44}" y="${top - 12}">${escape(axisTitle(data.y, ya.power))}</text>`);
  parts.push(`<text class="axis-title" x="${(left + right) / 2}" y="${height - 4}" text-anchor="middle">${escape(axisTitle(data.x, xa.power))}</text>`);
  return { body: parts.join('\n'), height };
}

// ---------------------------------------------------------------- page parts

/**
 * The plots of page 1, and the full limit plot for the appendix when page 1 shows only
 * the `maxRows` rows closest to their limits. `layout` lists each page-1 figure's SVG
 * height and caption, and the note, for the page budget.
 */
function figures(e, toolDef, codeProblem = null, { maxRows = 3 } = {}) {
  const entry = entryFor(e.tool);
  const limits = limitRows(entry, e);
  // Only a curve drawn by the same code passes through the saved result it marks.
  const sweep = codeProblem && !entry.sweep.none ? { none: codeProblem } : sweepData(entry, toolDef, e);
  const out = [];
  const notes = [];
  const layout = { figures: [], note: '' };
  let appendix = '';
  let count = 0;
  if (limits.rows) {
    count++;
    let shown = limits.rows;
    let caption = 'Saved result against its limit. A hatched bar does not meet its limit.';
    if (shown.length > maxRows) {
      const keep = new Set(shown.slice().sort((a, b) => b.use - a.use).slice(0, maxRows));
      shown = shown.filter(row => keep.has(row));
      caption = `The ${maxRows} of ${limits.rows.length} results closest to their limits. A hatched bar does not meet its limit. The appendix shows all ${limits.rows.length}.`;
      const full = limitPlot(limits);
      appendix = figure('figure-a1', 'All results against their limits', full.body, full.height,
        `<b>Figure A1.</b> All ${limits.rows.length} saved results against their limits. A hatched bar does not meet its limit.`);
    }
    const { body, height } = limitPlot(limits, shown);
    const text = `<b>Figure ${count}.</b> ${caption}`;
    out.push(figure(`figure-${count}`, 'Result against limit', body, height, text));
    layout.figures.push({ height, caption: `Figure ${count}. ${caption}` });
  } else notes.push(`No limit plot. ${limits.none}`);
  if (sweep.points) {
    count++;
    const { body, height } = sweepPlot(sweep);
    const refused = sweep.excluded ? ` The tool refuses ${sweep.excluded} of ${sweep.points.length} points in the range; the curve has gaps there.` : '';
    const caption = `Recalculated on this computer with tool version ${e.review.tool_version}, the version of the saved result; other inputs as checked. The dot marks the checked case.${refused}`;
    out.push(figure(`figure-${count}`, `${sweep.y.name} against ${lower(sweep.x.name)}`, body, height,
      `<b>Figure ${count}.</b> ${escape(caption)}`));
    layout.figures.push({ height, caption: `Figure ${count}. ${caption}` });
  } else notes.push(`No sensitivity plot. ${sweep.none}`);
  layout.note = notes.join(' ');
  const note = notes.length ? `<p class="plot-note">${notes.map(escape).join(' ')}</p>` : '';
  const html = out.length ? `<div class="figures">${out.join('\n')}${note}</div>` : note;
  return { html, appendix, limits, sweep, layout };
}

// Summary lines use the report view and its finite limit rows, never the raw reply.
function margin(limits, e) {
  if (!limits.rows) return `Not applicable. ${limits.none}`;
  if (e.recalculate && e.pass === null) return 'Not stated until recalculation.';
  if (e.pass === null) return 'Not stated while the verdict is withheld; check the input units first.';
  const g = limits.governing;
  const open = limits.rows.filter(row => row.unsettled && row !== g).map(row => ` ${row.name} is not established.`).join('');
  if (g.unsettled) return `Not stated. The ${lower(g.name)} check is not established.${open}`;
  return stated(g) + open;
}

// The margin of a governing row that carries a verdict or none at all.
function stated(g) {
  const diff = g.value - g.limit;
  if (g.strict && g.status === 'fail' && atMost(g.value, g.limit)) {
    return `${g.name} is at the limit and must be below ${g.limit}.`;
  }
  if (diff === 0) return `${g.name} equals the ${g.limitName}; there is no margin.`;
  const amount = withUnit(number(Math.abs(diff), false), g.unit);
  const pct = number(Math.abs(diff / g.limit) * 100, false);
  const side = diff > 0 ? 'above' : 'below';
  const tail = g.status === 'info' ? '; the tool applies no safety factor' : '';
  return `${g.name} is ${amount} (${pct} %) ${side} the ${g.limitName}${tail}.`;
}

function governs(entry, limits, sweep, e) {
  if (e.recalculate && e.pass === null) return 'The governing check depends on recalculation.';
  const own = entry.governs?.(e.inputs, e.result);
  if (own) return own;
  if (limits.governing?.unsettled) return `Not stated while the ${lower(limits.governing.name)} check is not established.`;
  if (limits.rows?.length > 1) {
    const g = limits.governing;
    return `The ${g.limitName} governs (ratio ${number(g.ratio, false, g.status === 'fail')}).`;
  }
  if (limits.rows) return `The ${limits.governing.limitName} is the only limit this tool checks.`;
  if (sweep.points) {
    const ys = sweep.points.filter(p => p.y !== undefined);
    const [a, b] = [ys[0], ys.at(-1)];
    const x = v => withUnit(number(v * sweep.x.scale), sweep.x.unit);
    return `${sweep.x.name} from ${x(a.x)} to ${x(b.x)} moves the result from ${number(a.y)} to ${withUnit(number(b.y), sweep.y.unit)}.`;
  }
  return `Not applicable. ${sweep.none}`;
}

function laterEdition(method) {
  return Boolean(method.edition_basis?.includes(' A later edition '));
}

/** The summary lines as [term, plain text]. */
function summaryItems(e, answerText, parts) {
  const entry = entryFor(e.tool);
  const checks = [];
  if (e.warnings.length) checks.push(e.warnings.length === 1 ? 'the warning' : `the ${e.warnings.length} warnings`);
  if (e.inputs.code_values) checks.push('the supplied code values');
  if (laterEdition(e.method)) checks.push('the later edition');
  checks.push(entry.still);
  const still = checks.length > 1 ? `${checks.slice(0, -1).join(', ')} and ${checks.at(-1)}` : checks[0];
  const items = [
    ['Checked', `${entry.checked(e.inputs)}${e.inputs.code_values ? ', with supplied code values' : ''}.`],
    ['Result', answerText],
  ];
  // A lookup has neither a limit nor a governing input: say so once and leave room for a long result.
  if (parts.limits.none && parts.sweep.none && !entry.governs) {
    items.push(['Margin', `Not applicable. ${parts.limits.none}`]);
  } else {
    items.push(['Margin', margin(parts.limits, e)], ['Governs', governs(entry, parts.limits, parts.sweep, e)]);
  }
  items.push(['Still to check', still[0].toUpperCase() + still.slice(1) + '.']);
  return items;
}

function summary(e, answerText, parts) {
  const items = summaryItems(e, answerText, parts);
  return `<section class="summary" aria-labelledby="summary-title"><h2 id="summary-title">Executive summary</h2><dl>\n`
    + items.map(([term, text]) => `<div><dt>${term}</dt><dd>${term === 'Result' ? `<span class="lead">${escape(text)}</span>` : escape(text)}</dd></div>`).join('\n')
    + '\n</dl></section>';
}

// The verdict in words and shape, so it reads without colour.
function verdict(e, limits) {
  let status;
  let text;
  if (e.pass === null) [status, text] = ['warn', 'Verdict withheld'];
  else if (e.pass === false && limits.governing?.strict && atMost(limits.governing.value, limits.governing.limit)) {
    [status, text] = ['fail', 'Limit not met'];
  } else if (e.pass === false) [status, text] = ['fail', limits.governing?.minimum ? 'Below minimum' : 'Limit exceeded'];
  else if (e.pass === true) [status, text] = ['ok', limits.governing?.minimum ? 'Meets minimum' : 'Within limit'];
  else [status, text] = ['info', limits.rows ? 'No verdict given' : 'No limit checked'];
  return `<p class="verdict ${status}"><svg viewBox="0 0 12 12" aria-hidden="true">${shape(status, 6, 6.4, 5)}</svg>${text}</p>`;
}

module.exports = { figures, summary, summaryItems, verdict, entryFor, sweepData, shape, escape, figure };
