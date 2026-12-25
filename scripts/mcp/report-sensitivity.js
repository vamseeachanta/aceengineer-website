'use strict';

const { entryFor, escape, rerun } = require('./report-figures');
const labels = require('./report-labels');
const { number } = require('./report-answer');
const api = require('../../mcp-server/tools/pipe-burst');

const steps = [-10, -4, -3, -2, -1, 0, 1, 2, 3, 4, 10];
const unknown = 'not established';
const isoRevision = 'd28bf0239fae441a7765cf08872ff8d55380aed7';
const label = key => ({ smys_mpa: 'SMYS', smts_mpa: 'SMTS', maop_mpa: 'MAOP' })[key] || labels[key]?.[0] || key;
function percent(value) {
  if (value == null) return unknown;
  if (Math.abs(value) < .005) return '0.00';
  return (value > 0 ? '+' : '') + value.toFixed(2);
}

// Signed change from a finite nonzero base, as a percentage of |base|, so a fall
// stays negative when the saved result is negative. Domain: base is a finite
// nonzero number (responses() refuses others); value is any rerun result, and a
// non-finite or non-number value (null, NaN, boolean, text) gives null.
function change(value, base) {
  if (typeof value !== 'number') return null;
  const delta = (value - base) / Math.abs(base) * 100;
  return Number.isFinite(delta) ? delta : null;
}

// Scale one independent input at a time. A long sampled series is one input,
// so its shape and length stay fixed. Each supplied code factor gets its own row.
function variations(inputs) {
  const rows = [];
  const fixed = [];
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
          if (item.field) visit(item.value, label(item.field), x => update({ ...item, value: x }));
          else visit(item, name + ' ' + (index + 1), update);
        });
      }
    } else if (value && typeof value === 'object') {
      for (const [key, child] of Object.entries(value)) {
        if (key === 'code_values') {
          visit(child.values, '', x => replace({ ...value, code_values: { ...child, values: x } }));
        } else {
          visit(child, [name, label(key)].filter(Boolean).join(' · '), x => replace({ ...value, [key]: x }));
        }
      }
    } else fixed.push(name + ' (' + value + ')');
  }
  visit(inputs, '', x => x);
  return { rows, fixed };
}

