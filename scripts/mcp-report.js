#!/usr/bin/env node
'use strict';

// Build a local, printable report from a saved reply. Numbers and verdicts come
// from the verified reply; only the sensitivity plot reruns the tool locally,
// and only when the local code is the code that produced the reply.
const fs = require('node:fs');
const path = require('node:path');
const { readEnvelope, provisionalProblem, verifyRecord } = require('./mcp-review');
const { reportStamp } = require('../mcp-server/digest');
const { loadTools } = require('../mcp-server/catalog');
const { CHECK_UNITS, WITHHELD_WARNING } = require('../mcp-server/unit-check');
const labels = require('./mcp/report-labels');
const { number, answer } = require('./mcp/report-answer');
const steps = require('./mcp/report-steps');
const { figures, summary, verdict } = require('./mcp/report-figures');
const { localCode, savedSourceDigest, codeProblem } = require('./mcp/report-code');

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

// Keep the verified reply intact. Only the user's side of a comparison can
// supply the report's verdict, numbers and worked steps.
function reportView(envelope, tool) {
  let { result, warnings } = envelope;
  if (envelope.inputs.code_values) {
    // The source statement is printed next to the values.
    warnings = warnings.filter(w => w !== result.statement);
    const { code, verdicts = [], ...values } = result.with_supplied_values;
    result = { ...values, ...Object.fromEntries(verdicts.map(v => [v.field, v.value])) };
  }
  const checks = tool.verdicts || [];
  const failed = checks.some(({ field, pass }) =>
    result[field] === (typeof pass === 'boolean' ? !pass : 'FAIL'));
  const withheld = checks.some(({ field }) => result[field] === CHECK_UNITS
    || (result[field] === null && warnings.some(w => w.includes(WITHHELD_WARNING))));
  let pass;
  if (failed) pass = false;
  else if (withheld) pass = null;
  else if (checks.length && checks.every(v => result[v.field] === v.pass)) pass = true;
  return { ...envelope, result, warnings, pass };
}

function escape(value) {
  return String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;').replaceAll("'", '&#39;');
}

function section(title, body) {
  return `<section><h2>${escape(title)}</h2>\n${body}</section>`;
}

function notation(text) {
  return escape(text).replace(/_([a-zA-Z0-9γ]+(?:,allow)?)/g, '<sub>$1</sub>')
    .replace(/\^\(([^()]+)\)|\^([\d.]+)/g, '<sup>$1$2</sup>');
}

// Translate identifiers in the tool's explanatory prose as well as its tables.
const terms = {
  alpha_U: 'material strength factor',
  lease_owners_main: 'the current ownership file', source_sha256: 'the source checksum',
  joined_records: 'the linked records', end_date: 'end date', end_basis: 'the reason for closure',
};
function prose(text) {
  if (text.startsWith('These assumptions, the references and the citations')) {
    return 'The assumptions and references describe the reference calculation. The supplied values replace the corresponding reference values.';
  }
  if (text.startsWith('The passing verdict in with_supplied_values')) {
    return 'The verdict depends on the code values supplied by the user.';
  }
  if (text.startsWith('Compare these values with the source:')) return 'Check the input units against the source. A unit error can still give a plausible value.';
  if (text.startsWith('MAOP credits no external pressure')) return 'The pressure check takes the external pressure as zero.';
  if (text.startsWith('The two slopes are continuous')) return 'Both slopes meet at the knee set by the first segment. The second intercept is a rounded reference value.';
  if (text.startsWith('The 3 % for the system pressure test')) {
    return 'For low safety class the test pressure must exceed incidental pressure by at least 3 %. Check waived or reduced tests separately. The tool takes no credit for a higher material strength factor during the test.';
  }
  return text.replace('pass_fail is PASS only when', 'The section requires that')
    .replace('bending_pass_fail is PASS when', 'The bending check requires that')
    .replace('PASS needs', 'The operation requires')
    .replace('PASS when both', 'The check requires that both')
    .replace('A PASS', 'Meeting this criterion')
    // Alternative unit readings in warnings are hypothetical, even when a verdict is withheld.
    .replace(/ \((?:not )?a pass\)|, (?:PASS|FAIL)(?=,)/g, '')
    .replace('the verdict is then not a pass', 'the verdict then changes')
    .replace(/\b\w+_\w+\b/g, key => terms[key] || labels[key]?.[0].toLowerCase() || key.replaceAll('_', ' '))
    .replace(/(^|\. )([a-z])/g, (_, start, c) => start + c.toUpperCase());
}

