'use strict';

// What page 1 marks for the reader's attention, on the input side and the result side.
// Every rule below reads only what the tool itself declares or returns:
//
// Inputs
// - Missing: an optional input that was not supplied and has no stated default.
//   Inputs described as conditional ("... only", "For ...", "Omit ...") are not
//   missing when absent.
// - Assumed: an optional input that was not supplied and whose description states
//   a default ("Default 0", "default 1025"); the tool used that default.
// - Unusual: a value outside the tool's ordinary range (its unit checks), a value
//   near either end of that range or near a tool limit (input schema minimum or
//   maximum), or a size or strength that is not in the catalogue (report-catalogues.js).
//   "Near" is a choice of this report, not a code rule: the outer NEAR_FRACTION of
//   the range, measured on a log scale when the range spans a factor of ten or more.
//   Tool limits use half that fraction. Zero is never marked, and a tool minimum of
//   zero is not an edge to approach, as zero is an ordinary entry there.
//
// Results
// - Limit exceeded or verdict withheld, from the saved verdict.
// - Small margin: the governing result uses SMALL_MARGIN_RATIO or more of its
//   limit and passes. The ratio is a choice of this report, not a code rule.
// - Old code edition: the tool states that a later edition exists and was not
//   checked, or that the edition was not established.
// - Warnings from the tool and values supplied by the user.
const labels = require('./report-labels');

const NEAR_FRACTION = 0.1;

// Optional inputs that a tool does not use for the case given, so their absence is not marked.
const CONDITIONAL_INPUTS = {
  mudmat_bearing_capacity: i => (i.condition === 'undrained'
    ? ['friction_angle_deg', 'effective_cohesion_kpa', 'interface_friction_angle_deg'] : ['undrained_shear_strength_kpa']),
  corrosion_capacity: i => (i.pipe_temperature_c <= 50 ? ['smts_reduction_psi'] : []),
};

function markWord(reason) {
  if (/^(?:below|above) /.test(reason)) return 'Outside range';
  if (/^at the tool limit/.test(reason)) return 'At limit';
  return 'Near edge';
}
const SMALL_MARGIN_RATIO = 0.9;
const CONDITIONAL = /\bonly\b|^For |^Omit|^Needs basis|^Required for/i;

function defaultOf(description) {
  if (!description || /no default/i.test(description)) return null;
  const found = /(?:^|[\s,.(])default (-?[\d.]+(?:e-?\d+)?|[A-Za-z_]+)/i.exec(description);
  if (!found) return null;
  const token = found[1].replace(/\.$/, '');
  const value = Number(token);
  return { value: Number.isFinite(value) ? value : token, unit: (/\[([^\]]+)\]/.exec(description) || [])[1] || '' };
}

/** Position of value in [low, high]: 0 at low, 1 at high; log scale for a wide range. */
function position(value, low, high) {
  if (low > 0 && high / low >= 10 && value > 0) return Math.log(value / low) / Math.log(high / low);
  return (value - low) / (high - low);
}

function rangeMark(value, low, high, what) {
  if (!Number.isFinite(value) || !Number.isFinite(low) || !Number.isFinite(high) || high <= low) return null;
  if (value === 0) return null; // zero is zero in every unit (unit-check.js)
  const at = position(Math.abs(value), low, high);
  if (at < 0) return `below the ${what}`;
  if (at > 1) return `above the ${what}`;
  if (at < NEAR_FRACTION) return `near the low end of the ${what}`;
  if (at > 1 - NEAR_FRACTION) return `near the high end of the ${what}`;
  return null;
}

const join = parts => parts.filter(Boolean).join('; ');
const plain = v => String(Number(Number(v).toPrecision(6)));

/**
 * Classify the inputs of a saved result. Returns
 * { missing: [{ key }], assumed: [{ key, value, unit }], unusual: Map(key → reason) }, and
 * `words`: Map(key → the short mark word for the first reason).
 */
