'use strict';

// One-page calculation report from earlier Deckhand results (aceengineer-website #584, pilot P200).
// Each result is checked before it is reported: its input_hash must match its inputs, its review digest (when
// present) must match the result, and the same tool run again on the same inputs must give the same result and
// warnings. An edited number therefore cannot reach the report. Nothing is stored. The tool calculates nothing
// itself and calls no other server; the recomputation runs inside this one call.
const { RefusedInput } = require('./common');
const { sha256Of, resultDigest } = require('../digest');
const { declaredUnit, unitWarnings, CHECK_UNITS, WITHHELD_WARNING } = require('../unit-check');
const { exceeds } = require('../limits');
const { isDeepStrictEqual } = require('node:util');

const NAME = 'write_report';
const NOTICE = 'Screening result. Verify with a qualified engineer before use.';
const MAX_RESULTS = 8;
const FEEDBACK = 'Send feedback or ideas for Deckhand through the idea form on https://www.aceengineer.com/mcp/ '
  + 'or as an issue at https://github.com/vamseeachanta/aceengineer-website/issues. Every idea gets a reply.';
const UTILISATION = /(^|_)(utili[sz]ation|unity_check)(_|$)/;
// A workflow's own verdict field is `overall` (pipeline_wall_check).
const VERDICT = /(^|_)(pass_fail|verdict)$|^overall$/;
// Recognise undeclared statuses by exact pairs. "Not established" stays in the results.
const LIMIT_STATUS = { pass: 'within limit', fail: 'exceeds limit' };
const STATUS_PAIRS = [
  { pass: 'PASS', fail: 'FAIL' },
  { pass: 'pass', fail: 'fail' },
  LIMIT_STATUS,
];
const GOVERNING = /^governing(_check|_criterion|_code|_method|_region|_case|_limit|_combination)?$/;
const SPREAD = /spread/;
// Explicit Boolean decisions that a source returns without declaring a verdict. true passes and false is a
// failed check; null means the source did not assess it (fault current with no equipment rating).
const DECISIONS = {
  generation_capacity_reliability: ['n_plus_k.passes'],
  fault_current_point_to_point: ['rating_satisfied'],
  power_path_availability: ['meets_n_plus_k'],
  tolerance_stackup_1d: ['worst_case.within_spec'],
  semisub_stability: ['ballast.sufficient_with_one_unavailable'],
  slack_tank_free_surface: ['gm_effective_positive'],
  cad_feature_feasibility_check: ['feasible'],
  critical_power_capacity_screen: ['concurrently_maintainable'],
  cooling_redundancy_screen: ['concurrently_maintainable'],
};
// Evidence printed beside a failed decision. Exclude cooling comparisons and keep the supplied subsystems.
const EVIDENCE = {
  critical_power_capacity_screen: /^worst_single_failure\.(unit|shortfall_kw)$/,
  cooling_redundancy_screen: /^header$|^subsystems\[\d+\]\.(name|configuration|concurrently_maintainable)$/,
  package_warpage_screen: /^limit\.(governing_warpage_um|limit_um)$/,
  package_thermal_resistance_stack: /^(junction_temp_c|tj_limit_c|margin_k)$/,
};
const LAMINAR_FRICTION = 'Laminar friction factor (Hagen-Poiseuille)';

// Loaded on call: the server loads this module through the catalog.
const server = () => require('../server');

const resultSchema = {
  type: 'object',
  required: ['tool', 'inputs', 'input_hash', 'result'],
  properties: {
    tool: { type: 'string', pattern: '^[a-z][a-z0-9_]{1,60}$', title: 'As returned', description: 'Tool name, as returned' },
    input_hash: { type: 'string', pattern: '^sha256:[0-9a-f]{64}$', title: 'As returned', description: 'input_hash, as returned' },
    inputs: { type: 'object', title: 'As returned', description: 'inputs, as returned' },
    result: { type: 'object', title: 'As returned', description: 'result, as returned' },
  },
};

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['results'],
  properties: {
    results: {
      type: 'array',
      minItems: 1,
      maxItems: MAX_RESULTS,
      items: resultSchema,
      title: 'Unchanged Deckhand results in report order',
      description: `Whole result objects of earlier Deckhand calls, unchanged, one per step in report order (1 to ${MAX_RESULTS})`,
    },
    title: { type: 'string', maxLength: 120, title: 'User title', description: 'Report title typed by the user (optional)' },
    project: { type: 'string', maxLength: 80, title: 'User label', description: 'Project label typed by the user (optional)' },
  },
};

