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
// Flags that a tool returns without declaring them in tool.verdicts (simulated test, 31 Dec 2026). A status text reads as
// a verdict only for these values; others (computed, established, sized, ...) describe the result and are not verdicts.
// status, velocity_check_status and status_forward / status_aft (tug_push_alongside) all name a status field.
const STATUS = /(^|_)status(_|$)/;
const STATUS_PASS = /^(pass|within|within limit)$/i;
const STATUS_FAIL = /fail|exceed/i;
const STATUS_OPEN = /^not established$/i;
const PASS_WHEN_TRUE = new Set(['passes', 'rating_satisfied', 'meets_n_plus_k', 'feasible', 'within_spec',
  'sufficient_with_one_unavailable', 'gm_effective_positive', 'declared_redundancy_met']);
const PASS_WHEN_FALSE = new Set(['punch_through_flag']);
const FACTOR_OF_SAFETY = /(^|_)factor_of_safety$/;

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
    include_html: { type: 'boolean', title: 'Add HTML', description: 'Default false: Markdown only' },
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
  const again = calculate({ name: given.tool, arguments: given.inputs }, {});
  const fresh = again.state === 'ok' ? again.result.structuredContent : null;
  // The digest covers the warnings too: it may also be that of the sent envelope with the recomputed warnings in place.
  if (given.review && given.review.digest !== undefined && given.review.digest !== resultDigest(given)
    && !(fresh && given.review.digest === resultDigest({ ...given, warnings: fresh.warnings }))) {
    throw new RefusedInput(`${where}: the review digest does not match the result of ${given.tool}; give the result unchanged`);
  }
  if (!fresh || sha256Of(fresh.result) !== sha256Of(given.result)) {
    throw new RefusedInput(`${where}: the result of ${given.tool} does not match a recomputation from its inputs; `
      + 'give the result unchanged, or call the tool again');
  }
  // Warnings are not part of the result: a result sent without them, or with other ones, keeps those of the recomputation.
  const replaced = sha256Of(fresh.warnings) !== sha256Of(given.warnings === undefined ? [] : given.warnings);
  return { tool, envelope: fresh, warnings: replaced ? (given.warnings === undefined ? 'left out' : 'changed') : null };
}

const CHECK_UNITS = 'CHECK_UNITS';
const shownFlag = value => (value === undefined ? 'not reported' : shownValue(value));

/** passed, failed, withheld (a unit in doubt) or open (another value, such as escalate) for one flag value. */
function flagState(value, pass, fail) {
  if (value === pass) return 'passed';
  if (value === null || value === CHECK_UNITS) return 'withheld';
  if (fail !== undefined && value === fail) return 'failed';
  if (typeof pass === 'boolean' && typeof value === 'boolean') return 'failed';
  if (typeof value === 'string' && /fail|exceed/i.test(value)) return 'failed';
  return 'open';
}

/**
 * Every pass/fail flag of one step: the flags its tool declares in tool.verdicts, wherever the result holds them
 * (with code_values they sit in with_our_values and with_supplied_values.verdicts), and any other text field named
 * pass_fail, verdict or overall. `declared` lists the declared fields the result does not hold.
 */
function flagsOf(tool, flat) {
  const declared = new Map((tool.verdicts || []).map(v => [v.field, v]));
  const byKey = new Map(flat);
  const found = [];
  for (const [key, value] of flat) {
    const field = key.split('.').pop();
    const listed = key.match(/^(.*verdicts\[\d+\])\.field$/);
    if (listed && declared.has(value)) {
      const v = declared.get(value);
      const held = byKey.get(`${listed[1]}.value`);
      found.push({ key: `${listed[1]}.value`, field: value, value: held, state: flagState(held, v.pass, v.fail), pass: v.pass });
    } else if (declared.has(field) && !/verdicts\[\d+\]\.value$/.test(key)) {
      const v = declared.get(field);
      found.push({ key, field, value, state: flagState(value, v.pass, v.fail), pass: v.pass });
    } else if (typeof value === 'string' && VERDICT.test(field) && !/verdicts\[\d+\]\.value$/.test(key)) {
      found.push({ key, field, value, state: /^pass$/i.test(value) ? 'passed' : flagState(value, 'PASS') });
    } else if (typeof value === 'string' && STATUS.test(field)
      && (STATUS_PASS.test(value) || STATUS_FAIL.test(value) || STATUS_OPEN.test(value))) {
      found.push({ key, field, value, state: STATUS_PASS.test(value) ? 'passed' : STATUS_FAIL.test(value) ? 'failed' : 'open' });
    } else if (typeof value === 'boolean' && (PASS_WHEN_TRUE.has(field) || PASS_WHEN_FALSE.has(field))) {
      const pass = PASS_WHEN_TRUE.has(field);
      found.push({ key, field, value, pass, state: value === pass ? 'passed' : 'failed' });
    } else if (typeof value === 'number' && FACTOR_OF_SAFETY.test(field)) {
      found.push({ key, field, value, pass: '1.0 or more', state: value >= 1 ? 'passed' : 'failed' });
    }
  }
  const missing = [...declared.keys()].filter(field => !found.some(f => f.field === field));
  return { found, missing, declares: declared.size > 0 };
}

