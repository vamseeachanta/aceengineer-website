'use strict';

// One-page calculation report from earlier Deckhand results (aceengineer-website #584, pilot P200).
// Each result is checked before it is reported: its input_hash must match its inputs, its review digest (when
// present) must match the result, and the same tool run again on the same inputs must give the same result and
// warnings. An edited number therefore cannot reach the report. Nothing is stored. The tool calculates nothing
// itself and calls no other server; the recomputation runs inside this one call.
const { RefusedInput } = require('./common');
const { sha256Of, resultDigest } = require('../digest');
const { declaredUnit } = require('../unit-check');

const NAME = 'write_report';
const NOTICE = 'Screening result. Verify with a qualified engineer before use.';
const MAX_RESULTS = 8;
const FEEDBACK = 'Send feedback or ideas for Deckhand through the idea form on https://www.aceengineer.com/mcp/ '
  + 'or as an issue at https://github.com/vamseeachanta/aceengineer-website/issues. Every idea gets a reply.';
const UTILISATION = /(^|_)(utili[sz]ation|unity_check)(_|$)/;
// A workflow's own verdict field is `overall` (pipeline_wall_check).
const VERDICT = /(^|_)(pass_fail|verdict)$|^overall$/;
const SPREAD = /spread/;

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

/** The given result, checked against its hash, its digest and a recomputation; returns the source tool. */
function checked(given, i) {
  const where = `results.${i}`;
  if (given.tool === NAME) throw new RefusedInput(`${where}: a write_report result cannot be a step; give the step results themselves`);
  const { TOOLS, calculate } = server();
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
  if (!fresh || sha256Of(fresh.result) !== sha256Of(given.result)
    || sha256Of(fresh.warnings) !== sha256Of(given.warnings === undefined ? [] : given.warnings)) {
    throw new RefusedInput(`${where}: the result of ${given.tool} does not match a recomputation from its inputs; `
      + 'give the result unchanged, or call the tool again');
  }
  return { tool, envelope: fresh };
}

/**
 * The failing value of a declared verdict: the declared `fail`; else the opposite of a true/false `pass`; else the
 * text 'FAIL' or 'fail' for a text `pass`. Any other value (CHECK_UNITS from the unit check, 'escalate') is not a
 * failure.
 */
function isFailing(v, value) {
  if (v.fail !== undefined) return value === v.fail;
  if (typeof v.pass === 'boolean') return value === !v.pass;
  return value === 'FAIL' || value === 'fail';
}

/**
 * The verdicts a step's tool declares (tool.verdicts), read from its result: 'pass' when the value is the passing
 * one, 'fail' when it is the failing one (isFailing), else 'open': null or missing (not established or withheld),
 * or a value that is neither pass nor fail (CHECK_UNITS, 'escalate').
 */
function declaredVerdicts(steps) {
  const out = [];
  steps.forEach(({ tool, envelope }, i) => {
    const result = envelope.result || {};
    for (const v of tool.verdicts || []) {
      if (!Object.hasOwn(result, v.field)) continue;
      const value = result[v.field];
      let state;
      if (value === v.pass) state = 'pass';
      else if (isFailing(v, value)) state = 'fail';
      else state = 'open';
      const failed = Array.isArray(result.failed_checks) && result.failed_checks.length ? result.failed_checks : null;
      out.push({ step: i + 1, tool: envelope.tool, field: v.field, value, state, failed });
    }
  });
  return out;
}

/** The governing check: the highest utilisation over all steps, and every pass/fail verdict. */
function answer(steps) {
  const utilisations = [];
  const verdicts = [];
  const declared = declaredVerdicts(steps);
  steps.forEach(({ envelope }, i) => {
    const flat = leaves(envelope.result);
    const byKey = new Map(flat);
    // The check a utilisation belongs to, where its row names one (the checks rows of a workflow).
    const checkOf = key => {
      const parent = key.includes('.') ? key.slice(0, key.lastIndexOf('.')) : '';
      const name = byKey.get(parent ? `${parent}.check` : 'check');
      return typeof name === 'string' ? name : null;
    };
    for (const [key, value] of flat) {
      const field = key.split('.').pop();
      if (typeof value === 'number' && UTILISATION.test(field)) {
        utilisations.push({ step: i + 1, tool: envelope.tool, field: key, value, check: checkOf(key) });
      }
      if (typeof value === 'string' && VERDICT.test(field)) verdicts.push({ step: i + 1, tool: envelope.tool, field: key, value });
    }
  });
  const top = utilisations.reduce((best, u) => (best && best.value >= u.value ? best : u), null);
  const lines = [];
  // A strict workflow limit may fail at equality, or a unit check may withhold a verdict.
  const workflow = verdicts.some(v => v.field === 'overall');
  // A tool's own verdict outranks its utilisations: a check without a utilisation (sliding, overturning) can fail,
  // and a check that is not established withholds the pass.
  const failing = declared.filter(v => v.state === 'fail');
  const open = declared.filter(v => v.state === 'open');
  const named = v => `${v.field} = ${shownValue(v.value)} in step ${v.step} (${v.tool})`
    + `${v.failed ? `, failed checks: ${v.failed.join(', ')}` : ''}`;
  if (top) {
    lines.push(`Governing check: ${top.field} = ${g6(top.value)}${top.check ? ` (${top.check})` : ''} in step ${top.step} (${top.tool}), the highest of `
      + `${utilisations.length} utilisation${utilisations.length === 1 ? '' : 's'} reported.`);
  }
  if (!workflow && top && top.value > 1) {
    lines.push(`Overall: ${utilisations.filter(u => u.value > 1).length} reported utilisation(s) exceed 1.0 (demand above capacity as each step defines it).`);
  }
  if (!workflow && failing.length) {
    lines.push(`Overall: not within limits: ${failing.map(named).join('; ')}.`);
  } else if (!workflow && open.length) {
    lines.push(`Overall: no overall pass is given: ${open.map(named).join('; ')} (not established).`);
  } else if (!workflow && top && top.value <= 1) {
    lines.push('Overall: every reported utilisation is at or below 1.0 (demand within capacity as each step defines it).');
  }
  for (const v of verdicts) lines.push(`Step ${v.step} (${v.tool}): ${v.field} = ${v.value}.`);
  const shown = new Set(verdicts.map(v => `${v.step} ${v.field}`));
  for (const v of declared) {
    if (!shown.has(`${v.step} ${v.field}`)) lines.push(`Step ${v.step} (${v.tool}): ${v.field} = ${shownValue(v.value)}.`);
  }
  if (!lines.length) {
    lines.push('No step reports a utilisation or a pass/fail verdict: the results are listed per step and no overall verdict is given.');
  }
  return {
    lines,
    governing: top ? { step: top.step, tool: top.tool, field: top.field, utilisation: top.value } : null,
  };
}

