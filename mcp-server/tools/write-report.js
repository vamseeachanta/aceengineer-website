'use strict';

// One-page calculation report from earlier Deckhand results (aceengineer-website #584, pilot P200).
// Each result is checked before it is reported: its input_hash must match its inputs, its review digest (when
// present) must match the result, and the same tool run again on the same inputs must give the same result.
// The report uses the recomputed warnings. Nothing is stored. The tool calculates nothing
// itself and calls no other server; the recomputation runs inside this one call.
const { RefusedInput } = require('./common');
const { validate } = require('../validate');
const { sha256Of, resultDigest } = require('../digest');
const { declaredUnit, WITHHELD_WARNING } = require('../unit-check');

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
// Declared flags a tool gives only when one of these optional inputs is supplied: without it no check was asked for.
const OPTIONAL_CHECK = { jtube_pull_in: ['allowable_bending_stress_mpa'] };
// Boolean decisions a tool returns without declaring them in its `verdicts`, by dotted result key, with the passing
// value. `verdicts` stays as it is: unit-check.js and code-values.js read it for top-level fields only. A null value is
// a check not made, so it is unresolved. Every Boolean in a tool example is classed here, in PASS_WHEN_TRUE or
// PASS_WHEN_FALSE, or in the test's list of Booleans that are not decisions (ranges, flags and topology properties),
// so a new one cannot be missed.
const DECISIONS = {
  generation_capacity_reliability: [{ field: 'n_plus_k.passes', pass: true }],
  critical_power_capacity_screen: [{ field: 'concurrently_maintainable', pass: true }],
  cooling_redundancy_screen: [{ field: 'concurrently_maintainable', pass: true }],
  power_path_availability: [{ field: 'meets_n_plus_k', pass: true }],
  fault_current_point_to_point: [{ field: 'rating_satisfied', pass: true }],
  tolerance_stackup_1d: [{ field: 'worst_case.within_spec', pass: true }],
  semisub_stability: [{ field: 'ballast.sufficient_with_one_unavailable', pass: true }],
  // The tool warns at GM <= 0. Passing this sign check alone cannot establish stability.
  slack_tank_free_surface: [{ field: 'gm_effective_positive', pass: true, failureOnly: true }],
  cad_feature_feasibility_check: [{ field: 'feasible', pass: true }],
  // True when the preload reaches the governing peak resistance. False alone does not accept the installation.
  spudcan_clay_crust_punch_through: [{ field: 'punch_through_flag', pass: false, failureOnly: true }],
  spudcan_punch_through: [{ field: 'punch_through_flag', pass: false }],
};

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
      title: 'Unchanged results in order',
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
 * Checks without verdicts, read from the typed source result before any display rounding. Each is failed, or open
 * (unresolved), with the reason shown beside it.
 */
function checksOf(name, result, inputs) {
  const out = [];
  const add = (key, value, state, reason = '') => out.push({ key, field: key.split('.').pop(), value, state, reason });
  if (name === 'fatigue_margin_screen') {
    if (result.margin_of_safety < 0) add('margin_of_safety', result.margin_of_safety, 'failed', 'negative fatigue margin');
    for (const field of ['first_cycle_yield_factor_of_safety', 'elastic_peak_yield_factor_of_safety']) {
      // Both factors are null when the optional yield strength was omitted.
      if (result[field] !== null && result[field] < 1) add(field, result[field], 'failed', 'yield factor below 1');
    }
  } else if (name === 'jtube_pull_in' && inputs.allowable_bending_stress_mpa !== undefined
    && result.peak_bending_stress_mpa === null) {
    add('peak_bending_stress_mpa', null, 'open', 'bending not evaluated against the supplied allowable');
  } else if (name === 'semisub_stability') {
    for (const field of ['gm_trans_m', 'gm_long_m']) {
      const gm = result.intact[field];
      if (gm <= 0) add(`intact.${field}`, gm, 'failed', 'non-positive intact GM');
    }
    result.flooded.forEach((row, index) => {
      if (row.equilibrium_heel_deg === null) add(`flooded[${index}].equilibrium_heel_deg`, null, 'open');
    });
  } else if (name === 'surface_pressure_masp' && result.shoe_broken_down === true) {
    // Recorded only when true: an unbroken shoe does not accept a surface pressure, which has no rating to compare with here.
    add('shoe_broken_down', true, 'failed', 'the mud weight is above the fracture gradient at the shoe');
  } else if (name === 'equipment_support_load_screen' && result.shortlist.length === 0) {
    add('shortlist', result.shortlist, 'failed', 'no compact W-shape in the searched catalogue carries the governing moment');
  } else if (name === 'cad_feature_feasibility_check' && result.not_checked.length) {
    add('not_checked', result.not_checked.join(', '), 'open');
  } else if (name === 'mudmat_vhm_capacity') {
    if (result.governing_check.startsWith('overturning')) add('governing_check', result.governing_check, 'failed');
    if (result.bearing_utilisation === null) add('bearing_utilisation', null, 'open');
  }
  return out;
}