function list(items) {
  return '<ul>' + items.map(item => `<li>${escape(prose(item))}</li>`).join('') + '</ul>';
}

function valueText(value, measured = true, failed = false) {
  if (value == null) return '—';
  if (typeof value === 'number') return measured ? number(value, true, failed) : String(value);
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (Array.isArray(value)) {
    if (value.length > 8 || value.some(v => typeof v === 'object')) {
      return value.length + (value.length === 1 ? ' entry' : ' entries');
    }
    return value.map(v => valueText(v, measured, failed)).join(', ') || 'None';
  }
  if (value === 'seawater_cp') return 'Seawater with cathodic protection';
  return String(value).replaceAll('_', ' ');
}

const lengths = new Set(['outside_diameter_m', 'wall_thickness_m', 'corrosion_allowance_m',
  'coating_thickness_m', 'coated_diameter_m', 't1_m', 'outside_diameter_in', 'wall_thickness_in', 'pipe_diameter_in']);
const counts = new Set(['anodes', 'windows', 'records', 'holdings', 'wells', 'trees', 'manifolds', 'risers']);

function fields(data, failed = false, group = '') {
  return Object.entries(data).flatMap(([key, value]) => {
    if (!Object.hasOwn(labels, key)) throw new Error(`Missing report label for ${key}.`);
    const [name, symbol, unit] = labels[key];
    if (key === 'calculation') return [[name, symbol, catalog.get(value).title, unit]];
    if (key === 'quotes' && value) {
      return Object.entries(value).map(([item, quote]) => {
        const unit = item === 'opex_per_boe' ? quote.currency + '/boe' : 'million ' + quote.currency;
        return [`${labels[item][0]} (${quote.money_year})`, 'C', number(quote.value, true), unit];
      });
    }
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      return fields(value, failed, key === 'limits' ? 'Limit curve · ' : '');
    }
    if (Array.isArray(value) && value.length > 8 && value.every(Number.isFinite)) {
      const range = [Math.min(...value), Math.max(...value)].map(v => number(v, true)).join(' to ');
      return [[group + name + ' (' + value.length + ' values)', symbol, range, unit]];
    }
    const mm = lengths.has(key) ? number(value * (unit === 'in' ? 25.4 : 1000), true) : '';
    const measured = symbol !== '—' && !counts.has(unit);
    return [[group + name, symbol, valueText(value, measured, failed), unit, mm]];
  });
}

function table(rows, columns = ['Value']) {
  const showLength = rows.some(row => row[4]);
  const header = ['Quantity', 'Symbol', ...columns, 'Unit'];
  if (showLength) header.push('In mm');
  const style = columns.length > 1 ? 'comparison' : 'quantities';
  return `<table class="${style}"><thead><tr>` + header.map(h => `<th scope="col">${escape(h)}</th>`).join('')
    + '</tr></thead><tbody>\n' + rows.map(([name, symbol, value, unit, mm]) => {
      // A sentence gets the full width beside its name rather than a narrow number column.
      if (typeof value === 'string' && value.length > 40 && /\s/.test(value)) {
        return `<tr class="text"><th scope="row">${escape(name)}</th><td colspan="${header.length - 1}">${escape(value)}</td></tr>`;
      }
      return `<tr><th scope="row">${escape(name)}</th><td>${notation(symbol)}</td>`
        + [value].flat().map(v => `<td>${escape(v)}</td>`).join('') + `<td>${escape(unit)}</td>`
        + (showLength ? `<td>${escape(mm)}</td>` : '') + '</tr>';
    }).join('\n') + '\n</tbody></table>';
}

function series(title, headings, rows, maxRows = 4, introduction = '') {
  const header = headings.map(h => `<th scope="col">${escape(h)}</th>`).join('');
  const body = rows.slice(0, maxRows).map(row => '<tr>' + row.map(v => `<td>${escape(v)}</td>`).join('') + '</tr>').join('\n');
  const note = rows.length > maxRows ? `<p>First ${maxRows} of ${rows.length} rows. The saved result contains the full series.</p>` : '';
  return section(title, `${introduction}<table class="series"><thead><tr>${header}</tr></thead><tbody>${body}</tbody></table>${note}`);
}

function codeValues({ standard, edition, clause, values }) {
  const source = `<p>${escape(standard)}, clause ${escape(clause)}. The user supplied these values. AceEngineer did not check them against the standard.</p>`;
  return series(labels.code_values[0], ['Name', 'Value', 'Unit', 'Stated edition'],
    values.map(v => [labels[v.field][0], v.value, v.unit, edition]), values.length, source);
}