const g6 = v => String(Number(v.toPrecision(6)));

function shownValue(value) {
  if (typeof value === 'number') return g6(value);
  if (value === null) return 'null';
  if (typeof value === 'string' || typeof value === 'boolean') return String(value);
  return JSON.stringify(value);
}

/** [dotted key, value] for every leaf of a result; a list of plain values stays one row. */
function leaves(value, prefix = '') {
  if (Array.isArray(value)) {
    if (value.every(v => v === null || typeof v !== 'object')) return [[prefix, value.map(shownValue).join(', ')]];
    return value.flatMap((v, i) => leaves(v, `${prefix}[${i}]`));
  }
  if (value && typeof value === 'object') {
    return Object.entries(value).flatMap(([k, v]) => leaves(v, prefix ? `${prefix}.${k}` : k));
  }
  return [[prefix, value]];
}

// The server validates the outer schema, including label lengths and step count.
// Each source call validates its own inputs (including finite numbers and required
// columns). Nulls and booleans in results are legitimate only when reproduced.
/** One schema-checked result and its zero-based position. Return only a fresh envelope. */
function checked(given, i) {
  const where = `results.${i}`;
  if (given.tool === NAME) throw new RefusedInput(`${where}: a write_report result cannot be a step; give the step results themselves`);
  const { TOOLS, calculate, allFinite } = server();
  if (!allFinite(given)) throw new RefusedInput(`${where}: give only finite numbers`);
  const tool = TOOLS.find(t => t.name === given.tool);
  if (!tool) throw new RefusedInput(`${where}: ${given.tool} is not a tool of this server; use results from tools/list tools`);
  if (sha256Of([given.tool, given.inputs]) !== given.input_hash) {
    throw new RefusedInput(`${where}: input_hash does not match the inputs of ${given.tool}; give the result unchanged`);
  }
  if (given.review && given.review.digest !== undefined && given.review.digest !== resultDigest(given)) {
    throw new RefusedInput(`${where}: the review digest does not match the result of ${given.tool}; give the result unchanged`);
  }
  const again = calculate({ name: given.tool, arguments: given.inputs }, {});
  const fresh = again.state === 'ok' ? again.result.structuredContent : null;
  // A deployment can stamp different code URLs and review records. Compare the
  // ordered calculations themselves, including their inputs and any substeps.
  const stepsMatch = fresh?.steps
    ? Array.isArray(given.steps) && fresh.steps.length === given.steps.length && fresh.steps.every((expected, j) => {
      const submitted = given.steps[j];
      if (!submitted || submitted.tool !== expected.tool || submitted.input_hash !== expected.input_hash) return false;
      if (submitted.review?.digest !== undefined && submitted.review.digest !== resultDigest(submitted)) return false;
      return ['inputs', 'result', 'warnings', 'steps'].every(k => isDeepStrictEqual(submitted[k], expected[k]));
    })
    : given.steps === undefined;
  if (!fresh || !stepsMatch || sha256Of(fresh.result) !== sha256Of(given.result)
    || sha256Of(fresh.warnings) !== sha256Of(given.warnings === undefined ? [] : given.warnings)) {
    throw new RefusedInput(`${where}: the result of ${given.tool} does not match a recomputation from its inputs; `
      + 'give the result unchanged, or call the tool again');
  }
  return { tool, envelope: fresh };
}

