#!/usr/bin/env node
'use strict';

// Build a local, printable report from a saved reply. Numbers and verdicts come
// from the verified reply. Recheck saved cover verdicts with the current tool.
// Sensitivity plots require the code that produced the reply.
const fs = require('node:fs');
const path = require('node:path');
const { readEnvelope, provisionalProblem, verifyRecord } = require('./mcp-review');
const { loadTools } = require('../mcp-server/catalog');
const { CHECK_UNITS, WITHHELD_WARNING, inDoubtPasses, withhold, verdictValue } = require('../mcp-server/unit-check');
const { same } = require('../mcp-server/limits');
const { validate } = require('../mcp-server/validate');
const labels = require('./mcp/report-labels');
const { number, answer } = require('./mcp/report-answer');
const steps = require('./mcp/report-steps');
const { figures, summary, summaryItems, verdict, entryFor } = require('./mcp/report-figures');
const { catalogues, SIZE_TOLERANCE_MM, STRENGTH_TOLERANCE_MPA } = require('./mcp/report-catalogues');
const { classifyInputs, resultMarks, clip, nameOf } = require('./mcp/report-attention');
const golden = require('../tests/js/fixtures/mcp-golden');
const brand = require('./mcp/report-brand.json');

// Word for word, below the sign-off on page 1 and nowhere else.
const CERTIFICATION = 'Screening result. Verify with a qualified engineer before use. AceEngineer does not certify this result.';
// Caps that keep page 1 to one page; what they leave out is printed in the appendix.
const MAX_LIMIT_ROWS = 3;
const MAX_NOTE_ROWS = 5;
const MAX_ATTENTION = 5;
const OTHERS_CHARS = 150;
const COMMENT_CHARS = 180;
const MAX_CASES = 5;
const PAGE_LIMITS = { MAX_LIMIT_ROWS, MAX_NOTE_ROWS, MAX_ATTENTION, OTHERS_CHARS, COMMENT_CHARS, MAX_CASES };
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