/**
 * Read a registered tool, the flattened leaves of its recomputed result and its checked envelope.
 * A failureOnly decision with no adverse finding is listed as information and supplies no pass.
 * Every pass/fail flag of one step: the flags its tool declares in tool.verdicts, wherever the result holds them
 * (with code_values they sit in with_our_values and with_supplied_values.verdicts), any other text field named
 * pass_fail, verdict or overall, the Boolean decisions in DECISIONS and the checks of checksOf(). `declared` lists the
 * declared fields the result does not hold. A factor of safety of 1 or more counts as passed but is not listed.
 */
function flagsOf(tool, flat, envelope) {
  const declared = new Map((tool.verdicts || []).map(v => [v.field, v]));
  const decisions = new Map((DECISIONS[tool.name] || []).map(d => [d.field, d]));
  const byKey = new Map(flat);
  const found = [];
  for (const [key, value] of flat) {
    const field = key.split('.').pop();
    const listed = key.match(/^(.*?)\.?verdicts\[\d+\]\.field$/);
    if (listed && declared.has(value)) {
      const v = declared.get(value);
      const held = byKey.get(key.replace(/field$/, 'value'));
      // Shown as with_supplied_values.<field>, the name the verdict has beside its value.
      found.push({ key: listed[1] ? `${listed[1]}.${value}` : value, field: value, value: held, state: flagState(held, v.pass, v.fail), pass: v.pass });
    } else if (declared.has(field) && !/verdicts\[\d+\]\.value$/.test(key)) {
      const v = declared.get(field);
      found.push({ key, field, value, state: flagState(value, v.pass, v.fail), pass: v.pass });
    } else if (typeof value === 'string' && VERDICT.test(field) && !/verdicts\[\d+\]\.value$/.test(key)) {
      found.push({ key, field, value, state: /^pass$/i.test(value) ? 'passed' : flagState(value, 'PASS') });
    } else if (typeof value === 'string' && STATUS.test(field)
      && (STATUS_PASS.test(value) || STATUS_FAIL.test(value) || STATUS_OPEN.test(value))) {
      found.push({ key, field, value, state: STATUS_PASS.test(value) ? 'passed' : STATUS_FAIL.test(value) ? 'failed' : 'open' });
    } else if (decisions.has(key) && (typeof value === 'boolean' || value === null)) {
      const { pass, failureOnly } = decisions.get(key);
      const favourable = failureOnly ? 'info' : 'passed';
      const state = value === null ? 'open' : value === pass ? favourable : 'failed';
      found.push({ key, field, value, pass, state, reason: value === null ? 'check not made' : '' });
    } else if (typeof value === 'boolean' && (PASS_WHEN_TRUE.has(field) || PASS_WHEN_FALSE.has(field))) {
      const pass = PASS_WHEN_TRUE.has(field);
      found.push({ key, field, value, pass, state: value === pass ? 'passed' : 'failed' });
    } else if (typeof value === 'number' && FACTOR_OF_SAFETY.test(field)) {
      found.push({ key, field, value, pass: '1.0 or more', state: value >= 1 ? 'passed' : 'failed', quiet: value >= 1 });
    }
  }
  // A check of checksOf() replaces a generic flag on the same field, so that it is listed once, with its reason.
  const checks = checksOf(tool.name, envelope.result, envelope.inputs);
  const all = [...found.filter(f => !checks.some(c => c.key === f.key)), ...checks];
  const missing = [...declared.keys()].filter(field => !all.some(f => f.field === field));
  return { found: all, missing, declares: declared.size > 0 };
}