/** One to eight recomputed steps in report order. Only the supplied case decides the verdict. */
function answer(steps) {
  const utilisations = [];
  const governing = [];
  const lines = [];
  let withheld = false;
  let undecided = false;
  const summaries = steps.map(({ tool, envelope }, i) => {
    const step = i + 1;
    const id = { step, tool: envelope.tool };
    const where = `step ${step} (${envelope.tool})`;
    const supplied = envelope.result.with_supplied_values;
    const prefix = supplied ? 'with_supplied_values.' : '';
    // Use the same named checks in the answer and in compact print. A code
    // comparison moves the supplied verdicts into a list beside their basis.
    const { verdicts, ...values } = supplied || {};
    const flat = new Map(leaves(supplied ? values : envelope.result));
    for (const { field, value } of verdicts || []) flat.set(field, value);
    const failures = new Set();
    const declared = new Map([...(tool.verdicts || []), ...(DECISIONS[envelope.tool] || []).map(field => ({ field, pass: true }))]
      .map(v => [v.field, v]));
    for (const [key, value] of flat) {
      const field = key.split('.').pop();
      const path = prefix + key;
      if (typeof value === 'string' && GOVERNING.test(key)) {
        governing.push({ ...id, field: path, check: value });
        const label = key === 'governing' ? 'check' : key.slice('governing_'.length);
        lines.push(`Governing ${label}: ${value} in ${where}.`);
      }
      if (typeof value === 'number' && UTILISATION.test(field)) {
        const check = flat.get(key.slice(0, -field.length) + 'check');
        utilisations.push({ ...id, field: path, utilisation: value, ...(typeof check === 'string' && { check }) });
      }
      const rule = declared.get(key);
      const pair = STATUS_PAIRS.find(({ pass, fail }) => value === pass || value === fail);
      if (!rule && !VERDICT.test(field) && !(pair && /(^|_)status(_|$)/.test(field))) continue;
      if (rule?.sensitivity) {
        lines.push(`Step ${step} (${envelope.tool}): ${path} = ${value} (sensitivity only).`);
        continue;
      }
      const pass = rule?.pass ?? pair?.pass;
      const fail = typeof pass === 'boolean' ? !pass : rule?.fail ?? pair?.fail;
      const units = value === CHECK_UNITS || (value === null && envelope.warnings.some(w => w.includes(WITHHELD_WARNING)));
      let note = '';
      if (units) {
        withheld = true;
        if (value === null) note = ` (${CHECK_UNITS})`;
      } else if (value === fail) {
        failures.add(key);
        if (value !== 'FAIL') note = ' (FAIL)';
      } else if (value === pass) {
        if (typeof value === 'boolean') note = ' (PASS)';
      } else {
        undecided = true;
        if (value === null) note = ' (not assessed)';
      }
      lines.push(`Step ${step} (${envelope.tool}): ${path} = ${value}${note}.`);
    }
    const laminar = envelope.tool === 'line_pressure_drop' && envelope.result.regime === 'laminar';
    const evidence = EVIDENCE[envelope.tool];
    const shown = new Set(failures);
    if (evidence && failures.size) for (const key of flat.keys()) if (evidence.test(key)) shown.add(key);
    // Both spudcan screens report a hazard flag, not a pass/fail verdict.
    // A negative margin alone says nothing about whether resistance drops.
    let punchThrough;
    if (flat.has('punch_through_flag')) {
      // Reaching the peak can trigger the flag at utilisation 1. Never infer an all-clear from the ratio.
      undecided = true;
      const loads = ['punch_through_flag', 'preload_kn', 'peak_reaction_kn', 'peak_load_kn',
        'punch_through_margin_kn', 'preload_utilisation_of_peak']
        .filter(key => flat.has(key))
        .map(key => `${key} = ${shownValue(flat.get(key))}`).join(', ') + '.';
      // Unit advice stays with the step. Keep the source's screening warnings in the answer.
      const units = unitWarnings(tool, envelope.inputs);
      const warnings = envelope.warnings.filter(w => !units.includes(w));
      punchThrough = { text: [loads, ...warnings].join(' '), units };
      lines.push(`Step ${step} (${envelope.tool}): ${punchThrough.text}`);
    }
    return { tool, envelope, flat, failures, shown, laminar, punchThrough };
  });

  if (summaries.some(step => step.punchThrough)) {
    lines.push('A true flag indicates possible punch-through. A false flag does not establish installation acceptance.');
  }
  const failed = summaries.some(step => step.failures.size);
  const top = utilisations.reduce((best, u) => (!best || u.utilisation > best.utilisation ? u : best), null);
  if (top) {
    lines.push(`Maximum utilisation: ${top.field} = ${g6(top.utilisation)}${top.check ? ` (${top.check})` : ''} in step ${top.step} (${top.tool}).`);
    const count = utilisations.filter(u => exceeds(u.utilisation, 1)).length;
    // A strict workflow limit may fail at equality, so its own overall verdict decides (#806).
    const workflow = summaries.some(step => step.flat.has('overall'));
    if (count) lines.push(`${count} reported utilisation(s) exceed 1.0.`);
    else if (!failed && !withheld && !undecided && !workflow) lines.push('Every reported utilisation is at or below 1.0.');
  }
  if (withheld) lines.unshift('Overall pass withheld until the units are confirmed.');
  if (failed) lines.unshift('Overall: FAIL. At least one reported check failed.');
  if (!lines.length) {
    lines.push('No step reports a utilisation or a pass/fail verdict: the results are listed per step and no overall verdict is given.');
  }
  // Independent steps can have different governing criteria. Keep each in the answer.
  return { lines, steps: summaries, governing: governing.length === 1 ? governing[0] : null, maximum: top };
}