// Compare like quantities down the page, with one column per bin or design code.
function comparison(keys, items, headings) {
  return table(keys.map(key => {
    const [name, symbol, unit] = labels[key];
    return [name, symbol, items.map(item => valueText(item[key])), unit];
  }), headings);
}

// This draft uses the same quantity names in both unit systems. Read units from the saved case.
function pumpTables(inputs, r) {
  const { pump, volume_per_stroke, spm, sections, surface_volume } = inputs.field || inputs.si;
  const [diameter, length] = inputs.field ? ['in', 'ft'] : ['mm', 'm'];
  const v = r.volume_unit;
  const row = (name, symbol, value, unit) => [name, symbol, number(value, true), unit];
  const given = pump ? [
    ['Pump type', '—', pump.kind, '—'],
    row('Liner bore', 'D', pump.liner, diameter),
    row('Stroke', 'S', pump.stroke, diameter),
    row('Volumetric efficiency', 'η', pump.efficiency, '1'),
  ] : [row('Known delivery', 'V_s', volume_per_stroke, r.volume_per_stroke_unit)];
  if (pump?.kind === 'duplex') given.push(row('Rod diameter', 'd', pump.rod_diameter, diameter));
  given.push(row('Stroke rate', 'N', spm, 'strokes/min'), row('Active surface volume', 'V_surf', surface_volume, v));
  const results = [
    row('Delivery', 'V_s', r.volume_per_stroke, r.volume_per_stroke_unit),
    row('Flow', 'Q', r.flow_rate, r.flow_rate_unit),
    row('Gross hole', 'V_h', r.hole_volume, v),
    row('Pipe bore', 'V_p', r.pipe_volume, v),
    row('Annulus', 'V_a', r.annular_volume, v),
    row('Open-end displacement', 'V_o', r.open_end_displacement, v),
    row('Closed-end displacement', 'V_c', r.closed_end_displacement, v),
    row('Active system', 'V_t', r.total_volume, v),
  ];
  return '<div class="pair">' + section('Inputs supplied by the user', table(given)) + section('Results', table(results)) + '</div>'
    + series('Well sections', ['Section', `Length (${length})`, `Hole (${diameter})`, `OD (${diameter})`, `ID (${diameter})`, 'Washout factor'],
      sections.map((s, i) => [i + 1, s.length, s.hole_diameter, s.pipe_od, s.pipe_id, s.washout_factor]))
    + series(`Capacities and displacements (${r.capacity_unit})`, ['Section', 'Hole', 'Pipe bore', 'Annulus', 'Open end', 'Closed end'],
      r.section_capacities.map((s, i) => [i + 1, ...[s.hole, s.pipe, s.annulus, s.open_end, s.closed_end].map(x => number(x, true))]));
}