const passText = pass => (pass === undefined ? '' : `; it passes at ${shownValue(pass)}`);
const reasonText = reason => (reason ? ` (${reason})` : '');

/**
 * Takes the steps returned by checked(), with finite results recomputed by the server.
 * A pass needs a passing decision, factor of safety or utilisation and no failed or unresolved checks.
 * List failed flags first, then the governing utilisation, the overall line and the flags per step.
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
    const { found, missing, declares } = flagsOf(tool, flat, envelope);
    for (const f of found) flags.push({ step: i + 1, tool: envelope.tool, ...f });
    // A declared flag can need an optional input; the step is not established only when it reports none of its flags
    // and no utilisation (mudmat_vhm_capacity without resistance factors), and was asked for the check its flag needs
    // (jtube_pull_in gives bending_pass_fail only with allowable_bending_stress_mpa).
    const unasked = (OPTIONAL_CHECK[envelope.tool] || []).some(input => envelope.inputs[input] === undefined);
    if (!utilised && !found.some(f => f.state !== 'info')) {
      const step = `step ${i + 1} (${envelope.tool})`;
      if (declares && !unasked) notEstablished.push(`${step} reports none of its pass/fail flags (${missing.join(', ')}) for these inputs`);
      else unchecked.push(step);
    }
  });
  const failed = flags.filter(f => f.state === 'failed');
  const passed = flags.filter(f => f.state === 'passed');
  for (const f of flags.filter(f => f.state === 'withheld')) {
    notEstablished.push(`step ${f.step} (${f.tool}) ${f.key} = ${shownFlag(f.value)}, a verdict withheld until the units are confirmed`);
  }
  for (const f of flags.filter(f => f.state === 'open')) {
    notEstablished.push(`step ${f.step} (${f.tool}) ${f.key} = ${shownFlag(f.value)}${f.reason
      ? ` (${f.reason}), unresolved` : `, neither a pass nor a fail${passText(f.pass)}`}`);
  }
  const over = utilisations.filter(u => u.value > 1);
  const top = utilisations.reduce((best, u) => (best && best.value >= u.value ? best : u), null);
  // A workflow (pipeline_wall_check) gives its own overall verdict: no demand-within-capacity statement beside it.
  const workflow = flags.some(f => f.key === 'overall');

  const lines = failed.map(f => `FAILED: step ${f.step} (${f.tool}): ${f.key} = ${shownFlag(f.value)}${reasonText(f.reason)}${passText(f.pass)}.`);
  if (top) {
    lines.push(`Governing check: ${top.field} = ${g6(top.value)}${top.check ? ` (${top.check})` : ''} in step ${top.step} (${top.tool}), the highest of `
      + `${utilisations.length} utilisation${utilisations.length === 1 ? '' : 's'} reported.`);
  }
  const unresolved = ' So at least one check failed or remains unresolved, and no all-clear is given.';
  let verdict = 'none';
  if (failed.length || over.length) {
    verdict = 'not met';
    const parts = [];
    if (failed.length) parts.push(`${failed.length} pass/fail flag(s) failed, listed first`);
    if (over.length) parts.push(`${over.length} reported utilisation(s) exceed 1.0 (demand above capacity as each step defines it)`);
    lines.push(`Overall: not met. ${parts.join('; ')}.${failed.length || notEstablished.length ? unresolved : ''}`);
  } else if (notEstablished.length) {
    verdict = 'not established';
    lines.push(`Overall: not established. No reported utilisation exceeds 1.0 and no flag failed, but ${notEstablished.join('; ')}.${unresolved}`);
  } else if (top || passed.length) {
    verdict = 'met';
    // Only a utilisation compares a demand with a capacity: a flags-only pass makes no such statement.
    const within = top && !workflow ? ' (demand within capacity for those comparisons only).' : '.';
    // A factor of safety of 1.0 or more is not listed per step, so the line names it instead of a flag.
    const text = [top && 'every reported utilisation is at or below 1.0',
      passed.some(f => !f.quiet) && 'every pass/fail flag passed',
      passed.some(f => f.quiet) && 'every reported factor of safety is 1.0 or more'].filter(Boolean).join(' and ');
    // No "Overall:" prefix on a passing answer: the statement covers the reported comparisons only (main, #754).
    lines.push(`${text[0].toUpperCase()}${text.slice(1)}${within}`);
  }
  for (const f of flags.filter(f => !f.quiet)) {
    lines.push(`Step ${f.step} (${f.tool}): ${f.key} = ${shownFlag(f.value)}${reasonText(f.reason)}.`);
  }
  if (steps.some(({ envelope }) => envelope.warnings.includes(WITHHELD_WARNING))) lines.push(WITHHELD_WARNING);
  if (verdict === 'none') {
    lines.push('No step reports a utilisation or a pass/fail verdict: the results are listed per step and no overall verdict is given.');
  } else if (unchecked.length) {
    lines.push(`No utilisation or pass/fail verdict in ${unchecked.join(', ')}: those results are listed without a verdict.`);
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
    const r = envelope.result;
    if (envelope.tool === 'spudcan_clay_crust_punch_through') {
      h3(r.peak_load_6_05_kn === null ? 'Peak load for N = 6.34 only' : 'Peak loads for N = 6.34 and N = 6.05');
      ul([`spread_ratio: ${shownValue(r.spread_ratio)}`]);
    } else if (envelope.tool === 'line_pressure_drop') {
      h3(r.regime === 'laminar' ? 'Laminar: f = 64/Re with no independent check' : 'Friction factors from Swamee-Jain and Colebrook-White');
      ul([`swamee_jain_spread_percent: ${shownValue(r.swamee_jain_spread_percent)}`]);
    } else {
      const spread = leaves(r).filter(([key]) => SPREAD.test(key));
      if (spread.length) {
        h3('Spread between codes');
        ul(spread.map(([key, value]) => `${key}: ${shownValue(value)}`));
      }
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

/** One to eight unchanged step results, optional title and project strings and an optional include_html Boolean. */
function compute(args) {
  const invalid = validate(inputSchema, args);
  if (invalid) throw new RefusedInput(invalid);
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
      + 'declares, any field named pass_fail, verdict or overall, and Boolean decisions such as N+k, rating and specification checks. '
      + 'The answer also flags negative fatigue margins, yield factors below one, requested J-tube bending checks without a stress, '
      + 'empty support beam shortlists, non-positive intact semisub GM, unsolved flooded equilibria, mudmat overturning or missing '
      + 'bearing utilisation, unchecked CAD features, shoe_broken_down in surface_pressure_masp and spudcan punch-through flags. '
      + 'Positive effective GM after the slack-tank correction and a false clay-crust punch-through flag give no pass. '
      + 'The governing check is the highest numeric result field named utilisation or unity_check over all steps, with the check '
      + 'its row names. A pass requires a passing flag, factor of safety or utilisation, no utilisation above 1.0 and no failed '
      + 'or unresolved check. Without a comparison or decision the report gives no overall verdict. '
      + 'Workflow steps retain their own assumptions and validity ranges. Nothing is calculated beyond that.',
    references: ['The method references of each step, listed in the report'],
    assumptions: [
      'The report shows the inputs, results, warnings, references, assumptions and validity range of each step as the tool returned them; numbers are shown to six significant figures.',
      'The overall line uses the utilisations, compared with 1.0, and the pass/fail flags of each step; any other acceptance criterion is for the reviewer.',
      'A statement that demand is within capacity applies only to the reported utilisations. It is omitted for a workflow or when the answer lists a failed or unresolved check. Review each step for other limitations and warnings.',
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
  // Keep the tools/list entry within its per-tool limit.
  listDescription: 'Markdown, failed flags first; HTML on request. Each result is recomputed; an edited result is refused. '
    + 'Stores nothing.',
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