// Validated single-line labels, recomputed steps and their answer, shared by both formats.
function blocks(args, summary) {
  const { steps } = summary;
  const out = [];
  const h1 = text => out.push({ h: 1, text, literal: true });
  const h2 = text => out.push({ h: 2, text });
  const h3 = text => out.push({ h: 3, text });
  const p = text => out.push({ p: text });
  const ul = items => out.push({ ul: items });
  const table = (head, rows) => out.push({ head, rows });

  h1(args.title || 'Deckhand calculation report');
  const meta = `Steps: ${steps.length}. Built by write_report from Deckhand results checked against their input hashes and recomputed.`;
  out.push({ p: meta, project: args.project });
  p(`**${NOTICE}**`);

  h2('Answer');
  ul(summary.lines);

  h2('Inputs');
  const inputRows = steps.flatMap(({ tool, envelope }, i) => Object.entries(envelope.inputs).map(([key, value]) => {
    const prop = (tool.inputSchema.properties || {})[key];
    return [String(i + 1), key, shownValue(value), (prop && declaredUnit(prop.description)) || ''];
  }));
  if (inputRows.length) table(['Step', 'Input', 'Value', 'Unit'], inputRows);
  else p('No inputs.');
  p('Inputs as given to each tool. Units are those of the tool field.');

  steps.forEach(({ tool, envelope, laminar }, i) => {
    h2(`Step ${i + 1}: ${envelope.tool}`);
    p(tool.title);
    h3('Method');
    p(envelope.method.description);
    h3('References');
    ul(envelope.method.references.length ? envelope.method.references : ['None stated by the tool.']);
    const basis = envelope.method.edition_basis;
    if (basis) {
      h3('Edition basis');
      ul((Array.isArray(basis) ? basis : [basis]).map(shownValue));
    }
    h3('Results');
    const fields = leaves(envelope.result);
    // Minimum wall thicknesses keep every digit (#806).
    table(['Result', 'Value'], fields.map(([key, value]) =>
      [key, key.endsWith('required_wall_thickness_m') ? String(value) : shownValue(value)]));
    const spread = fields.filter(([key]) => SPREAD.test(key));
    if (laminar) {
      h3(LAMINAR_FRICTION);
      p('f = 64/Re. No independent friction factor comparison was made.');
    } else if (spread.length) {
      if (envelope.tool === 'spudcan_clay_crust_punch_through') {
        h3(envelope.result.peak_load_6_05_kn === null
          ? 'General-shear factor 6.34 only' : 'Spread between general-shear factors 6.34 and 6.05');
      } else if (envelope.tool === 'line_pressure_drop') {
        h3('Friction factor spread between Swamee-Jain and Colebrook-White');
      } else {
        h3('Spread reported by the step');
      }
      ul(spread.map(([key, value]) => `${key}: ${shownValue(value)}`));
    }
    h3('Warnings');
    ul(envelope.warnings.length ? envelope.warnings : ['None.']);
    p(`input_hash ${envelope.input_hash}; code ${envelope.code.server}, ${envelope.code.source}`);
  });

  h2('Assumptions and validity range');
  steps.forEach(({ envelope }, i) => {
    h3(`Step ${i + 1}: ${envelope.tool}`);
    ul([...envelope.assumptions, ...envelope.validity_range]);
    // A workflow (pipeline_wall_check) keeps the envelope of each tool it ran in steps; their own assumptions apply too.
    (Array.isArray(envelope.steps) ? envelope.steps : []).forEach((sub, j) => {
      h3(`Step ${i + 1}.${j + 1}: ${sub.tool}`);
      ul([...sub.assumptions, ...sub.validity_range]);
    });
  });

  h2('Review');
  p('For the engineer who reviews this report. Deckhand never fills it in.');
  table(['Field', 'Entry'], [['Reviewer', ''], ['Date', ''], ['Decision', '']]);
  p(NOTICE);

  h2('Continual improvement');
  p(FEEDBACK);
  return out;
}

