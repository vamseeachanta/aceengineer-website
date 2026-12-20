'use strict';

// Issue #415: calculate with the code values that a user supplies from their own edition of a standard.
//
// The input `code_values` is the same in every tool that takes it. Such a tool exports `codeValues`:
//   standard, edition(args)   what we checked, for code_values_needed
//   ours(args)                our value of each field, as far as the arguments decide it; a field may be missing
//   fields: [{ field, unit, meaning, stands, low, high, basis, min?, max, above?, when?, unless? }]
//                             low to high is ordinary and warns; min, max (inclusive) and above (exclusive) refuse
//   compared: [path]          results that are compared, the most important first
//   formulas, kept            what stays ours, in plain words
//   check(values, args)       refusal for values that do not fit together, or null
//   warn(values, args)        more warnings, or none
// and a compute(args) that reads suppliedValues(args) over its own values.
//
// The server receives names and numbers only. Nothing here is stored or logged, and no refusal repeats the input.

const { atLeast, atMost } = require('./limits');
const { applyUnitCheck, short } = require('./unit-check');
const { RefusedInput, editionBasisFor } = require('./tools/common');

const MAX_NAME = 40;
const NAME = '^[A-Za-z0-9][A-Za-z0-9 .,:/()&+-]*$';
const name = description => ({ type: 'string', maxLength: MAX_NAME, pattern: NAME, description });

const CODE_VALUES_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['standard', 'edition', 'clause', 'values'],
  description: 'Optional. Values that the user read in their own edition of the code, and confirmed. Call code_values_needed first for the '
    + 'fields and units. Send names and numbers only, never text of the document',
  properties: {
    standard: name('Short name of the standard'),
    edition: name('Edition, for example year and month'),
    clause: name('Clause or table number where the values stand'),
    values: {
      type: 'array',
      minItems: 1,
      maxItems: 20,
      description: 'Every field that code_values_needed lists for the case. A missing one is refused, not filled from our edition',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['field', 'value', 'unit'],
        properties: {
          field: { type: 'string', maxLength: MAX_NAME, description: 'Field name from code_values_needed' },
          value: { type: 'number', description: 'The value [in the unit stated beside it]' },
          unit: { type: 'string', maxLength: 20, description: 'Unit of the value, written as in code_values_needed' },
        },
      },
    },
  },
};

const CANNOT_REPRESENT = 'This tool puts the supplied values into the formulas of the edition we checked. If your edition uses another formula, '
  + 'or needs a value that is not listed, this tool cannot represent it and the result must not be used for that edition.';
const RESTS_ON = 'values supplied by the user, not checked by AceEngineer';

/** The supplied values by field name; empty without the input. */
const suppliedValues = args => Object.fromEntries((args.code_values ? args.code_values.values : []).map(v => [v.field, v.value]));

const neededFields = (spec, args) => spec.fields.filter(f => !f.when || f.when(args));

/** The limits of a field in words. */
const limitText = f => `${f.above !== undefined ? `above ${f.above}` : `at least ${f.min}`} and at most ${f.max}`;

const withinLimits = (f, value) => Number.isFinite(value) && atMost(value, f.max)
  && (f.above !== undefined ? value > f.above : atLeast(value, f.min));

/** The reason to refuse code_values, or null. It names our fields and rules, never what was sent. */
function codeValuesProblem(tool, args) {
  if (!args.code_values) return null;
  const spec = tool.codeValues;
  const needed = neededFields(spec, args);
  const problems = [];
  const seen = new Set();
  for (const { field, value, unit } of args.code_values.values) {
    const f = spec.fields.find(x => x.field === field);
    if (!f) {
      problems.push(`unknown field in code_values: use only ${needed.map(x => x.field).join(', ')}. ${CANNOT_REPRESENT}`);
      continue;
    }
    if (!needed.includes(f)) problems.push(`${f.field}: ${f.unless}`);
    else if (seen.has(f.field)) problems.push(`${f.field}: give it once`);
    else if (unit !== f.unit) problems.push(`${f.field}: the unit must be ${f.unit}`);
    else if (!withinLimits(f, value)) problems.push(`${f.field}: must be ${limitText(f)} [${f.unit}]`);
    seen.add(f.field);
  }
  const missing = needed.filter(f => !seen.has(f.field)).map(f => f.field);
  if (missing.length) {
    problems.push(`code_values lacks ${missing.join(', ')}. Every value must come from the user's edition: a missing one is not filled from ours`);
  }
  if (problems.length) return [...new Set(problems)].join('; ');
  return spec.check ? spec.check(suppliedValues(args), args) : null;
}

const at = (result, path) => path.split('.').reduce((value, key) => (value === undefined || value === null ? undefined : value[key]), result);

/** The checked outcome of one side, named when the tool refuses its numbers. */
function outcomeFor(tool, args, side) {
  try {
    return applyUnitCheck(tool, args, tool.compute(args));
  } catch (error) {
    if (error instanceof RefusedInput) throw new RefusedInput(`With ${side} values: ${error.message}`);
    throw error;
  }
}