function responses(e, tool) {
  const spec = entryFor(e.tool).sweep;
  if (spec.none) return { none: spec.none };
  const key = typeof spec.y === 'function' ? spec.y(e.inputs) : spec.y;
  const base = e.result[key];
  if (!Number.isFinite(base) || base === 0) return { none: 'A percentage needs a nonzero result.' };
  const { rows, fixed } = variations(e.inputs);
  for (const row of rows) {
    // The saved result is the common base case for every row.
    row.values = steps.map(step => (step === 0 ? 0 : change(rerun(tool, row.vary(1 + step / 100))?.[key], base)));
  }
  return { rows, fixed, key, negative: base < 0 };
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

function pipeHeading({ inputs: i, result }, yieldGrade) {
  const grade = yieldGrade ? `API 5L ${yieldGrade} by SMYS` : 'grade unconfirmed';
  const pipe = `${number(i.outside_diameter_m * 1000)} mm OD × ${number(i.wall_thickness_m * 1000)} mm wall, ${grade}`;
  const design = i.design_pressure_mpa == null ? '' : `, design pressure ${number(i.design_pressure_mpa)} MPa`;
  // Supplied code values replace the class factors, so the class no longer sets the MAOP.
  const factors = i.code_values ? 'supplied factors' : `${i.safety_class} safety class`;
  const base = `Base case MAOP ${number(result.maop_mpa)} MPa${design}, ${factors}`;
  return `<h3 id="maop-title">Change in MAOP (%) for ${escape(pipe)}<br> ${escape(base)}</h3>
<p>These curves are specific to this pipe. The base case uses the supplied strengths of ${number(i.smys_mpa)} MPa (SMYS) and ${number(i.smts_mpa)} MPa (SMTS). Each run changes one input at a time.</p>`;
}

function sensitivity(e, tool, problem, yieldGrade) {
  if (problem) return `<p>Input sensitivity ${unknown}. ${escape(problem)}</p>`;
  const { none, rows, fixed, key, negative } = responses(e, tool);
  if (none) return `<p>Input sensitivity ${unknown}. ${escape(none)}</p>`;
  const range = Math.ceil(Math.max(1, ...rows.flatMap(row => row.values.map(Math.abs))));
  const headings = steps.map(step => `<th scope="col">${step > 0 ? '+' : ''}${step}%</th>`).join('');
  const body = rows.map(({ name, values }) => `<tr><th scope="row">${escape(name)}</th>`
    + values.map(v => `<td>${percent(v)}</td>`).join('') + '</tr>').join('\n');
  const notes = [];
  if (negative) notes.push('The saved result is negative, so each change is a percentage of its size: a rise is positive.');
  if (fixed.length) notes.push('The percentage runs hold ' + fixed.join(', ') + ' fixed.');
  if (rows.some(row => row.values.includes(null))) notes.push('“Not established” marks a refused case or an unavailable result.');
  if (e.tool === 'pipe_pressure_containment_dnv') {
    if (!e.inputs.code_values) {
      const alternatives = tool.inputSchema.properties.safety_class.enum.filter(sc => sc !== e.inputs.safety_class);
      const cases = alternatives.map(sc => {
        const m = rerun(tool, { ...e.inputs, safety_class: sc })?.maop_mpa;
        return m ? `${sc} ${number(m, true)} MPa (${percent(change(m, e.result.maop_mpa))}%)` : sc + ' ' + unknown;
      });
      notes.push('Separate safety class runs give ' + cases.join(' and ') + '.');
    }
    if (e.inputs.temperature_derating_mpa == null) notes.push('The default temperature reduction is zero.');
    if (e.inputs.design_pressure_mpa != null) notes.push('Design pressure changes the pressure ratio but leaves MAOP unchanged.');
  }
  const heading = e.tool === 'pipe_pressure_containment_dnv' ? pipeHeading(e, yieldGrade) : '';
  return `<p>Change in <b>${escape(label(key))} (%)</b> from the saved result. Each run changes one input by the percentage at the top of its column.</p>
<div class="response-table"><table><thead><tr><th scope="col">Input</th>${headings}</tr></thead><tbody>${body}</tbody></table></div>
<p class="source-note">${escape(notes.join(' '))}</p>
${heading}<div class="responses"${heading ? ' role="group" aria-labelledby="maop-title"' : ''}>${rows.map(row => panel(row, range)).join('\n')}</div>`;
}

// Port of digitalmodel.structural.analysis.wall_thickness_codes.iso_13623
// Iso13623Strategy._check_pressure_containment at isoRevision.
// Its seamless, normal-class case uses PipeGeometry.t2, not the DNV minimum wall.
function isoPressure(i) {
  if (i.safety_class !== 'normal' || i.temperature_derating_mpa) return null;
  const t2 = i.wall_thickness_m - (i.corrosion_allowance_m || 0);
  return 2 * t2 * i.smys_mpa / (i.outside_diameter_m * 1.39);
}

function codeSensitivity(e, problem) {
  if (e.tool !== 'pipe_pressure_containment_dnv') return '';
  const { inputs: i, result: r } = e;
  const { outside_diameter_m, smys_mpa, smts_mpa } = i;
  const burst = problem || i.temperature_derating_mpa ? null : rerun(api, {
    outside_diameter_m, wall_thickness_m: r.t1_m, smys_mpa, smts_mpa,
  })?.burst_pressure_mpa;
  const iso = problem ? null : isoPressure(i);
  const pressure = v => Number.isFinite(v) ? number(v, true) + ' MPa' : unknown;
  const versus = (v, base) => Number.isFinite(v) ? percent(change(v, base)) + '%' : unknown;
  return `<h3>Code sensitivity</h3>
<table class="codes"><thead><tr><th>Method</th><th>Burst</th><th>Design limit</th><th>Change from saved case</th></tr></thead>
<tbody><tr><th>${i.code_values ? 'Supplied factors' : 'DNV-OS-F101 (2013)'}</th><td>${pressure(r.burst_resistance_mpa)}</td><td>${pressure(r.maop_mpa)} MAOP</td><td>Saved case</td></tr>
<tr><th>API RP 1111 (2009)</th><td>${pressure(burst)}</td><td>${unknown}</td><td>Burst ${versus(burst, r.burst_resistance_mpa)}</td></tr>
<tr><th>ISO 13623 (assumed)</th><td>${unknown}</td><td>${pressure(iso)}</td><td>Design limit ${versus(iso, r.maop_mpa)}</td></tr></tbody></table>
<p class="source-note">The API burst tool uses the same minimum wall and strengths. No burst design factor was supplied.
The ISO 13623 comparison assumes seamless pipe in normal safety class and uses the corroded wall without a tolerance deduction. ISO edition not established.
The ISO formula p = 2·t·SMYS / (1.39·D) and the factor 1.39 are taken from the digitalmodel port and are not checked against ISO 13623 (assumed).
Neither comparison covers temperature derating. These scenarios do not set the governing limit.</p>
<h3>Regulatory setting</h3><p>Regulatory pressure limit for this case</p><ul><li>US: not established</li><li>Canada: not established</li></ul>`;
}

module.exports = { sensitivity, codeSensitivity, isoRevision };