const mdCell = text => String(text).replace(/\|/g, '\\|').replace(/\n/g, ' ');

// Single-line plain text. Escape Markdown punctuation before rendering user labels.
const mdLiteral = text => text.replace(/[\\`*_{}\[\]()<>#+!|~&=-]/g, '\\$&');

/** Blocks from the verified report, with strings for headings, paragraphs and table cells. */
function markdown(list) {
  return `${list.map(b => {
    if (b.h) return `${'#'.repeat(b.h)} ${b.literal ? mdLiteral(b.text) : b.text}`;
    if (b.p) return b.project ? `Project: ${mdLiteral(b.project)}. ${b.p}` : b.p;
    if (b.ul) return b.ul.map(item => `- ${item}`).join('\n');
    const rows = [b.head, b.head.map(() => '---'), ...b.rows];
    return rows.map(r => `| ${r.map(mdCell).join(' | ')} |`).join('\n');
  }).join('\n\n')}\n`;
}

const esc = text => String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const inline = text => esc(text).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');

const STYLE = 'body{font-family:Georgia,serif;max-width:46rem;margin:1.5rem auto;padding:0 1rem;color:#111;line-height:1.4;font-size:11pt}'
  + 'h1{font-size:1.5rem}h2{font-size:1.15rem;border-bottom:1px solid #999;margin-top:1.4rem}h3{font-size:1rem;margin-bottom:.2rem}'
  + 'table{border-collapse:collapse;width:100%;margin:.4rem 0}th,td{border:1px solid #999;padding:.2rem .4rem;text-align:left;vertical-align:top}'
  + 'td:nth-child(3){font-variant-numeric:tabular-nums}.print{display:none}body{overflow-wrap:anywhere}'
  + '@page{margin:8mm}@media print{.screen{display:none}.print{display:block}'
  + 'body{margin:0;padding:0;max-width:none;columns:2;column-gap:5mm;font:7.5pt/1.08 "Liberation Serif","Times New Roman",serif}'
  + 'h1{font:bold 13pt Arial,sans-serif;margin:0 0 2pt;column-span:all}'
  + 'h2{font:bold 9pt Arial,sans-serif;margin:4pt 0 2pt}h3{font:bold 7.5pt Arial,sans-serif;margin:2pt 0 1pt}'
  + 'h2,h3{break-after:avoid}ul{padding-left:10pt;margin:1pt 0}p,table{margin:1.5pt 0}'
  + 'th,td{padding:.25pt 1.8pt}td:first-child:nth-last-child(2){width:40%}.print th{width:12%}'
  + 'tr,footer{break-inside:avoid}footer td{height:12pt}footer td:first-child{width:27%}}';

// One to eight summaries from answer(), in report order. Keep failed checks
// even if they use up the entire allowance for optional detail.
function printSummary(steps) {
  const budget = Math.floor(1200 / steps.length);
  const selection = (entries, limit = budget, required = []) => {
    const kept = [...required];
    for (const entry of required) limit -= entry.length + 2;
    for (const entry of entries) {
      if (entry.length > limit) continue;
      kept.push(entry);
      limit -= entry.length + 2;
    }
    const omitted = entries.length + required.length - kept.length;
    if (omitted) kept.push(`${omitted} more in full report`);
    return esc(kept.join('; ') || 'None');
  };
  const rows = steps.map(({ tool, envelope, flat, shown, failures, laminar, punchThrough }, i) => {
    const heading = `<h3>Step ${i + 1}: ${esc(envelope.tool)}</h3>`;
    // Keep the complete screen. Only the extra unit advice competes for space.
    if (punchThrough) {
      const advice = punchThrough.units.length ? `<p>Check units. ${selection(punchThrough.units)}</p>` : '';
      return `${heading}<p>${esc(punchThrough.text)}</p>${advice}`;
    }
    const { inputs, method, warnings, assumptions, validity_range: limits } = envelope;
    const given = Object.entries(inputs).map(([key, value]) => {
      const unit = declaredUnit(tool.inputSchema.properties?.[key]?.description);
      return `${key} = ${shownValue(value)}${unit ? ' ' + unit : ''}`;
    });
    // Keep each workflow check beside the wall it needs.
    const results = envelope.tool === 'pipeline_wall_check' ? envelope.result.checks.map((row, j) => [
      `checks[${j}].pass_fail`, `${row.check}: ${row.pass_fail}, utilisation ${g6(row.utilisation)}, required wall `
        + (row.required_wall_thickness_m === null ? 'outside limits' : `${g6(row.required_wall_thickness_m)} m`),
    ]) : Array.from(flat, ([key, value]) => [key, `${key} = ${shownValue(value)}`]);
    const required = [];
    const optional = [];
    for (const [key, text] of results) {
      if (laminar && key === 'friction_factor') required.push(`${LAMINAR_FRICTION} = ${g6(envelope.result.friction_factor)}`);
      else if (shown.has(key)) required.push(text);
      else optional.push(text);
    }
    const notes = assumptions.filter(item => !item.startsWith('Compare these values with the source:'));
    // A package modelling warning can use the entire allowance before the exceedance warning.
    const overLimit = [...failures].some(key => flat.get(key) === LIMIT_STATUS.fail);
    const warningText = selection(warnings, overLimit ? Infinity : budget);
    const basis = steps.length > 2 ? '' : [
      ['Method', [method.description]], ['References', method.references],
      ['Assumptions', notes], ['Validity range', limits],
    ].map(([label, items]) => `<p><b>${label}</b> ${selection(items, budget / 2)}</p>`).join('');
    return `${heading}<p>${esc(tool.title)}</p>`
      + `<table><tbody><tr><th>Inputs</th><td>${selection(given)}</td></tr>`
      + `<tr><th>Results</th><td>${selection(optional, budget, required)}</td></tr></tbody></table>`
      + `<p><strong>Warnings: ${warnings.length}.</strong> ${warningText}</p>${basis}`;
  });
  return '<section class="print"><h2>Print summary</h2><p>Read the full HTML or Markdown before review. '
    + 'It includes all inputs, results, warnings, methods, references, assumptions and validity limits.</p>'
    + rows.join('') + '</section>';
}

/** Verified report blocks, a single-line title and the corresponding step summaries. */
function html(list, title, steps) {
  const blocks = list.map(b => {
    if (b.h) return `<h${b.h}>${b.literal ? esc(b.text) : inline(b.text)}</h${b.h}>`;
    if (b.p) {
      const project = b.project ? `Project: ${esc(b.project)}. ` : '';
      return `<p${b.p.startsWith('input_hash ') ? ' class="screen"' : ''}>${project}${inline(b.p)}</p>`;
    }
    if (b.ul) {
      // The input table already carries the values and units on paper.
      return '<ul>' + b.ul.map(item => {
        const repeated = item.startsWith('Compare these values with the source:');
        return `<li${repeated ? ' class="screen"' : ''}>${inline(item)}</li>`;
      }).join('') + '</ul>';
    }
    return `<table><thead><tr>${b.head.map(c => `<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>`
      + `${b.rows.map(r => `<tr>${r.map(c => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  });
  const first = list.findIndex(b => b.h === 2 && b.text === 'Inputs');
  const last = list.findIndex(b => b.h === 2 && b.text === 'Review');
  const detail = blocks.slice(first, last).join('\n');
  // Two print columns at 7.5 pt. Reserve room for the answer and blank sign-off.
  // Count table rows separately because short cells still cost a full line.
  const rows = list.flatMap(b => b.rows || []);
  const compact = rows.length > 50 || detail.length > 11000 || rows.some(row => row.some(cell => cell.length > 500));
  const body = [...blocks.slice(0, first),
    compact ? `<div class="screen">${detail}</div>${printSummary(steps)}` : detail,
    `<footer>${blocks.slice(last).join('\n')}</footer>`].join('\n');
  return `<!DOCTYPE html>\n<html lang="en"><head><meta charset="utf-8"><title>${esc(title)}</title>`
    + `<style>${STYLE}</style></head><body>\n${body}\n</body></html>\n`;
}

/** Recomputed steps only. List their numbers with each input's declared unit. */
function comparison(steps) {
  const seen = new Map();
  const add = (path, value, unit) => {
    if (!seen.has(path)) seen.set(path, { unit, values: [] });
    seen.get(path).values.push(value);
  };
  const walk = (value, path, unitOf) => {
    if (typeof value === 'number') add(path, value, unitOf(path));
    else if (Array.isArray(value)) value.forEach(v => walk(v, path, unitOf));
    else if (value && typeof value === 'object') Object.entries(value).forEach(([k, v]) => walk(v, `${path}.${k}`, unitOf));
  };
  for (const { tool, envelope } of steps) {
    const props = tool.inputSchema.properties || {};
    walk(envelope, 'results', path => {
      const key = path.startsWith('results.inputs.') ? path.split('.')[2] : null;
      return (key && props[key] && declaredUnit(props[key].description)) || '';
    });
  }
  const parts = [...seen].map(([path, { unit, values }]) => {
    const shown = values.length <= 4 ? values.map(v => String(Number(v.toPrecision(7)))).join(', ')
      : `${Math.min(...values)} to ${Math.max(...values)}`;
    return `${path} read as ${shown}${unit ? ` ${unit}` : ''}`;
  });
  return `Compare these values with the step results: ${parts.join('; ')}. Each step was recomputed from its inputs.`;
}

/** Validated report request with 1–8 source replies and optional title and project text. */
function compute(args) {
  const steps = args.results.map(checked);
  const summary = answer(steps);
  const [label, project] = [args.title, args.project].map(text => text?.replace(/[\p{Cc}\u2028\u2029]+/gu, ' ').trim());
  const title = label || 'Deckhand calculation report';
  const list = blocks({ title, project }, summary);
  return {
    result: {
      title,
      ...(project ? { project } : {}),
      steps: steps.length,
      tools: steps.map(s => s.envelope.tool),
      governing: summary.governing,
      ...(summary.maximum && { maximum_utilisation: summary.maximum }),
      markdown: markdown(list),
      html: html(list, title, summary.steps),
    },
    comparison: comparison(steps),
    method: 'Each result is checked, then written out. Checks: the input_hash is recomputed from the tool name and inputs; '
      + 'the review digest, when given, is recomputed from the result; the tool is run again on the same inputs and its result '
      + 'and warnings, including workflow steps, must match. Each step supplies its own governing criterion and verdicts. '
      + 'For comparisons the supplied values decide. The largest utilisation is shown separately. '
      + 'Nothing is calculated beyond that.',
    references: ['The method references of each step, listed in the report'],
    assumptions: [
      'The full HTML and Markdown show the inputs, results, warnings, references, assumptions and validity range of each step. Numbers are shown to six significant figures. Long reports print as a one-page summary.',
      'The utilisation count uses an inclusive limit of 1.0. Each source verdict retains its own criterion, including strict limits.',
      'Nothing is stored: the report exists only in this reply.',
    ],
    validity_range: [
      `1 to ${MAX_RESULTS} results of tools of this server release; a result from another release whose numbers differ is refused.`,
      'The review block is blank and Deckhand never fills it in. The report approves no design.',
    ],
    warnings: [],
  };
}

module.exports = {
  name: NAME,
  listTitle: 'Write report',
  title: 'One-page calculation report from earlier Deckhand results',
  description: 'Markdown and print-ready HTML report from earlier Deckhand results, with a blank '
    + 'review block. Each result is recomputed; an edited result is refused. Stores nothing.',
  inputSchema,
  crossCheck: () => null,
  compute,
  portedFrom: [],
  source: 'mcp-server/tools/write-report.js',
  links: {},
  get example() {
    return { title: 'Plate hole screen', results: [require('../data/write_report_example.json')] };
  },
  catalog: {
    label: { text: 'a written report of earlier results', intro: 'turn earlier results into a one-page calculation report' },
    page: {
      summary: 'One-page calculation report, as Markdown and as HTML ready to print to PDF, from the results of earlier '
        + 'Deckhand calls: the answer first, an inputs table with units, one section per step with method, references, '
        + 'results and warnings, the assumptions and validity range, and a blank review block. Each result is recomputed '
        + 'and an edited result is refused.',
      basis: 'The results and references of the tools called before it; it calculates nothing itself',
      example: 'Write a one-page report of the hole stress concentration result you just gave me, titled Plate hole screen.',
    },
  },
};
