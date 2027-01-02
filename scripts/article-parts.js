'use strict';

// Expand at build time so the graphic and its text alternative share one source.
const { range } = require('../assets/js/article-parts');
const { escape } = require('../assets/js/data-chart');

function check(ok, message) {
  if (!ok) throw new Error(`Article part requires ${message}`);
}

function text(value) {
  check(typeof value === 'string' && value.trim(), 'nonempty text');
  return escape(value);
}

const mark = id => `tabindex="0" role="img" aria-labelledby="${id}" data-ap-tip`;
const round = n => Number(n.toFixed(2));
const list = (rows, render) => rows.map(render).join('');

function exactlyOne(rows, flag) {
  return rows.every(r => r[flag] === undefined || typeof r[flag] === 'boolean')
    && rows.filter(r => r[flag]).length === 1;
}

function references(refs = []) {
  check(Array.isArray(refs) && refs.every(n => Number.isSafeInteger(n) && n > 0), 'positive reference numbers');
  return list(refs, n => ` <a href="#ref-${n}">[${n}]</a>`);
}

function timeline({ rows }) {
  return `<ol>${list(rows, r =>
    `<li tabindex="0" data-ap-tip><strong>${text(r.date)}</strong> <span>${text(r.text)}</span></li>`)}</ol>`;
}

function key(rows, id, describe) {
  return `<ol class="ap-key">${list(rows, (r, i) =>
    `<li id="${id}-${i}"><b>${i + 1}</b> ${describe(r)}</li>`)}</ol>`;
}

// Place close years in separate lanes, allowing space for a full bubble at 375 px.
function bubble({ rows, unit }, id) {
  check(rows.every(r => Number.isInteger(r.year) && Number.isFinite(r.size) && r.size > 0)
    && exactlyOne(rows, 'worked'), 'positive sizes, years and one worked case');
  const first = Math.min(...rows.map(r => r.year));
  const last = Math.max(...rows.map(r => r.year));
  const max = Math.max(...rows.map(r => r.size));
  const groups = new Map();
  const categories = [...new Set(rows.map(r => r.category).filter(Boolean))];
  check(categories.length <= 3 && (!categories.length || rows.every(r => r.category)),
    'a category for every bubble when used, with up to three categories');
  const legend = categories.length
    ? `<div class="ap-categories">${list(categories, (name, i) => `<span data-category="${i}">${text(name)}</span>`)}</div>`
    : '';
  rows.forEach((r, i) => {
    const x = last === first ? 50 : round(100 * (r.year - first) / (last - first));
    if (!groups.has(r.group)) groups.set(r.group, []);
    const lanes = groups.get(r.group);
    let lane = lanes.find(l => l.every(p => Math.abs(p.x - x) >= 24));
    if (!lane) {
      lane = [];
      lanes.push(lane);
    }
    lane.push({ x, i, diameter: round(48 * Math.sqrt(r.size / max)), worked: r.worked });
  });
  function circle({ i, x, diameter, worked }) {
    const category = categories.length ? ` data-category="${categories.indexOf(rows[i].category)}"` : '';
    return `<span ${mark(`${id}-${i}`)}${category} class="${worked ? 'ap-worked' : ''}"
      style="left:${x}%;--diameter:${diameter}px">${i + 1}</span>`;
  }
  function group([name, lanes]) {
    return `<strong>${text(name)}</strong>` + list(lanes, lane => `<div class="ap-lane">${list(lane, circle)}</div>`);
  }
  const years = last - first <= 5
    ? Array.from({ length: last - first + 1 }, (_, i) => first + i)
    : [first, last];
  const axis = first === last ? `<span></span>${first}<span></span>` : list(years, y => `<span>${y}</span>`);
  const describe = r => `${text(r.label)}${r.category ? ' · ' + text(r.category) : ''} · ${text(r.group)}, ${r.year} · ${r.size} ${text(unit)}`
    + (r.worked ? ' · <strong>Worked case</strong>' : '') + references(r.refs);
  return `<p>Bubble area shows size in ${text(unit)}. The double ring marks the worked case.</p>${legend}
    <div class="ap-years">${list([...groups], group)}<div class="ap-axis">${axis}</div></div>
    ${key(rows, id, describe)}`;
}

// Round derived labels only. Keep the precision of individual annual readings.
const estimate = v => Math.abs(v) < 1 ? Number(v.toPrecision(3)) : round(v);
const average = values => values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;

function history({ values, unit }, id) {
  const years = Object.keys(values);
  check(years.length && years.every(y => /^\d{4}$/.test(y) &&
    (values[y] === null || Number.isFinite(values[y]))), 'years with numeric or null values');
  const end = Math.max(...years);
  const format = v => v === null ? 'No data' : `${v} ${text(unit)}`;
  const meanLabel = v => v === null ? 'No data' : format(estimate(v));
  const annual = Array.from({ length: 20 }, (_, i) => {
    const year = end - 19 + i;
    const triple = [values[year - 2], values[year - 1], values[year]];
    return { year, value: values[year] ?? null, moving: triple.every(Number.isFinite) ? average(triple) : null };
  });
  const windows = [20, 10, 5].map(n => {
    const rows = annual.slice(-n);
    const present = rows.map(r => r.value).filter(Number.isFinite);
    return { n, rows, count: present.length, mean: average(present) };
  });
  return `<fieldset><legend>Average by window</legend>${list(windows, ({ n, mean }) =>
    `<input type="radio" name="${id}" id="${id}-${n}" value="${n}"${n === 20 ? ' checked' : ''}><label for="${id}-${n}">${n} years <strong>${meanLabel(mean)}</strong></label>`)}
    ${list(windows, ({ n, rows, count }) => `<div class="ap-window ap-w${n}">
      <p>${count} of ${n} years reported · ${text(unit)}</p>
      <div class="ap-legend"><span>Annual</span><span>3-year moving average</span></div>
      ${plot(rows, `${id}-${n}`)}
      <details><summary>Annual values</summary><ul>${list(rows, (r, i) =>
        `<li id="${id}-${n}-${i}">${r.year} · ${format(r.value)} · Moving average ${meanLabel(r.moving)}</li>`)}</ul></details>
    </div>`)}</fieldset>`;
}