function classifyInputs(e, toolDef, catalogueFindings = []) {
  const schema = toolDef.inputSchema;
  const required = new Set(schema.required || []);
  const inputs = e.inputs;
  const missing = [];
  const assumed = [];
  const unusual = new Map();
  const words = new Map();
  const add = (key, reason, word) => {
    unusual.set(key, unusual.has(key) ? `${unusual.get(key)}; ${reason}` : reason);
    if (!words.has(key)) words.set(key, word || markWord(reason));
  };
  const notNeeded = new Set(CONDITIONAL_INPUTS[toolDef.name]?.(inputs) || []);
  const lookup = toolDef.name === 'bsee_lease_history' || toolDef.name === 'code_values_needed' || toolDef.name === 'bsee_production_lookup';
  for (const [key, prop] of Object.entries(schema.properties)) {
    if (key === 'code_values' || required.has(key) || Object.hasOwn(inputs, key) || lookup || notNeeded.has(key)) continue;
    const given = defaultOf(prop.description);
    if (given) assumed.push({ key, ...given });
    else if ((prop.type === 'number' || prop.type === 'integer' || prop.enum) && !CONDITIONAL.test(prop.description || '')
      && !key.endsWith('_basis')) missing.push({ key });
  }
  for (const check of toolDef.unitChecks || []) {
    if (!check.field || !Number.isFinite(check.low) || !Number.isFinite(check.high)) continue;
    if (!Object.hasOwn(inputs, check.field) && !check.value) continue;
    let values;
    try {
      values = [].concat(check.value ? check.value(inputs) : inputs[check.field]).filter(Number.isFinite);
    } catch {
      continue;
    }
    const marks = values.map(v => rangeMark(v, check.low, check.high, `ordinary range ${plain(check.low)} to ${plain(check.high)} ${check.unit}`)).filter(Boolean);
    const key = Object.hasOwn(inputs, check.field) ? check.field : null;
    if (marks.length && key) add(key, marks[0]);
  }
  for (const [key, prop] of Object.entries(schema.properties)) {
    const value = inputs[key];
    if (typeof value !== 'number' || unusual.has(key)) continue;
    const low = prop.minimum ?? prop.exclusiveMinimum;
    const high = prop.maximum ?? prop.exclusiveMaximum;
    if (!Number.isFinite(low) || !Number.isFinite(high)) continue;
    if (!(high > low)) continue;
    const at = position(value, low, high);
    // A minimum of zero is an ordinary entry, not an edge to approach.
    const edge = limit => `${value === limit ? 'at' : 'near'} the tool limit of ${plain(limit)}`;
    if (low !== 0 && at < NEAR_FRACTION / 2) add(key, edge(low));
    else if (at > 1 - NEAR_FRACTION / 2) add(key, edge(high));
  }
  for (const finding of catalogueFindings) {
    if (!finding.unusual) continue;
    for (const key of finding.keys || []) if (Object.hasOwn(inputs, key)) add(key, finding.title.toLowerCase(), finding.mark);
  }
  return { missing, assumed, unusual, words };
}

function editionMark(method) {
  const basis = method.edition_basis;
  if (!basis) return null;
  if (basis.includes(' A later edition ')) {
    const [used, later] = basis.split(' A later edition ');
    return { mark: 'Old edition', text: `${used.replace(/\.$/, '')}; a later edition ${later.replace(/ exists and was not checked\.?$/, '')} exists and was not checked.` };
  }
  if (basis.startsWith('The edition was not established')) return { mark: 'Edition', text: 'The code edition was not established. Do not cite a clause from this result without checking it.' };
  return null;
}

// Shorten at a sentence end when one falls in the last 40 % of the room, else at a word.
function clip(text, size) {
  if (text.length <= size) return text;
  const head = text.slice(0, size - 1);
  const sentence = head.lastIndexOf('. ');
  if (sentence > size * 0.6) return head.slice(0, sentence + 1) + ' …';
  return head.replace(/\s+\S*$/, '').replace(/[\s,;:(]+$/, '') + ' …';
}

/**
 * The result-side items for page 1, in order: verdict, margin, edition, supplied values, warnings.
 * Each is { mark, text }. `prose` turns tool text into report English.
 */
function resultMarks(e, limits, prose, { warningLength = 170, maxWarnings = 2 } = {}) {
  const items = [];
  const g = limits.governing;
  if (e.pass === false) items.push({ mark: 'Fails', text: `${g ? `${g.name} does not meet the ${g.limitName}` : 'The check does not meet its limit'}.` });
  else if (e.pass === null) items.push({ mark: 'Withheld', text: e.recalculate || 'The verdict is withheld until the input units are confirmed.' });
  else if (g && !g.unsettled && g.status !== 'fail' && g.use >= SMALL_MARGIN_RATIO && g.use <= 1) {
    items.push({ mark: 'Small margin', text: `${g.name} uses ${plain((g.use * 100).toPrecision(3))} % of the ${g.limitName}; this report marks ${SMALL_MARGIN_RATIO * 100} % or more.` });
  }
  if (e.pass !== null) {
    for (const row of limits.rows || []) {
      if (row.unsettled) items.push({ mark: 'Not established', text: `${row.name} is not established. ${prose(row.reason)}.` });
    }
  }
  const edition = editionMark(e.method);
  if (edition) items.push(edition);
  if (e.inputs.code_values) {
    const { standard, edition: ed, clause, values } = e.inputs.code_values;
    items.push({ mark: 'Supplied', text: `${values.length} code values supplied by the user from ${standard} ${ed}, clause ${clause}. AceEngineer did not check them against the standard.` });
  }
  const shown = e.warnings.slice(0, maxWarnings);
  for (const w of shown) items.push({ mark: 'Warning', text: clip(prose(w), warningLength) });
  if (e.warnings.length > shown.length) {
    items.push({ mark: 'Warning', text: `${e.warnings.length - shown.length} more ${e.warnings.length - shown.length === 1 ? 'warning' : 'warnings'} in the appendix.` });
  }
  return items;
}

const nameOf = key => labels[key]?.[0] || key.replaceAll('_', ' ');

module.exports = {
  classifyInputs, resultMarks, editionMark, defaultOf, rangeMark, clip, nameOf,
  NEAR_FRACTION, SMALL_MARGIN_RATIO,
};