const passText = pass => (pass === undefined ? '' : `; it passes at ${shownValue(pass)}`);

/**
 * The answer: each failed flag first, then the governing utilisation, then the overall line. The all-clear is given
 * only when no utilisation exceeds 1.0, no flag failed and every flag could be read; otherwise the overall line says
 * what failed or what is not established.
 */
function answer(steps) {
  const utilisations = [];
  const flags = [];
  const notEstablished = [];
  const unchecked = [];
  steps.forEach(({ tool, envelope }, i) => {
    const flat = leaves(envelope.result);
    const byKey = new Map(flat);
    // The check a utilisation belongs to, where its row names one (the checks rows of a workflow).
    const checkOf = key => {
      const parent = key.includes('.') ? key.slice(0, key.lastIndexOf('.')) : '';
      const name = byKey.get(parent ? `${parent}.check` : 'check');
      return typeof name === 'string' ? name : null;
    };
    let utilised = 0;
    for (const [key, value] of flat) {
      const field = key.split('.').pop();
      if (typeof value === 'number' && UTILISATION.test(field)) {
        utilised += 1;
        utilisations.push({ step: i + 1, tool: envelope.tool, field: key, value, check: checkOf(key) });
      }
    }
    const { found, missing, declares } = flagsOf(tool, flat);
    for (const f of found) flags.push({ step: i + 1, tool: envelope.tool, ...f });
    // A declared flag can need an optional input; the step is not established only when it reports none of its flags.
    if (declares && !found.length) {
      notEstablished.push(`step ${i + 1} (${envelope.tool}) reports none of its pass/fail flags (${missing.join(', ')}) for these inputs`);
    }
    if (!utilised && !found.length && !declares) unchecked.push(`step ${i + 1} (${envelope.tool})`);
  });
  const failed = flags.filter(f => f.state === 'failed');
  for (const f of flags.filter(f => f.state === 'withheld')) {
    notEstablished.push(`step ${f.step} (${f.tool}) ${f.key} = ${shownFlag(f.value)}, a verdict withheld until the units are confirmed`);
  }
  for (const f of flags.filter(f => f.state === 'open')) {
    notEstablished.push(`step ${f.step} (${f.tool}) ${f.key} = ${shownFlag(f.value)}, neither a pass nor a fail${passText(f.pass)}`);
  }
  const over = utilisations.filter(u => u.value > 1);
  const top = utilisations.reduce((best, u) => (best && best.value >= u.value ? best : u), null);

  const lines = failed.map(f => `FAILED: step ${f.step} (${f.tool}): ${f.key} = ${shownFlag(f.value)}${passText(f.pass)}.`);
  if (top) {
    lines.push(`Governing check: ${top.field} = ${g6(top.value)}${top.check ? ` (${top.check})` : ''} in step ${top.step} (${top.tool}), the highest of `
      + `${utilisations.length} utilisation${utilisations.length === 1 ? '' : 's'} reported.`);
  }
  let verdict = 'none';
  if (failed.length || over.length) {
    verdict = 'not met';
    const parts = [];
    if (failed.length) parts.push(`${failed.length} pass/fail flag(s) failed, listed first`);
    if (over.length) parts.push(`${over.length} reported utilisation(s) exceed 1.0 (demand above capacity as each step defines it)`);
    lines.push(`Overall: not met. ${parts.join('; ')}.`);
  } else if (notEstablished.length) {
    verdict = 'not established';
    lines.push(`Overall: not established. No reported utilisation exceeds 1.0 and no flag failed, but ${notEstablished.join('; ')}.`);
  } else if (top || flags.length) {
    verdict = 'met';
    const said = [top && 'every reported utilisation is at or below 1.0', flags.length && 'every pass/fail flag passed'].filter(Boolean);
    lines.push(`Overall: ${said.join(' and ')} (demand within capacity as each step defines it).`);
  }
  for (const f of flags.filter(f => f.state === 'passed')) lines.push(`Step ${f.step} (${f.tool}): ${f.key} = ${shownFlag(f.value)}.`);
  if (verdict === 'none') {
    lines.push('No step reports a utilisation or a pass/fail verdict: the results are listed per step and no overall verdict is given.');
  } else if (unchecked.length) {
    lines.push(`No utilisation or pass/fail flag in ${unchecked.join(', ')}: those results are listed without a verdict.`);
  }
  const row = f => ({ step: f.step, tool: f.tool, field: f.key, value: f.value === undefined ? null : f.value });
  return {
    lines,
    verdict,
    failed: failed.map(row),
    not_established: notEstablished,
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
  const resent = steps.map((s, i) => s.warnings && `Step ${i + 1} (${s.envelope.tool}) was sent with its warnings ${s.warnings}; `
    + 'the result matched the recomputation, and the warnings of the recomputation are used.').filter(Boolean);
  ul([...summary.lines, ...resent]);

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
    if (steps[i].warnings) p(`Warnings of the recomputation (the warnings sent were ${steps[i].warnings}).`);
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
      verdict: summary.verdict,
      failed_flags: summary.failed,
      not_established: summary.not_established,
      governing: summary.governing,
      markdown: markdown(list),
      ...(args.include_html ? { html: html(list, title) } : {}),
    },
    method: 'Each result is checked, then written out. Checks: the input_hash is recomputed from the tool name and inputs; '
      + 'the review digest, when given, is recomputed from the result; the tool is run again on the same inputs and its result '
      + 'must be identical; the warnings are those of the recomputation. Failed pass/fail flags come first: the flags each tool '
      + 'declares, and any field named pass_fail, verdict or overall. The governing check is the highest numeric result field named '
      + 'utilisation or unity_check over all steps, with the check its row names. The overall line is met only when no utilisation '
      + 'exceeds 1.0, no flag failed and every flag was read; otherwise it is not met or not established. A workflow result also brings the assumptions and validity range of each tool it ran. '
      + 'Nothing is calculated beyond that.',
    references: ['The method references of each step, listed in the report'],
    assumptions: [
      'The report shows the inputs, results, warnings, references, assumptions and validity range of each step as the tool returned them; numbers are shown to six significant figures.',
      'The overall line uses the utilisations, compared with 1.0, and the pass/fail flags of each step; any other acceptance criterion is for the reviewer.',
      'Nothing is stored: the report exists only in this reply.',
    ],
    validity_range: [
      `1 to ${MAX_RESULTS} results of tools of this server release; a result from another release whose numbers differ is refused.`,
      'The review block is blank and Deckhand never fills it in. The report approves no design.',
    ],
    warnings: steps.flatMap((s, i) => (s.warnings ? [`Step ${i + 1} (${s.envelope.tool}): warnings sent ${s.warnings}; `
      + 'the result matched its recomputation, so the report uses the warnings of the recomputation.'] : [])),
  };
}