/** The compared results when only one supplied value replaces ours, or null where the tool refuses that mixture. */
function resultsAlone(tool, own, args, field) {
  const values = args.code_values.values.filter(v => v.field === field);
  try {
    const { result } = tool.compute({ ...own, code_values: { ...args.code_values, values } });
    return Object.fromEntries(tool.codeValues.compared.map(path => [path, at(result, path)]).filter(([, v]) => v !== undefined));
  } catch (error) {
    if (error instanceof RefusedInput) return null;
    throw error;
  }
}

/** The changed value that alone moves a result furthest in the direction of the whole difference. */
function mainCause(path, ours, difference, changed) {
  if (difference === 0) return null;
  const moves = changed.map(({ field, results_if_only_this_changes: alone }) => (
    { field, move: alone ? (alone[path] - ours) * Math.sign(difference) : 0 }));
  const largest = moves.reduce((a, b) => (b.move > a.move ? b : a));
  return largest.move > 0 ? largest.field : 'several values together';
}

function summaryOf(differences, changed) {
  if (!changed.length) return 'The supplied values equal ours, so both results are the same.';
  const names = changed.map(c => c.field).join(', ');
  const first = differences.find(d => d.difference !== 0);
  if (!first) return `The supplied values differ from ours in ${names}, and the compared results are the same.`;
  const percent = first.difference_percent;
  return `${first.quantity} is ${short(first.with_supplied_values)} with the supplied values and ${short(first.with_our_values)} with ours`
    + `${percent === null ? '' : ` (${percent > 0 ? '+' : ''}${short(percent)} %)`}. Main cause: ${first.main_cause}. Values that differ: ${names}.`;
}

/** The result with each verdict moved into `verdicts`, where it stands beside what it rests on. */
function markedResult(tool, result, code) {
  const marked = { ...result };
  const verdicts = [];
  for (const { field } of tool.verdicts || []) {
    if (!(field in marked)) continue;
    verdicts.push({ field, value: marked[field], rests_on: RESTS_ON });
    delete marked[field];
  }
  if ('standard' in marked) marked.standard = `${code.standard} ${code.edition}`; // the edition of the values, not ours
  return { code, ...(verdicts.length ? { verdicts } : {}), ...marked };
}

const rangeWarnings = (needed, values) => needed
  .filter(f => !(atLeast(values[f.field], f.low) && atMost(values[f.field], f.high)))
  .map(f => `Check ${f.field} against the document. The supplied value, ${short(values[f.field])} [${f.unit}], is outside the ordinary range of `
    + `${f.low} to ${f.high} (${f.basis}).`);

/** The outcome of a call with code_values: both results, the difference and its cause. */
function outcomeWithCodeValues(tool, args) {
  const spec = tool.codeValues;
  const { code_values: { standard, edition, clause }, ...own } = args;
  const supplied = outcomeFor(tool, args, 'the supplied');
  const ours = outcomeFor(tool, own, 'our');
  const values = suppliedValues(args);
  const held = spec.ours(own);
  const needed = neededFields(spec, args);
  const changed = needed.filter(f => values[f.field] !== held[f.field]).map(f => ({
    field: f.field, unit: f.unit, supplied: values[f.field], ours: held[f.field], results_if_only_this_changes: resultsAlone(tool, own, args, f.field),
  }));
  const differences = spec.compared.filter(path => at(ours.result, path) !== undefined).map(path => {
    const [a, b] = [at(supplied.result, path), at(ours.result, path)];
    return {
      quantity: path,
      with_supplied_values: a,
      with_our_values: b,
      difference: a - b,
      difference_percent: b === 0 ? null : ((a - b) / b) * 100,
      main_cause: mainCause(path, b, a - b, changed),
    };
  });
  const statement = `Values supplied by the user from ${standard} ${edition}, clause ${clause}. Not checked by AceEngineer.`;
  const passes = (tool.verdicts || []).some(v => supplied.result[v.field] === v.pass);
  return {
    ...ours,
    result: {
      statement,
      summary: summaryOf(differences, changed),
      with_supplied_values: markedResult(tool, supplied.result, { standard, edition, clause }),
      with_our_values: { edition_basis: editionBasisFor(tool, own), ...ours.result },
      differences,
      changed_values: changed,
      ...(spec.oursNote ? { our_values_note: spec.oursNote } : {}),
      formulas: spec.formulas,
      kept_from_our_method: spec.kept,
      cannot_represent: CANNOT_REPRESENT,
    },
    method: `Both results use the same formulas. This text is written for our values. ${ours.method}`,
    assumptions: [
      'These assumptions, the references and the citations are written for our values. In with_supplied_values each supplied value replaces ours.',
      ...ours.assumptions,
    ],
    warnings: [
      statement,
      ...(passes ? [`The passing verdict in with_supplied_values rests on ${RESTS_ON}.`] : []),
      ...rangeWarnings(needed, values),
      ...(spec.warn ? spec.warn(values, args) : []),
      ...supplied.warnings.map(text => (ours.warnings.includes(text) ? text : `With the supplied values: ${text}`)),
      ...ours.warnings.filter(text => !supplied.warnings.includes(text)).map(text => `With our values: ${text}`),
    ],
  };
}

module.exports = {
  CODE_VALUES_SCHEMA, CANNOT_REPRESENT, suppliedValues, neededFields, limitText, codeValuesProblem, outcomeWithCodeValues,
};
