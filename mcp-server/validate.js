'use strict';

const { atLeast, atMost } = require('./limits');
const { declaredUnit } = require('./unit-check');

// Checks tool arguments against the same JSON Schema that tools/list publishes.
// Covers the subset the tools use: object (properties, required,
// additionalProperties false), array (items, minItems, maxItems), number and
// integer (minimum, maximum, exclusiveMinimum, exclusiveMaximum, multipleOf),
// string (minLength, maxLength, pattern), enum and null. A value outside its bounds is refused, never
// clipped. An inclusive bound allows for rounding (limits.js).
//
// Each message names the input, the value received, what is allowed with its unit (the unit
// declared in the field's description) and the next step, so that the caller, or an assistant
// working for them, can correct the call. The value received goes back only to the caller and
// is never logged. Inside code_values (supplied standard values) nothing given is repeated:
// neither a value nor a field name.

const MAX_REPORTED_ERRORS = 10;
const MAX_SHOWN_TEXT = 40;

function typeName(value) {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  return typeof value;
}

function allowedTypes(schema) {
  if (schema.enum) return null;
  return Array.isArray(schema.type) ? schema.type : [schema.type];
}

const plain = value => String(Number(value.toPrecision(7)));
const withUnit = (text, unit) => (unit ? `${text} ${unit}` : text);

/** The value as received, short enough to read; a long text is described, not repeated. */
function shown(value, unit) {
  const type = typeName(value);
  if (type === 'number') return Number.isFinite(value) ? withUnit(plain(value), unit) : 'a number too large to represent';
  if (type === 'string') {
    const chars = Array.from(value);
    return chars.length <= MAX_SHOWN_TEXT ? JSON.stringify(value) : `a text of ${chars.length} characters`;
  }
  if (type === 'array') return `a list of ${value.length} item${value.length === 1 ? '' : 's'}`;
  if (type === 'object') return 'an object';
  return String(value); // true, false or null
}

/** The bounds of a number as one phrase, for example "from 0 to 200 mm" or "greater than 0 m". */
function rangeText(schema, unit) {
  const low = schema.minimum !== undefined ? ['from', schema.minimum]
    : schema.exclusiveMinimum !== undefined ? ['greater than', schema.exclusiveMinimum] : null;
  const high = schema.maximum !== undefined ? ['to', schema.maximum]
    : schema.exclusiveMaximum !== undefined ? ['less than', schema.exclusiveMaximum] : null;
  if (low && high) {
    if (low[0] === 'from' && high[0] === 'to') return withUnit(`from ${low[1]} to ${high[1]}`, unit);
    const bottom = low[0] === 'from' ? `at least ${low[1]}` : `greater than ${low[1]}`;
    const top = high[0] === 'to' ? `at most ${high[1]}` : `less than ${high[1]}`;
    return withUnit(`${bottom} and ${top}`, unit);
  }
  if (low) return withUnit(low[0] === 'from' ? `at least ${low[1]}` : `greater than ${low[1]}`, unit);
  if (high) return withUnit(high[0] === 'to' ? `at most ${high[1]}` : `less than ${high[1]}`, unit);
  return '';
}

/** What a field accepts, for a message about a missing or mistyped value. */
function accepted(schema, unit) {
  if (!schema) return '';
  if (schema.enum) return `one of ${schema.enum.map(v => JSON.stringify(v)).join(', ')}`;
  const types = (allowedTypes(schema) || []).filter(t => t !== 'null');
  if (types.includes('number') || types.includes('integer')) {
    const kind = types.includes('number') ? 'a number' : 'a whole number';
    const range = rangeText(schema, unit);
    return range ? `${kind} ${range}` : withUnit(kind, unit ? `in ${unit}` : '');
  }
  if (types.includes('array')) return 'a list';
  if (types.includes('object')) return 'an object';
  if (types.includes('string')) return 'a text';
  if (types.includes('boolean')) return 'true or false';
  return '';
}

function checkNumber(schema, value, where, errors, ctx) {
  const unit = ctx.unit;
  const got = ctx.quiet ? '' : `, received ${shown(value, unit)}`;
  const range = rangeText(schema, unit);
  const next = range ? ` Enter a value ${range}.` : '';
  if (!Number.isFinite(value)) {
    errors.push(`${where}: must be a finite number${got}.${next}`);
    return;
  }
  const say = rule => errors.push(`${where}: must be ${rule}${got}.${next}`);
  if (schema.minimum !== undefined && !atLeast(value, schema.minimum)) say(`at least ${withUnit(String(schema.minimum), unit)}`);
  if (schema.maximum !== undefined && !atMost(value, schema.maximum)) say(`at most ${withUnit(String(schema.maximum), unit)}`);
  if (schema.exclusiveMinimum !== undefined && value <= schema.exclusiveMinimum) say(`greater than ${withUnit(String(schema.exclusiveMinimum), unit)}`);
  if (schema.exclusiveMaximum !== undefined && value >= schema.exclusiveMaximum) say(`less than ${withUnit(String(schema.exclusiveMaximum), unit)}`);
  if (schema.multipleOf !== undefined) {
    const ratio = value / schema.multipleOf;
    if (Math.abs(ratio - Math.round(ratio)) > 1e-9) {
      const step = schema.multipleOf === 1 ? 'Enter a whole number.' : `Round it to a multiple of ${schema.multipleOf}.`;
      errors.push(`${where}: must be a multiple of ${schema.multipleOf}${got}. ${step}`);
    }
  }
}