// The report as blocks, written out once as Markdown and once as HTML.
function blocks(args, steps, summary) {
  const out = [];
  const h1 = text => out.push({ h: 1, text });
  const h2 = text => out.push({ h: 2, text });
  const h3 = text => out.push({ h: 3, text });
  const p = text => out.push({ p: text });
  const ul = items => out.push({ ul: items });
  const table = (head, rows) => out.push({ head, rows });

  h1(args.title || 'Deckhand calculation report');
  const meta = [];
  if (args.project) meta.push(`Project: ${args.project}`);
  meta.push(`Steps: ${steps.length}. Built by write_report from Deckhand results checked against their input hashes and recomputed.`);
  p(meta.join('. '));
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

  steps.forEach(({ tool, envelope }, i) => {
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
    table(['Result', 'Value'], leaves(envelope.result).map(([key, value]) =>
      [key, key.endsWith('required_wall_thickness_m') ? String(value) : shownValue(value)]));
    const spread = leaves(envelope.result).filter(([key]) => SPREAD.test(key));
    if (spread.length) {
      h3('Spread between codes');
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

function markdown(list) {
  return `${list.map(b => {
    if (b.h) return `${'#'.repeat(b.h)} ${b.text}`;
    if (b.p) return b.p;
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
  + 'td:nth-child(3){font-variant-numeric:tabular-nums}@media print{body{margin:0;max-width:none}h2{break-after:avoid}}';

function html(list, title) {
  const body = list.map(b => {
    if (b.h) return `<h${b.h}>${inline(b.text)}</h${b.h}>`;
    if (b.p) return `<p>${inline(b.p)}</p>`;
    if (b.ul) return `<ul>${b.ul.map(item => `<li>${inline(item)}</li>`).join('')}</ul>`;
    return `<table><thead><tr>${b.head.map(c => `<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>`
      + `${b.rows.map(r => `<tr>${r.map(c => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  }).join('\n');
  return `<!DOCTYPE html>\n<html lang="en"><head><meta charset="utf-8"><title>${esc(title)}</title>`
    + `<style>${STYLE}</style></head><body>\n${body}\n</body></html>\n`;
}

/** The values-as-read line of unit-check.js, for the numbers inside the step results; inputs carry their tool's unit. */
function comparison(args) {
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
  const { TOOLS } = server();
  for (const given of args.results) {
    const tool = TOOLS.find(t => t.name === given.tool);
    const props = (tool && tool.inputSchema.properties) || {};
    walk(given, 'results', path => {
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

function compute(args) {
  const steps = args.results.map(checked);
  const summary = answer(steps);
  const list = blocks(args, steps, summary);
  const title = args.title || 'Deckhand calculation report';
  return {
    result: {
      title,
      ...(args.project ? { project: args.project } : {}),
      steps: steps.length,
      tools: steps.map(s => s.envelope.tool),
      governing: summary.governing,
      markdown: markdown(list),
      html: html(list, title),
    },
    method: 'Each result is checked, then written out. Checks: the input_hash is recomputed from the tool name and inputs; '
      + 'the review digest, when given, is recomputed from the result; the tool is run again on the same inputs and its result '
      + 'and warnings must be identical. The governing check is the highest numeric result field named utilisation or '
      + 'unity_check over all steps, with the check its row names; pass/fail verdict fields and a workflow\'s overall verdict are '
      + 'listed as given. A workflow result also brings the assumptions and validity range of each tool it ran. '
      + 'Nothing is calculated beyond that.',
    references: ['The method references of each step, listed in the report'],
    assumptions: [
      'The report shows the inputs, results, warnings, references, assumptions and validity range of each step as the tool returned them; numbers are shown to six significant figures.',
      'The overall line compares utilisations with 1.0 only; any other acceptance criterion is for the reviewer.',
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
  comparison,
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