function plot(rows, id) {
  const values = rows.flatMap(r => [r.value, r.moving]).filter(Number.isFinite);
  if (!values.length) return '';
  const min = Math.min(...values), max = Math.max(...values);
  const pad = max === min ? Math.abs(max * 0.1) || 1 : 0;
  const x = i => round(100 * i / (rows.length - 1));
  const y = v => round(100 * (max + pad - v) / (max - min + 2 * pad));
  function path(field) {
    // A missing calendar year ends the subpath for this series.
    const d = list(rows, (r, i) => r[field] === null ? '' :
      `${i && rows[i - 1][field] !== null ? 'L' : 'M'}${x(i)} ${y(r[field])}`);
    return `<path vector-effect="non-scaling-stroke" class="ap-${field}" d="${d}"/>`;
  }
  function points({ value, moving }, i) {
    if (value === null) return '';
    const point = `<span ${mark(`${id}-${i}`)} style="left:${x(i)}%;top:${y(value)}%"></span>`;
    return point + (moving === null ? '' : `<i style="left:${x(i)}%;top:${y(moving)}%"></i>`);
  }
  const ticks = [0, Math.floor(rows.length / 2), rows.length - 1];
  return `<div class="ap-plot">
    <div class="ap-scale">${list([max + pad, (max + min) / 2, min - pad], v => `<span>${estimate(v)}</span>`)}</div>
    <div class="ap-lines">
      <svg aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none">${path('value')}${path('moving')}</svg>
      ${list(rows, points)}
      <div class="ap-axis">${list(ticks, i => `<span style="left:${x(i)}%">${rows[i].year}</span>`)}</div>
    </div></div>`;
}

function schematic({ rows, path }, id) {
  return `<svg viewBox="0 0 320 144" role="group" aria-label="Numbered parts">
    <path d="${text(path)}"/>
    ${list(rows, (r, i) => {
      check(r.x >= 12 && r.x <= 308 && r.y >= 12 && r.y <= 132 &&
        [r.x, r.y].every(Number.isFinite), 'numbered parts inside the frame');
      return `<g ${mark(`${id}-${i}`)} transform="translate(${r.x} ${r.y})"><circle r="11"/><text y="4" text-anchor="middle">${i + 1}</text></g>`;
    })}
  </svg>${key(rows, id, r => text(r.text))}`;
}

function series({ rows }) {
  check(exactlyOne(rows, 'current'), 'one current part');
  return `<ol>${list(rows, (r, i) => {
    const label = `<b>${i + 1}</b> ${text(r.label)}`;
    if (r.current) return `<li aria-current="page">${label} <strong>This part</strong></li>`;
    check(/^(?:#[\w-]+|\/(?![\/\\])[\w./#-]+)$/.test(r.href), 'a local series link');
    return `<li><a href="${text(r.href)}">${label}</a></li>`;
  })}</ol>`;
}

const renderers = { range: data => range(data, text), timeline, bubble, history, schematic, series };

module.exports = function articleParts(tree) {
  let count = 0;
  const letters = new Set();
  tree.match({ tag: 'script', attrs: { 'data-article-part': /./ } }, node => {
    const kind = node.attrs['data-article-part'];
    check(node.attrs.type === 'application/json', 'a JSON block');
    const data = JSON.parse(node.content.join(''));
    const id = `ap-${++count}`;
    const title = text(data.title);
    if (kind === 'appendix') {
      const letter = data.letter;
      check(typeof letter === 'string' && /^[A-Z]$/.test(letter) && !letters.has(letter), 'a unique appendix letter');
      letters.add(letter);
      // A fragment inside a closed <details> opens it even without scripting.
      return { tag: false, content: [`<summary>Appendix ${letter}. ${title}</summary><span id="appendix-${letter.toLowerCase()}" tabindex="-1"></span>`] };
    }
    check(Object.hasOwn(renderers, kind), 'a known chart type');
    if (kind !== 'history') check(Array.isArray(data.rows) && data.rows.length, 'one or more rows');
    const body = renderers[kind](data, id);
    const html = kind === 'series'
      ? `<nav class="ap ap-series" aria-label="${title}"><h2>${title}</h2>${body}</nav>`
      : `<figure class="ap ap-${kind}"><figcaption>${title}</figcaption>${body}</figure>`;
    return { tag: false, content: [html] };
  });
  if (count) tree.match({ tag: 'head' }, head => {
    (head.content ??= []).push('<link rel="stylesheet" href="/assets/css/article-parts.css"><script defer src="/assets/js/article-parts.js"></script>');
    return head;
  });
  return tree;
};