// Accept a digest-verified saved reply and its registered tool. Keep the reply
// intact. Only the user's side of a comparison can supply report values.
function reportView(envelope, tool) {
  let { result, warnings } = envelope;
  if (envelope.inputs.code_values) {
    // The source statement is printed next to the values.
    warnings = warnings.filter(w => w !== result.statement);
    const { code, verdicts = [], ...values } = result.with_supplied_values;
    result = { ...values, ...Object.fromEntries(verdicts.map(v => [v.field, v.value])) };
  }
  const checks = tool.verdicts || [];
  const cover = tool.name === 'buried_pipe_cover_screen';
  const problem = validate(tool.inputSchema, envelope.inputs) || (cover ? tool.crossCheck(envelope.inputs) : null);
  let recalculate;
  if (cover) {
    // Recheck each saved pass even if all the saved numbers still agree.
    // Changes to a quantity invalidate its entire block, including failures.
    const current = problem ? null : tool.compute(envelope.inputs).result;
    result = { ...result };
    if (problem) {
      recalculate = 'The saved inputs fail the current cover checks. Recalculate with consistent inputs.';
      warnings = [...warnings, problem];
    } else {
      const soil = result.liquefied_backfill;
      if (soil?.layer !== current.liquefied_backfill.layer || !same(soil?.ratio, current.liquefied_backfill.ratio)) {
        recalculate = 'Soil flotation and sinking withheld. The springline or displaced soil changed. Recalculate both checks.';
        result.liquefied_backfill = { status: 'withheld', reason: recalculate };
        result.sinking = { status: 'withheld' };
      }
      const savedLoad = result.download.available_n_per_m;
      if (savedLoad !== undefined && !same(savedLoad, current.download.available_n_per_m)) {
        const reason = 'Download withheld. Recalculate with the current uplift cap.';
        recalculate = [recalculate, reason].filter(Boolean).join(' ');
        result.download = { status: 'withheld', reason };
      }
    }
    const changed = checks.filter(({ field, pass }) => verdictValue(result, field) === pass
      && (!current || verdictValue(current, field) !== pass));
    if (changed.length) {
      const affected = [];
      for (const { field } of changed) {
        const [group, key] = field.split('.');
        affected.push(nameOf(key === 'status' ? group : key));
        const reason = problem ? recalculate : 'The current method no longer confirms this saved verdict.';
        result[group] = { ...result[group], [key]: 'withheld', reason };
      }
      if (!problem) {
        const message = `Recalculate the withheld checks. ${affected.join('. ')}.`;
        recalculate = [recalculate, message].filter(Boolean).join(' ');
      }
    }
  }
  // A reply saved before a tool declared its verdicts, or before a unit check was added, can carry a pass beside a
  // unit warning. Apply today's unit checks to the saved inputs, as a fresh call would; inputs that today's schema
  // refuses leave no pass standing. Unit checks alone preserve failures and numbers.
  if (tool.workflowVerdicts) {
    const invalid = problem || tool.crossCheck(envelope.inputs) || validate(tool.resultSchema, result);
    if (invalid) throw new Error(invalid);
    if (new Set(result.checks.map(row => row.check)).size !== tool.stepCount) {
      throw new Error('Input refused. The saved workflow must contain each check once.');
    }
    for (const step of tool.stepCalls(envelope.inputs)) {
      const refused = validate(step.tool.inputSchema, step.args) || step.tool.crossCheck(step.args);
      if (refused) throw new Error(refused);
    }
    result = tool.workflowVerdicts(envelope.inputs, result);
    if (result.checks.some(row => row.pass_fail === CHECK_UNITS) && !warnings.includes(WITHHELD_WARNING)) {
      warnings = [...warnings, WITHHELD_WARNING];
    }
  }
  const doubtful = problem === null
    ? inDoubtPasses(tool, envelope.inputs, result)
    : checks.filter(v => verdictValue(result, v.field) === v.pass);
  if (doubtful.length) {
    result = withhold(doubtful, result);
    if (!warnings.includes(WITHHELD_WARNING)) warnings = [...warnings, WITHHELD_WARNING];
  }
  const failed = checks.some(({ field, pass, fail = 'FAIL' }) =>
    verdictValue(result, field) === (typeof pass === 'boolean' ? !pass : fail));
  const withheld = checks.some(({ field }) => verdictValue(result, field) === CHECK_UNITS
    || (verdictValue(result, field) === null && warnings.some(w => w.includes(WITHHELD_WARNING))));
  let pass;
  if (failed) pass = false;
  else if (withheld || recalculate) pass = null;
  else if (checks.length && checks.every(v => verdictValue(result, v.field) === v.pass)) pass = true;
  return { ...envelope, result, warnings, pass, recalculate };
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

function fields(data, failed = false, group = '', tool = '') {
  return Object.entries(data).flatMap(([key, value]) => {
    if (!Object.hasOwn(labels, key)) throw new Error(`Missing report label for ${key}.`);
    const [name, symbol, unit] = labels[tool + '.' + key] || labels[key];
    if (key === 'calculation') return [[name, symbol, catalog.get(value).title, unit]];
    if (key === 'quotes' && value) {
      return Object.entries(value).map(([item, quote]) => {
        const unit = item === 'opex_per_boe' ? quote.currency + '/boe' : 'million ' + quote.currency;
        return [`${labels[item][0]} (${quote.money_year})`, 'C', number(quote.value, true), unit];
      });
    }
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      return fields(value, failed, key === 'limits' ? 'Limit curve · ' : '', tool);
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

function calculation({ tool, inputs: { code_values, ...inputs }, result, pass }) {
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
  } else if (tool === 'pipeline_wall_check') {
    // A minimum is an input to the next run. Preserve the saved decimal in both tables.
    const { checks, governing_required_wall_thickness_m: wall, ...summary } = result;
    totals = { ...summary, governing_required_wall_thickness_m: wall == null ? null : String(wall) };
    detail = series('Wall checks', ['Check', 'Utilisation', 'Verdict', 'Required wall (m)'],
      checks.map(row => [valueText(row.check), String(row.utilisation),
        row.pass_fail === 'PASS' ? 'Within limit' : valueText(row.pass_fail), row.required_wall_thickness_m ?? 'Outside limits']));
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
  } else if (tool === 'write_report') {
    // The Markdown and HTML texts are the report itself; this report lists what they cover.
    const { markdown, html, ...summary } = result;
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
      if (verdictValue(totals, v.field) !== v.pass) continue;
      const [key, sub] = v.field.split('.');
      if (sub) {
        totals[key] = { ...totals[key] };
        delete totals[key][sub];
      } else delete totals[key];
    }
  }
  const supplied = fields(given);
  const calculated = fields(totals, pass === false, '', tool);
  return `${code_values ? codeValues(code_values) + '\n' : ''}<div class="pair">
${section('Inputs supplied by the user', table(supplied))}
${section(code_values ? 'Results with supplied values' : 'Results', table(calculated))}
</div>
${detail}`;
}

// The sign-off on page 1. A long comment is shortened there and printed in full in the appendix.
function signoff(review) {
  const comment = review.reason == null ? '' : clip(String(review.reason), COMMENT_CHARS);
  return '<section class="review" aria-labelledby="review-title"><h2 id="review-title">Review</h2><div class="signoff">' + [
    ['Reviewer name', clip(String(review.reviewer ?? ''), 60)], ['Date', review.date], ['Decision', review.decision], ['Comment', comment],
  ].map(([name, value]) => `<div><b>${name}</b> ${escape(value ?? '')}</div>`).join('') + '</div></section>';
}

function reviewRecord(review) {
  const lines = [];
  if (review.reason != null && String(review.reason).length > COMMENT_CHARS) lines.push(`<p><b>Comment in full</b> ${escape(review.reason)}</p>`);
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
  return lines.join('\n');
}

function suppliedNotice({ inputs, result }) {
  const values = inputs.user_values || inputs.supplied_values || inputs.user_supplied_values
    || result.user_values || result.supplied_values || result.user_supplied_values;
  if (!values) return '';
  const source = [values.standard, values.edition, values.clause && `clause ${values.clause}`].filter(Boolean).join(' ');
  const origin = source ? ` from ${source}` : '';
  return `This calculation uses values supplied by the user${origin}. AceEngineer has not checked those values.`;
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
    return section('C. Method', `<p>${escape(prose(description))}</p><p>Calculation steps are not written out for this tool.</p>`);
  }
  const rows = steps[tool](inputs, result, pass).map(([name, equation]) =>
    `<li><b>${escape(name)}</b><span>${notation(equation)}</span></li>`);
  return section('C. Calculation steps', `<ol>${rows.join('\n')}</ol><p>Values shown are rounded. The calculation uses full precision.</p>`);
}

function references({ tool, method }) {
  // The worked calculations already name the checked edition beside the verdict.
  if (tool === 'sling_tension') return '';
  if (tool === 'sn_fatigue_life' || tool === 'pipe_pressure_containment_dnv') {
    const cite = method.citations?.find(c => c.revision);
    if (cite) return `<p class="reference"><b>Checked sections</b> ${escape(cite.section)}</p>`;
  }
  return `<h3>References</h3>${list([...new Set(method.references)])}`;
}

// ---------------------------------------------------------------- page 1: inputs

const MARK_WORDS = { missing: 'Missing', assumed: 'Assumed', unusual: 'Unusual' };

function mark(kind, word = MARK_WORDS[kind]) {
  return `<span class="mark ${kind}"><svg viewBox="0 0 10 10" aria-hidden="true"><path d="M5 .8L9.4 9H.6Z"/></svg>${escape(word)}</span>`;
}

/** Page-1 inputs: the missing, assumed and unusual ones in full, the others on one line. */
function inputsNote(e, toolDef, findings) {
  const { code_values, ...inputs } = e.inputs;
  const { missing, assumed, unusual, words } = classifyInputs({ ...e, inputs }, toolDef, findings);
  const rows = [];
  for (const [key, why] of unusual) {
    for (const [name, , value, unit, inMm] of fields({ [key]: inputs[key] })) {
      rows.push({ kind: 'unusual', word: words.get(key), name, value: withUnit(value, unit) + (inMm ? ` (${inMm} mm)` : ''), why });
    }
  }
  for (const { key, value, unit } of assumed) {
    // A default may be another input: "max and default friction_angle_deg".
    const shown = typeof value === 'number' ? withUnit(String(value), unit) : Object.hasOwn(labels, value) ? `= ${nameOf(value).toLowerCase()}` : valueText(value);
    rows.push({ kind: 'assumed', name: nameOf(key), value: shown, why: 'not supplied; the tool used its stated default' });
  }
  for (const { key } of missing) rows.push({ kind: 'missing', name: nameOf(key), value: 'Not supplied', why: 'not supplied; the tool calculates without it' });
  const shown = rows.slice(0, MAX_NOTE_ROWS);
  const marked = new Set(unusual.keys());
  const rest = fields(Object.fromEntries(Object.entries(inputs).filter(([key]) => !marked.has(key))));
  const items = rest.map(([name, , value, unit]) => `${name} ${withUnit(value, unit)}`);
  let others = '';
  let length = 0;
  const listed = [];
  for (const item of items) {
    if (length + item.length + 3 > OTHERS_CHARS && listed.length) break;
    listed.push(item);
    length += item.length + 3;
  }
  if (items.length) {
    const more = items.length - listed.length;
    others = `${rows.length ? 'Other inputs' : 'Inputs'} as supplied: ${listed.join(' · ')}${more ? ` and ${more} more` : ''}. The appendix lists all inputs.`;
  }
  const extra = rows.length - shown.length;
  const table = shown.length ? '<table class="marked"><tbody>\n' + shown.map(r =>
    `<tr><th scope="row">${escape(r.name)}</th><td>${escape(r.value)}</td><td>${mark(r.kind, r.word)}</td></tr>`
    + `<tr class="why"><td colspan="3">${escape(r.why[0].toUpperCase() + r.why.slice(1))}.</td></tr>`).join('\n')
    + '\n</tbody></table>' : '';
  const more = extra > 0 ? `${extra} more marked ${extra === 1 ? 'input is' : 'inputs are'} listed in the appendix.` : '';
  const lead = rows.length ? '' : 'No input is missing, assumed or marked as unusual.';
  const lines = [lead, more, others].filter(Boolean);
  const paragraph = text => (text ? `<p class="others">${escape(text)}</p>` : '');
  const html = `<section class="inputs-note" aria-labelledby="inputs-title"><h2 id="inputs-title">Inputs</h2>${paragraph(lead)}${table}${paragraph(more)}`
    + `${paragraph(others)}</section>`;
  return { html, rows, shown, lines, counts: { missing: missing.length, assumed: assumed.length, unusual: unusual.size } };
}

function withUnit(value, unit) {
  if (!unit || unit === '—' || unit === '1' || value === '—' || value === 'Not supplied') return value;
  return `${value} ${unit}`;
}

function whereBlock(findings) {
  if (!findings.length) return '';
  return '<section class="where" aria-labelledby="where-title"><h2 id="where-title">Where the inputs lie</h2>' + findings.map((f, k) =>
    `<figure>${f.svg(`where-${k + 1}`)}<figcaption><b class="${f.unusual ? 'flag' : ''}">${escape(f.title)}.</b> ${escape(f.words)} Source: ${escape(f.short)}.</figcaption></figure>`).join('\n')
    + '</section>';
}

function attentionBlock(items, counts) {
  const input = [];
  if (counts.unusual) input.push(`${counts.unusual} unusual`);
  if (counts.assumed) input.push(`${counts.assumed} assumed`);
  if (counts.missing) input.push(`${counts.missing} missing`);
  const all = input.length ? [{ mark: 'Inputs', text: `${input.join(', ')}; marked under Inputs below.` }, ...items] : items;
  if (!all.length) return { html: '<p class="attention none">Needs attention: nothing under the rules of this report.</p>', items: [] };
  const shown = all.slice(0, MAX_ATTENTION);
  const html = '<section class="attention" aria-labelledby="attention-title"><h2 id="attention-title">Needs attention</h2><ul>'
    + shown.map(item => `<li>${mark('unusual', item.mark)} ${escape(item.text)}</li>`).join('') + '</ul></section>';
  return { html, items: shown };
}

// ---------------------------------------------------------------- appendix: similar cases

function similarCases(e, entry) {
  const recorded = golden.cases.filter(c => c.tool === e.tool && c.outcome);
  if (!recorded.length) return '';
  const numeric = Object.keys(e.inputs).filter(key => typeof e.inputs[key] === 'number');
  const distance = c => numeric.reduce((sum, key) => {
    const v = c.arguments[key];
    if (typeof v !== 'number') return sum + 1;
    const scale = Math.max(Math.abs(e.inputs[key]), Math.abs(v)) || 1;
    return sum + ((v - e.inputs[key]) / scale) ** 2;
  }, 0);
  const nearest = recorded.map(c => ({ c, d: distance(c) })).sort((a, b) => a.d - b.d).slice(0, MAX_CASES).map(x => x.c);
  const yKey = typeof entry.sweep?.y === 'string' ? entry.sweep.y : null;
  const value = c => {
    const result = c.outcome.result;
    if (yKey && Number.isFinite(result[yKey])) return [labels[yKey][0], number(result[yKey], true), labels[yKey][2]];
    const row = Array.isArray(entry.limit) ? entry.limit[0] : entry.limit?.rows?.[0];
    if (row) {
      try {
        const v = row.value(c.arguments, result);
        if (Number.isFinite(v)) return [row.name, number(v, true), row.unit || '—'];
      } catch { /* a row that needs other inputs */ }
    }
    return null;
  };
  // Case names may carry the tool's verdict words; the report states verdicts in its own words.
  const name = c => (c.label || 'Recorded case').replace(/\b(PASS|FAIL)\b/gi, m => (m.toUpperCase() === 'PASS' ? 'within-limit verdict' : 'failed verdict'));
  const rows = nearest.map(c => [name(c), ...(value(c) || ['—', '—', '—'])]);
  const basisText = String(golden.review_basis[e.tool] || '').split(/(?<=\.)\s/)[0];
  const sourceText = `Reference cases recorded for this tool in tests/js/fixtures/mcp-golden/${e.tool}.json, nearest to the checked inputs. `
    + `Their values come from digitalmodel or a hand calculation, never from the tool. ${clip(basisText, 260)}`;
  return `<h3>Recorded reference cases</h3><table class="plain cases"><thead><tr><th scope="col">Case</th><th scope="col">Quantity</th><th scope="col">Value</th><th scope="col">Unit</th></tr></thead><tbody>`
    + rows.map(r => '<tr>' + r.map(v => `<td>${escape(v)}</td>`).join('') + '</tr>').join('\n')
    + `</tbody></table><p class="source-note">${escape(sourceText)}</p>`;
}

function catalogueAppendix(findings) {
  return findings.map(f => `<h3>${escape(f.appendix.title)}</h3><p><b>${escape(f.title)}.</b> ${escape(f.words)}</p>`
    + `<table class="plain"><thead><tr>${f.appendix.headings.map(h => `<th scope="col">${escape(h)}</th>`).join('')}</tr></thead><tbody>`
    + f.appendix.rows.map(r => '<tr>' + r.map(v => `<td>${escape(v)}</td>`).join('') + '</tr>').join('\n')
    + `</tbody></table><p class="source-note">Source: ${escape(f.source)}. ${escape(f.tolerance)}</p>`).join('\n');
}

// ---------------------------------------------------------------- the report

function brandMark() {
  // Product name and logo come from scripts/mcp/report-brand.json and nowhere else.
  const logo = brand.logo_svg ? brand.logo_svg : '<span class="logo-slot" title="Logo placeholder">Logo</span>';
  return `<span class="brand" data-brand="scripts/mcp/report-brand.json"><span class="logo">${logo}</span><span class="product">${escape(brand.product_name)}</span></span>`;
}

/**
 * The report for one saved reply. `options.local` ({ commit, sourceDigest }) states the
 * code on this computer; by default it is read from this checkout.
 */
function renderReport(text, options = {}) {
  return buildReport(text, options).html;
}

function buildReport(text, options = {}) {
  const saved = checkedResult(text);
  const { tool, review } = saved;
  if (!catalog.has(tool)) throw new Error('The saved tool is not in the report catalog.');
  const toolDef = catalog.get(tool);
  const e = reportView(saved, toolDef);
  const title = toolDef.title
    .replace(/ \((?:DNV-[^)]+|API RP 1111|PIANC WG33|static equilibrium)\)$/, '');
  const stamp = `<div class="stamp">${brandMark()}<span>Draft calculation report</span>
    <span>${escape(review.digest.slice(7, 19))}</span><span>${escape(review.status)}</span></div>`;
  const plots = figures(e, toolDef, codeProblem(saved, savedSourceDigest(text), options.local || localCode()), { maxRows: MAX_LIMIT_ROWS });
  const findings = catalogues(tool, toolDef, e.inputs).map(f => ({ ...f, short: shortSource(f), tolerance: tolerance(f) }));
  const answerText = e.recalculate || answer(e);
  const summaryHtml = summary(e, answerText, plots);
  const note = inputsNote(e, toolDef, findings);
  const supplied = suppliedNotice(e);
  const marks = resultMarks(e, plots.limits, prose, { warningLength: 140 });
  if (supplied) marks.push({ mark: 'Supplied', text: supplied });
  const attention = attentionBlock(marks, note.counts);
  const where = whereBlock(findings);
  // The edition stands on page 1 unless the attention list already names it.
  const edition = marks.some(m => m.mark === 'Old edition' || m.mark === 'Edition') ? { html: '', text: '' } : editionLine(e);
  const layout = {
    title, verdict: true,
    summary: summaryItems(e, answerText, plots),
    edition: edition.text,
    attention: attention.items.map(item => `${item.mark} ${item.text}`),
    figures: plots.layout.figures, plotNote: plots.layout.note,
    inputs: { rows: note.shown.map(r => [r.name, r.value, r.why]), lines: note.lines },
    where: findings.map(f => ({ height: f.height, caption: `${f.title}. ${f.words} Source: ${f.short}.` })),
    review: { comment: review.reason == null ? '' : clip(String(review.reason), COMMENT_CHARS) },
  };
  const compact = e.inputs.code_values || ['sn_fatigue_life', 'pipe_wall_thickness', 'cost_scope_crosscheck', 'semisub_stability'].includes(tool) || e.warnings.length > 1;
  // Running footer on paper: the digest prefix and the page count. Only fixed words and hexadecimal digits reach the CSS string.
  const footer = `${brand.product_name} draft calculation report · ${review.status} · ${review.digest.slice(7, 19)}`.replace(/[^\w ·.-]/g, '');
  const html = `<!doctype html>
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
<article class="page-one">
${stamp}
<header class="title"><h1>${escape(title)}</h1>${verdict(e, plots.limits)}</header>
${summaryHtml}
${edition.html}
${attention.html}
${plots.html}
<div class="inputs-row${where ? '' : ' single'}">
${note.html}
${where}
</div>
${signoff(review)}
<p class="certification">${escape(CERTIFICATION)}</p>
<p class="pointer">Appendix from page 2: all inputs and results, similar cases, calculation steps, assumptions, validity range, warnings and the review record.</p>
</article>
<article class="appendix${compact ? ' compact' : ''}">
${stamp}
<h2 class="appendix-title">Appendix</h2>
${section('A. Inputs and results', `${supplied ? `<p class="notice">${escape(supplied)}</p>` : ''}${calculation(e)}${plots.appendix}`)}
${section('B. Where the inputs lie and similar cases', `${catalogueAppendix(findings) || '<p>No catalogue in the repositories covers the inputs of this tool, so no size, grade or class is compared.</p>'}${similarCases(e, entryFor(tool))}`)}
${methodBlock(e)}
${basis(e)}
${references(e)}
${section('D. Assumptions', list(e.assumptions))}
${section('E. Validity range', list(e.validity_range))}
${section('F. Warnings', e.warnings.length ? list(e.warnings) : '<p>No warnings.</p>')}
${section('G. Review record', reviewRecord(review))}
<p class="source">Version ${escape(review.tool_version)} &nbsp; / &nbsp; ${escape(e.code.source)}</p>
</article>
</main>
<pre hidden id="result-data">${escape(JSON.stringify(saved))}</pre>
</body>
</html>
`;
  return { html, layout, e, findings, note, attention };
}

// The edition on page 1: what the tool follows, in one or two lines; the full statement is in the appendix.
function editionLine({ tool, method, inputs }) {
  const html = basis({ tool, method, inputs });
  const text = html.replace(/<[^>]+>/g, '').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
  return { html, text };
}

function shortSource(f) {
  if (f.key === 'pipe') return 'ASME B36.10M, digitalmodel materials/line_pipe.py';
  if (f.key === 'grade') return 'API 5L 46th ed. Tables 6 and 7, digitalmodel materials/grades.py';
  return 'DNV-RP-C203 (2011) Tables 2-1 to 2-3, held by the S-N tool';
}

function tolerance(f) {
  if (f.key === 'pipe') return `A dimension matches when it agrees within ${SIZE_TOLERANCE_MM} mm, the rounding of a value given to 0.1 mm; this tolerance is a choice of the report.`;
  if (f.key === 'grade') return `A strength matches when it agrees within ${STRENGTH_TOLERANCE_MPA} MPa; this tolerance is a choice of the report.`;
  return 'The class is the one supplied; no tolerance applies.';
}

module.exports = { renderReport, buildReport, CERTIFICATION, PAGE_LIMITS };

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