function calculation({ tool, inputs: { code_values, ...inputs }, result, pass }) {
  if (tool === 'pump_output_and_system_volumes') return pumpTables(inputs, result);
  let given = inputs;
  let totals = result;
  let detail = '';
  if (tool === 'code_values_needed') {
    const { standard_we_checked, edition_we_checked, values, ordinary_range_basis } = result;
    totals = { standard_we_checked, edition_we_checked };
    detail = series(labels.code_values_needed[0], ['Name', 'Reference value', 'Unit', 'Ordinary range'],
      values.map(v => [labels[v.field][0], v.our_value ?? 'Not given', v.unit, v.ordinary_range.join(' to ')]),
      values.length, `<p>${escape(ordinary_range_basis)}.</p>`);
    const notes = [...new Set(values.map(v => v.our_value_note).filter(Boolean))];
    if (notes.length) detail += list(notes);
  } else if (tool === 'sn_fatigue_life') {
    const { stress_histogram, ...settings } = inputs;
    const { bins, fatigue_life_basis, allowable_damage, ...summary } = result;
    given = settings;
    totals = summary;
    if (code_values) delete totals.sn_curve; // Already listed in the supplied values.
    const keys = ['stress_range_mpa', 'thickness_corrected_stress_range_mpa', 'cycles', 'allowable_cycles', 'damage_per_histogram_period'];
    const shown = bins.slice(0, 4);
    const note = bins.length > shown.length ? `<p>First four of ${bins.length} occupied bins. Damage includes all bins.</p>` : '';
    detail = section('Stress histogram and damage', comparison(keys, shown, shown.map((_, index) => 'Bin ' + (index + 1))) + note);
  } else if (tool === 'bsee_lease_history') {
    const { rows, holder_periods, holders_by_lease, row_count, holding_count, source } = result;
    const periods = holder_periods || holders_by_lease;
    totals = { row_count, ...(holding_count != null && { holding_count }), retrieved_utc: source.retrieved_utc.slice(0, 19).replace('T', ' ') };
    if (periods.length === 1) totals.status = periods[0].status;
    detail = series('Lease records', ['Lease', 'Event', 'Date', 'Status', 'BOEM file and record'],
      rows.map(r => [r.lease_number, valueText(r.event), valueText(r.event_date), valueText(r.status),
        `${path.basename(r.source_file)} · ${r.source_record}`]));
  } else if (tool === 'pipe_wall_thickness') {
    const { codes, why_they_differ, ...summary } = result;
    given = Object.fromEntries(Object.entries(inputs).filter(([key]) => !key.startsWith('b31_')));
    totals = summary;
    const headings = codes.map(c => c.code);
    const factors = codes.map(c => c.factors);
    const keys = [...new Set(factors.flatMap(item => Object.keys(item)))];
    detail = section('Supplied design factors', comparison(keys, factors, headings))
      + section('Wall thickness by code', comparison(['pressure_design_thickness_mm', 'minimum_thickness_mm',
        'nominal_thickness_mm', 'stress_basis_mpa', 'mill_undertolerance_applied'], codes, headings));
  } else if (tool === 'bsee_production_lookup') {
    totals = result.total;
    detail = series('Production by year', ['Year', 'Oil (bbl)', 'Gas (Mcf)', 'Water (bbl)', 'Status'],
      result.annual_production.map(r => [r.year, ...[r.oil_bbl, r.gas_mcf, r.water_bbl].map(v => number(v, true)), valueText(r.record_status)]));
  } else if (tool === 'cost_scope_crosscheck') {
    totals = result.summary;
  } else if (tool === 'cost_escalation_factor') {
    const { source, ...summary } = result;
    totals = summary;
  }
  // Show each supplied quantity once. On the anode tool these values also
  // replace ordinary inputs used for the reference calculation.
  if (code_values) {
    const replaced = new Set(code_values.values.map(v => v.field));
    given = Object.fromEntries(Object.entries(given).filter(([key]) => !replaced.has(key)));
    totals = Object.fromEntries(Object.entries(totals).filter(([key]) => !replaced.has(key) && key !== 'standard'));
  }
  // The headline still needs all the checks to identify the governing one.
  // Omit passing subchecks from the table when the overall result failed.
  if (pass !== true && catalog.get(tool).verdicts) {
    totals = { ...totals };
    for (const v of catalog.get(tool).verdicts) {
      if (totals[v.field] === v.pass) delete totals[v.field];
    }
  }
  const supplied = fields(given);
  const calculated = fields(totals, pass === false);
  return `${code_values ? codeValues(code_values) + '\n' : ''}<div class="pair">
${section('Inputs supplied by the user', table(supplied))}
${section(code_values ? 'Results with supplied values' : 'Results', table(calculated))}
</div>
${detail}`;
}