const unitOf = (schema, inherited) => {
  const own = declaredUnit(schema && schema.description);
  return own === null ? inherited : own;
};

function check(schema, value, where, errors, ctx) {
  const unit = unitOf(schema, ctx.unit);
  const here = { ...ctx, unit };
  const got = ctx.quiet ? '' : `, received ${shown(value, unit)}`;
  if (schema.enum) {
    if (!schema.enum.includes(value)) {
      errors.push(`${where}: must be one of ${schema.enum.map(v => JSON.stringify(v)).join(', ')}${got}. Use one of these values.`);
    }
    return;
  }
  const types = allowedTypes(schema);
  const actual = typeName(value);
  const wantedText = accepted(schema, unit);
  if (actual === 'null') {
    if (!types.includes('null')) errors.push(`${where}: must not be null. Give ${wantedText || 'a value'}, or leave the field out where it is optional.`);
    return;
  }
  if (actual === 'number') {
    if (types.includes('integer') && !types.includes('number') && !Number.isInteger(value)) {
      errors.push(`${where}: must be a whole number${got}. Enter ${wantedText}.`);
      return;
    }
    if (!types.includes('number') && !types.includes('integer')) {
      errors.push(`${where}: must be ${types.filter(t => t !== 'null').join(' or ')}${got}. Enter ${wantedText}.`);
      return;
    }
    checkNumber(schema, value, where, errors, here);
    return;
  }
  if (!types.includes(actual)) {
    const wanted = types.filter(t => t !== 'null').map(t => (t === 'integer' ? 'a whole number' : `a ${t}`));
    const hint = actual === 'string' && (types.includes('number') || types.includes('integer'))
      ? ' Give the number without quotes or a unit; the unit is fixed by the field name.' : '';
    errors.push(`${where}: must be ${wanted.join(' or ')}${got}. Enter ${wantedText}.${hint}`);
    return;
  }
  if (actual === 'string') {
    if (schema.minLength !== undefined && Array.from(value).length < schema.minLength) {
      errors.push(`${where}: must have at least ${schema.minLength} character${schema.minLength === 1 ? '' : 's'}${ctx.quiet ? '' : `, received ${Array.from(value).length}`}. Give a name or text.`);
      return;
    }
    if (schema.maxLength !== undefined && Array.from(value).length > schema.maxLength) {
      errors.push(`${where}: must have at most ${schema.maxLength} characters${ctx.quiet ? '' : `, received ${Array.from(value).length}`}. Shorten it.`);
      return;
    }
    if (schema.pattern && !new RegExp(schema.pattern).test(value)) {
      errors.push(`${where}: must match the pattern ${schema.pattern}${got}. Use the format given in the field description.`);
    }
    return;
  }
  if (actual === 'array') {
    if (schema.minItems !== undefined && value.length < schema.minItems) {
      errors.push(`${where}: must have at least ${schema.minItems} items${ctx.quiet ? '' : `, received ${value.length}`}. Add items.`);
    }
    if (schema.maxItems !== undefined && value.length > schema.maxItems) {
      errors.push(`${where}: must have at most ${schema.maxItems} items${ctx.quiet ? '' : `, received ${value.length}`}. Split the list over several calls or shorten it.`);
      return; // do not walk an oversized list
    }
    if (schema.items) value.forEach((item, i) => check(schema.items, item, `${where}.${i}`, errors, here));
    return;
  }
  if (actual === 'object') {
    const props = schema.properties || {};
    const quiet = ctx.quiet || where === 'code_values' || where.startsWith('code_values.');
    for (const key of Object.keys(value)) {
      if (!Object.prototype.hasOwnProperty.call(props, key) && schema.additionalProperties === false) {
        const name = quiet ? '' : ` ${shown(key, '')}${where ? ` in ${where}` : ''}`;
        const names = Object.keys(props);
        errors.push(`unknown field${name}: use only the fields in the tool's schema${quiet || !names.length ? '' : ` (${names.join(', ')})`}.`);
      }
    }
    for (const key of schema.required || []) {
      if (!Object.prototype.hasOwnProperty.call(value, key)) {
        const sub = props[key];
        const what = accepted(sub, unitOf(sub, null));
        errors.push(`${where ? `${where}.` : ''}${key}: field required, not given.${what ? ` Add it as ${what}.` : ' Add it.'}`);
      }
    }
    for (const [key, sub] of Object.entries(props)) {
      if (Object.prototype.hasOwnProperty.call(value, key)) {
        const path = where ? `${where}.${key}` : key;
        check(sub, value[key], path, errors, { quiet: quiet || path === 'code_values', unit: null });
      }
    }
  }
}

/**
 * Validate arguments; returns null when valid, else the refusal message.
 */
function validate(schema, value) {
  const errors = [];
  if (typeName(value) !== 'object') {
    errors.push('arguments must be a JSON object');
  } else {
    check(schema, value, '', errors, { quiet: false, unit: null });
  }
  if (!errors.length) return null;
  const unique = [...new Set(errors)];
  const listed = unique.slice(0, MAX_REPORTED_ERRORS);
  if (unique.length > MAX_REPORTED_ERRORS) listed.push(`And ${unique.length - MAX_REPORTED_ERRORS} more.`);
  return `Input refused. ${listed.join(' ')}`;
}

module.exports = { validate };