/** The reply text of a report is its Markdown, not the envelope as JSON: the envelope repeats every step result. */
function replyText(envelope) {
  const { result } = envelope;
  return `${result.markdown}\n---\nverdict: ${result.verdict}; input_hash ${envelope.input_hash}. `
    + `The structured result holds the same report${result.html ? ' and its HTML' : ''}.\n${envelope.sensitivity}\n`;
}

module.exports = {
  name: NAME,
  listTitle: 'Write report',
  title: 'One-page calculation report from earlier Deckhand results',
  description: 'Markdown report from earlier Deckhand results, failed flags first, blank review block; HTML only with '
    + 'include_html true (from 31 Dec 2026). Each result is recomputed; an edited result is refused. Stores nothing.',
  inputSchema,
  crossCheck: () => null,
  comparison,
  compute,
  replyText,
  portedFrom: [],
  source: 'mcp-server/tools/write-report.js',
  links: {},
  get example() {
    return { title: 'Plate hole screen', results: [require('../data/write_report_example.json')] };
  },
  catalog: {
    label: { text: 'a written report of earlier results', intro: 'turn earlier results into a one-page calculation report' },
    page: {
      summary: 'One-page calculation report, as Markdown, and on request as HTML ready to print to PDF, from the results of earlier '
        + 'Deckhand calls: the answer first, with any failed pass/fail flag at its head, an inputs table with units, one section per step with method, references, '
        + 'results and warnings, the assumptions and validity range, and a blank review block. Each result is recomputed '
        + 'and an edited result is refused.',
      basis: 'The results and references of the tools called before it; it calculates nothing itself',
      example: 'Write a one-page report of the hole stress concentration result you just gave me, titled Plate hole screen.',
    },
  },
};
