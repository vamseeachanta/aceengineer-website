#!/usr/bin/env node
'use strict';

// Build a local, printable report from a saved reply. Never run the calculation here.
const fs = require('node:fs');
const path = require('node:path');
const { readEnvelope, provisionalProblem, verifyRecord } = require('./mcp-review');
const { loadTools } = require('../mcp-server/catalog');
const { declaredUnit } = require('../mcp-server/unit-check');

const catalog = new Map(loadTools().map(tool => [tool.name, tool]));
const theme = fs.readFileSync(path.join(__dirname, '../assets/css/theme.css'), 'utf8');
const palette = theme.match(/:root\s*\{[^}]+\}/)[0].replace(/\s*\/\*.*?\*\//g, '');
const styles = fs.readFileSync(path.join(__dirname, 'mcp/report.css'), 'utf8');

function checkedResult(text) {
  const envelope = readEnvelope(text);
  const { review, inputs, method } = envelope;
  if (review.status === 'provisional') {
    const problem = provisionalProblem(envelope);
    if (problem) throw new Error(problem);
    if (review.reason != null || review.record_digest != null) throw new Error('Unexpected decision on a provisional result.');
  } else {
    const problems = verifyRecord(envelope);
    if (problems.length) throw new Error(problems.join(' '));
  }
  if (!envelope.notice || !envelope.tool || !inputs || !method?.description || !Array.isArray(method.references)
    || ![envelope.assumptions, envelope.warnings, envelope.validity_range].every(Array.isArray)) {
    throw new Error('Save the complete tool reply, including its method, inputs and limits.');
  }
  return envelope;
}

function escape(value) {
  return String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;').replaceAll("'", '&#39;');
}

function label(key) {
  return key.replace(/^pass_fail$/, 'Verdict').replaceAll('_', ' ').replace(/\b(smys|smts|maop|dnv|sn|bsee|utc|mpa|kpa|kn|pct)\b/g,
    word => ({ mpa: 'MPa', kpa: 'kPa', kn: 'kN', pct: '%', sn: 'S-N' })[word] || word.toUpperCase())
    .replace(/^./, letter => letter.toUpperCase());
}

function list(items) {
  return items.length ? '<ul>' + items.map(item => `<li>${escape(item)}</li>`).join('') + '</ul>'
    : '<p>None reported.</p>';
}

function section(title, body) {
  return `<section><h2>${escape(title)}</h2>\n${body}</section>`;
}

function table(rows) {
  return '<table><tbody>\n' + rows.map(([name, value]) =>
    `<tr><th scope="row">${escape(name)}</th><td>${escape(value)}</td></tr>`).join('\n') + '\n</tbody></table>';
}

// Numeric inputs use the same units as the tool's own input check.
function field(key, value, schema) {
  const unit = declaredUnit(schema?.description);
  const name = label(unit ? key.replace(/_(mpa|kpa|mm|m|kn|pct|years|hours|kg|deg|ft|in|psi|bbl)$/, '') : key);
  if (value === null) return [name, 'Not reported'];
  if (Array.isArray(value)) {
    if (value.length > 4 || value.some(item => typeof item === 'object')) {
      return [unit ? `${name} (${unit})` : name, `${value.length} ${value.length === 1 ? 'entry' : 'entries'} in full data`];
    }
    value = value.join(', ');
  }
  if (typeof value === 'object') {
    const parts = Object.entries(value).map(([k, v]) => field(k, v, schema?.properties?.[k]).join(' '));
    const text = parts.join(' · ');
    return [name, text.length <= 150 ? text : `${parts.length} fields in full data`];
  }
  return [name, unit ? `${value} ${value === 1 && unit === 'years' ? 'year' : unit}` : value];
}

function fields(data, schema) {
  return Object.entries(data).map(([key, value]) => field(key, value, schema?.properties?.[key]));
}

// A wide series needs its own table. Keep the first rows on paper and all of them in the HTML.
function series(title, headings, rows) {
  const shown = rows.slice(0, 4);
  const header = headings.map(h => `<th scope="col">${escape(h)}</th>`).join('');
  const body = shown.map(row => '<tr>' + row.map(v => `<td>${escape(v ?? '—')}</td>`).join('') + '</tr>').join('\n');
  const note = rows.length > shown.length ? `<p>First ${shown.length} of ${rows.length} rows. See full data in HTML.</p>` : '';
  return section(title, `<table class="series"><thead><tr>${header}</tr></thead><tbody>${body}</tbody></table>${note}`);
}

function calculation(e, schema) {
  const { result, inputs } = e;
  const inputRows = fields(inputs, schema);
  let resultRows;
  let lead = '';
  let detail = '';
  if (e.tool === 'sn_fatigue_life') {
    const { bins, ...totals } = result;
    resultRows = fields(totals);
    const life = result.fatigue_life_years == null ? 'not reported' : `${result.fatigue_life_years} years`;
    lead = `${result.pass_fail} · Fatigue life ${life} · Design life ${inputs.design_life_years} years`;
    detail = series('Stress histogram and damage', ['Range (MPa)', 'Corrected (MPa)', 'Cycles', 'Allowable cycles', 'Damage per period'],
      bins.map(b => [b.stress_range_mpa, b.thickness_corrected_stress_range_mpa, b.cycles, b.allowable_cycles, b.damage_per_histogram_period]));
  } else if (e.tool === 'bsee_lease_history') {
    const { rows, holder_periods, holders_by_lease, source } = result;
    const periods = holder_periods || holders_by_lease;
    lead = (periods.length === 1 && periods[0].message) || `${result.row_count} lease records · Retrieved ${source.retrieved_utc}`;
    resultRows = fields({ leases: result.leases, row_count: result.row_count, retrieved_utc: source.retrieved_utc.replace('T', ' ') });
    if (result.holding_count != null) resultRows.push(['Holdings', result.holding_count]);
    for (const p of periods.slice(0, 3)) resultRows.push([p.lease_number, p.status]);
    detail = series('Lease records', ['Lease', 'Event', 'Event date', 'Status', 'Source file and record'],
      rows.map(r => [r.lease_number, label(r.event), r.event_date, r.status, `${r.source_file} · ${r.source_record}`]));
  } else {
    resultRows = fields(result);
    if (e.tool === 'pipe_pressure_containment_dnv' && inputs.design_pressure_mpa != null) {
      lead = `Design pressure ${inputs.design_pressure_mpa} MPa · Maximum allowable operating pressure ${result.maop_mpa} MPa`;
    }
  }
  return `${lead ? `<p class="lead">${escape(lead)}</p>` : ''}
<div class="pair">
${section('Inputs supplied by the user', table(inputRows))}
${section('Tool result', table(resultRows))}
</div>
${detail}`;
}

function reviewBlock(review) {
  const lines = [
    `<p><b>Decision</b> ${escape(review.decision ?? 'Pending')} &nbsp; <b>Reviewer</b> ${escape(review.reviewer ?? '—')} &nbsp; <b>Date</b> ${escape(review.date ?? '—')}</p>`,
  ];
  if (review.reason) lines.push(`<p><b>Reason</b> ${escape(review.reason)}</p>`);
  if (review.change) {
    lines.push('<p><b>Changes</b> Original → revised</p>');
    lines.push(table(review.change.map(({ field, from, to }) => [field, `${from} → ${to}`])));
  }
  lines.push(`<p>Result digest <code>${escape(review.digest)}</code></p>`);
  if (review.record_digest) lines.push(`<p>Record digest <code>${escape(review.record_digest)}</code></p>`);
  return section('Review', lines.join('\n'));
}

function suppliedNotice({ inputs, result }) {
  const values = inputs.user_values || inputs.supplied_values || inputs.user_supplied_values
    || result.user_values || result.supplied_values || result.user_supplied_values;
  if (!values) return '';
  const source = [values.standard, values.edition, values.clause && `clause ${values.clause}`].filter(Boolean).join(' ');
  const origin = source ? ` from ${escape(source)}` : '';
  return `<p class="notice">This calculation uses values supplied by the user${origin}. AceEngineer has not checked those values.</p>`;
}

function renderReport(text) {
  const e = checkedResult(text);
  const { tool, review, method } = e;
  const definition = catalog.get(tool);
  const title = definition?.title || label(tool);
  const references = [...method.references];
  for (const cite of method.citations || []) {
    references.push([cite.code_id, cite.revision, cite.section, cite.note].filter(Boolean).join(' · '));
  }
  const stamp = page => `<div class="stamp"><span>AceEngineer &nbsp; / &nbsp; Draft</span>
    <span>${escape(review.digest.slice(7, 19))} &nbsp; / &nbsp; ${page} of 2</span><span>${escape(review.status)}</span></div>`;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex,nofollow">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<title>${escape(title)} · Draft calculation report</title>
<style>
${palette}
${styles}</style>
</head>
<body>
<main>
<article>
${stamp(1)}
<h1>${escape(title)}</h1>
<p class="notice">${escape(e.notice)} AceEngineer does not certify this result.</p>
${suppliedNotice(e)}
${calculation(e, definition?.inputSchema)}
${section('Warnings', list(e.warnings))}
${reviewBlock(review)}
<details><summary>Full data for inputs and results</summary>
<pre>${escape(JSON.stringify({ inputs: e.inputs, result: e.result }, null, 2))}</pre></details>
</article>
<article class="basis">
${stamp(2)}
<p class="id">${escape(tool)} &nbsp; / &nbsp; Version ${escape(review.tool_version)}</p>
${section('Method', `<p>${escape(method.description)}</p>`)}
${section('Standard and edition', `<p>${escape(method.edition_basis || 'The tool does not specify a standard edition.')}</p>`)}
${section('Assumptions', list(e.assumptions))}
${section('Validity range', list(e.validity_range))}
${section('References', list(references))}
<p class="source">Calculation source &nbsp; ${escape(e.code.source)}</p>
</article>
</main>
</body>
</html>
`;
}

module.exports = { renderReport };

if (require.main === module) {
  const args = process.argv.slice(2);
  if (args.length !== 2) {
    console.error('Usage: node scripts/mcp-report.js result.json report.html');
    process.exitCode = 2;
  } else {
    try {
      const html = renderReport(fs.readFileSync(args[0], 'utf8'));
      fs.writeFileSync(args[1], html, { flag: 'wx' });
    } catch (error) {
      console.error(error.code ? `Cannot read or write the file (${error.code}).` : error.message);
      process.exitCode = 1;
    }
  }
}