function reviewBlock(review) {
  const lines = ['<div class="signoff">' + [
    ['Reviewer name', review.reviewer], ['Date', review.date], ['Decision', review.decision], ['Comment', review.reason],
  ].map(([name, value]) => `<div><b>${name}</b> ${escape(value ?? '')}</div>`).join('') + '</div>'];
  if (review.change) {
    lines.push('<p><b>Changes</b> Original → revised</p>');
    lines.push(table(review.change.map(({ field, from, to }) => {
      const [, ...path] = field.split('.');
      const key = path.at(-1);
      const [name, symbol = '—', unit = '—'] = labels[key] || [prose(field)];
      return [name, symbol, `${valueText(from)} → ${valueText(to)}`, unit];
    })));
  }
  lines.push(`<p class="digest">Result digest <code>${escape(review.digest)}</code></p>`);
  if (review.record_digest) lines.push(`<p class="digest">Record digest <code>${escape(review.record_digest)}</code></p>`);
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

function basis({ tool, method, inputs }) {
  if (method.edition_basis) {
    const [used, later] = method.edition_basis.split(' A later edition ');
    const standards = [...new Set((method.citations || []).map(c => c.code_id.toUpperCase()
      .replace(/^API-RP-/, 'API RP ').replace(/^PIANC-/, 'PIANC ').replace(/^ASME-B31-/, 'ASME B31.')))];
    const cited = used.startsWith('The edition was not established') && standards.length ? standards.join(', ') + '. ' : '';
    const basis = inputs.code_values ? used.replace(/^Follows /, 'The method follows ') : used;
    return `<p class="edition">${escape(cited + basis)}${later ? ' <strong>A later edition ' + escape(later) + '</strong>' : ''}</p>`;
  }
  if (tool === 'sling_tension') return '<p class="edition">Static equilibrium only. No lifting standard or rating factor is applied.</p>';
  if (tool === 'bsee_lease_history') return '<p class="edition">BOEM serial register and lease records. No design standard applies.</p>';
  return '<p class="edition">The tool specifies no standard edition.</p>';
}

function methodBlock({ tool, inputs, result, method, pass }) {
  if (!Object.hasOwn(steps, tool)) {
    const description = method.description.split(' holders_as_of is deprecated')[0];
    return section('Method', `<p>${escape(prose(description))}</p><p>Calculation steps are not written out for this tool.</p>`);
  }
  const rows = steps[tool](inputs, result, pass).map(([name, equation]) =>
    `<li><b>${escape(name)}</b><span>${notation(equation)}</span></li>`);
  return section('Calculation', `<ol>${rows.join('\n')}</ol><p>Values shown are rounded. The calculation uses full precision.</p>`);
}

function references({ tool, method }) {
  // The worked calculations already name the checked edition beside the verdict.
  if (tool === 'sling_tension') return '';
  if (tool === 'sn_fatigue_life' || tool === 'pipe_pressure_containment_dnv') {
    const cite = method.citations?.find(c => c.revision);
    if (cite) return `<p class="reference"><b>Checked sections</b> ${escape(cite.section)}</p>`;
  }
  return section('References', list([...new Set(method.references)]));
}

/**
 * The report for one saved reply. `options.local` ({ commit, sourceDigest }) states the
 * code on this computer; by default it is read from this checkout.
 */
function renderReport(text, options = {}) {
  const saved = checkedResult(text);
  const { tool, review } = saved;
  if (!catalog.has(tool)) throw new Error('The saved tool is not in the report catalog.');
  const e = reportView(saved, catalog.get(tool));
  const title = catalog.get(tool).title
    .replace(/ \((?:DNV-[^)]+|API RP 1111|PIANC WG33|static equilibrium)\)$/, '');
  const stamp = `<div class="stamp"><span>AceEngineer &nbsp; / &nbsp; Draft calculation report</span>
    <span>${escape(reportStamp(review))}</span><span>${escape(review.status)}</span></div>`;
  const compact = e.inputs.code_values || ['sn_fatigue_life', 'pipe_wall_thickness', 'cost_scope_crosscheck', 'semisub_stability'].includes(tool) || e.warnings.length > 1;
  const plots = figures(e, catalog.get(tool), codeProblem(saved, savedSourceDigest(text), options.local || localCode()));
  // Running footer on paper: the digest prefix and the page count. Only fixed words and hexadecimal digits reach the CSS string.
  const footer = `AceEngineer draft calculation report · ${review.status} · ${reportStamp(review)}`.replace(/[^\w ·.-]/g, '');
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
${styles}
@page { @bottom-left { content: "${footer}"; } @bottom-right { content: "Page " counter(page) " of " counter(pages); } }
</style>
</head>
<body>
<main>
<article${compact ? ' class="compact"' : ''}>
${stamp}
<header class="title"><h1>${escape(title)}</h1>${verdict(e, plots.limits)}</header>
${summary(e, answer(e), plots)}
${basis(e)}
<p class="notice">${escape(e.notice)} AceEngineer does not certify this result.</p>
${suppliedNotice(e)}
${e.sensitivity ? '<p>' + escape(e.sensitivity) + '</p>' : ''}${plots.html}
${calculation(e)}
${e.warnings.length ? section('Warnings', list(e.warnings)) : '<p class="warnings">No additional warnings.</p>'}
</article>
<article class="basis">
${stamp}
${methodBlock(e)}
${references(e)}
${section('Assumptions', list(e.assumptions))}
${section('Validity range', list(e.validity_range))}
${reviewBlock(review)}
<p class="source">Version ${escape(review.tool_version)} &nbsp; / &nbsp; ${escape(e.code.source)}</p>
</article>
</main>
<pre hidden id="result-data">${escape(JSON.stringify(saved))}</pre>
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
