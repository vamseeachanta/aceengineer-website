'use strict';

const { escape } = require('./report-html');
const { rerun, RerunsStopped } = require('./report-code');
const labels = require('./report-labels');
const { number, responseFor } = require('./report-answer');

const steps = [-10, -4, -3, -2, -1, 0, 1, 2, 3, 4, 10];
const unknown = 'not established';
const label = key => ({ smys_mpa: 'SMYS', smts_mpa: 'SMTS' })[key] || labels[key]?.[0] || key;
function percent(value) {
  if (value == null) return unknown;
  if (Math.abs(value) < .005) return '0.00';
  return (value > 0 ? '+' : '') + value.toFixed(2);
}

// Scale one independent input at a time. A long sampled series is one input,
// so its shape and length stay fixed. Each supplied code factor gets its own row.
function variations(inputs) {
  const rows = [];
  const fixed = [];
  // A supplied factor may override an ordinary input. Keep the original
  // arguments for validation, but vary only the factor the calculation used.
  const replaced = new Set(inputs.code_values?.values.map(v => v.field));
  function visit(value, name, replace) {
    if (Number.isFinite(value)) {
      if (value === 0) fixed.push(name + ' (zero)');
      else rows.push({ name, vary: factor => replace(value * factor) });
    } else if (Array.isArray(value)) {
      if (value.every(Number.isFinite)) {
        rows.push({ name: name + ' (whole series)', vary: factor => replace(value.map(x => x * factor)) });
      } else {
        value.forEach((item, index) => {
          const update = x => replace(value.map((v, k) => k === index ? x : v));
          if (item?.field) visit(item.value, label(item.field), x => update({ ...item, value: x }));
          else visit(item, name + ' ' + (index + 1), update);
        });
      }
    } else if (value && typeof value === 'object') {
      for (const [key, child] of Object.entries(value)) {
        if (value === inputs && replaced.has(key)) continue;
        if (key === 'code_values') {
          visit(child.values, '', x => replace({ ...value, code_values: { ...child, values: x } }));
        } else {
          visit(child, [name, label(key)].filter(Boolean).join(' · '), x => replace({ ...value, [key]: x }));
        }
      }
    } else fixed.push(name + ' (' + String(value).replaceAll('_', ' ') + ')');
  }
  visit(inputs, '', x => x);
  return { rows, fixed };
}

function responses(e, tool, entry) {
  const target = responseFor(entry, e.inputs);
  if (!target) return { none: entry.sweep.none };
  const base = target.read(e.result);
  if (!Number.isFinite(base) || base === 0) return { none: 'A percentage needs a nonzero result.' };
  const { rows, fixed } = variations(e.inputs);
  if (!rows.length) return { none: 'There is no nonzero numeric input to vary.' };
  for (const row of rows) {
    row.values = steps.map(step => {
      if (step === 0) return 0; // The saved result is the common base case for every row.
      const result = rerun(tool, row.vary(1 + step / 100));
      const value = target.read(result);
      if (!Number.isFinite(value)) return null;
      const delta = (value / base - 1) * 100;
      return Number.isFinite(delta) ? delta : null;
    });
  }
  return { rows, fixed, target, base };
}

// Separate panels keep coincident and flat lines visible. A refused point
// breaks the line. The horizontal spacing uses the actual percentage steps.
function panel({ name, values }, range) {
  let path = '';
  let markers = '';
  let move = true;
  values.forEach((value, i) => {
    if (value == null) { move = true; return; }
    const x = 119 + steps[i] * 8;
    const y = (55 - value * 34 / range).toFixed(2);
    path += `${move ? 'M' : 'L'}${x} ${y}`;
    markers += `<circle cx="${x}" cy="${y}" r="${steps[i] ? 1.6 : 2.8}" fill="var(--navy)"/>`;
    move = false;
  });
  return `<figure><figcaption><b>${escape(name)}</b></figcaption>
<svg viewBox="0 0 212 119" role="img" aria-label="${escape(name)} sensitivity">
<text class="axis-title" x="3" y="10">Result change (%)</text>
<path class="grid" d="M39 21H199M39 89H199M119 21V89"/><path class="axis" d="M39 21V89M39 55H199"/>
<g class="tick" text-anchor="end"><text x="35" y="24">+${range}</text><text x="35" y="58">0</text><text x="35" y="92">−${range}</text></g>
<g class="tick" text-anchor="middle"><text x="39" y="101">−10</text><text x="119" y="101">0</text><text x="199" y="101">+10</text>
<text class="axis-title" x="119" y="115">Input change (%)</text></g>
<path class="response" d="${path}"/>${markers}</svg></figure>`;
}

function sensitivity(e, tool, entry, problem, yieldGrade) {
  let answer;
  try {
    answer = problem ? { none: problem } : responses(e, tool, entry);
  } catch (error) {
    if (!(error instanceof RerunsStopped)) throw error;
    answer = { none: error.message };
  }
  const { none, rows, fixed, target, base } = answer;
  const comparison = entry.supplement?.codeSensitivity(e, problem) || '';
  if (none) return `<p>Input sensitivity ${unknown}. ${escape(none)}</p>${comparison}`;
  const range = Math.ceil(Math.max(1, ...rows.flatMap(row => row.values.map(Math.abs))));
  const headings = steps.map(step => `<th scope="col">${step > 0 ? '+' : ''}${step}%</th>`).join('');
  const body = rows.map(({ name, values }) => `<tr><th scope="row">${escape(name)}</th>`
    + values.map(v => v == null ? `<td class="unavailable">${unknown}</td>` : `<td>${percent(v)}</td>`).join('') + '</tr>').join('\n');
  const notes = [];
  if (fixed.length) notes.push('The percentage runs hold ' + fixed.join(', ') + ' fixed.');
  if (rows.some(row => row.values.includes(null))) notes.push('“Not established” marks a refused case or an unavailable result.');
  if (entry.supplement) notes.push(...entry.supplement.extraNotes(e, tool));
  const name = entry.sweep.shortName || target.name;
  const unit = ['1', '—'].includes(target.unit) ? '' : ' ' + target.unit;
  const context = entry.supplement?.context(e, yieldGrade) || {
    subject: entry.checked(e.inputs), base: `Base case ${number(base)}${unit}`, id: 'response-title',
  };
  const heading = `<h3 id="${context.id}">Change in ${escape(name)} (%)${entry.supplement ? ' for ' : ' · '}${escape(context.subject)}<br> ${escape(context.base)}</h3>`
    + (context.note ? `<p>${escape(context.note)}</p>` : '');
  return `<p>Change in <b>${escape(name)} (%)</b> from the saved result. Each run changes one input by the percentage at the top of its column.</p>
<div class="response-table"><table><thead><tr><th scope="col">Input</th>${headings}</tr></thead><tbody>${body}</tbody></table></div>
<p class="source-note">${escape(notes.join(' '))}</p>
${heading}<div class="responses" role="group" aria-labelledby="${context.id}">${rows.map(row => panel(row, range)).join('\n')}</div>${comparison}`;
}

module.exports = { sensitivity, percent, unknown };
