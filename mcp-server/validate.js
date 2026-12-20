'use strict';

const { atLeast, atMost } = require('./limits');

// Checks tool arguments against the same JSON Schema that tools/list publishes.
// Covers the subset the tools use: object (properties, required,
// additionalProperties false), array (items, minItems, maxItems), number and
// integer (minimum, maximum, exclusiveMinimum, exclusiveMaximum, multipleOf),
// string (maxLength, pattern), enum and null. A value outside its bounds is refused, never
// clipped. An inclusive bound allows for rounding (limits.js). Messages name the field and the rule, never the value given.

const MAX_REPORTED_ERRORS = 10;

function typeName(value) {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  return typeof value;
}

function allowedTypes(schema) {
  if (schema.enum) return null;
  return Array.isArray(schema.type) ? schema.type : [schema.type];
}

function checkNumber(schema, value, where, errors) {
  if (!Number.isFinite(value)) {
    errors.push(`${where}: must be a finite number`);
    return;
  }
  if (schema.minimum !== undefined && !atLeast(value, schema.minimum)) {
    errors.push(`${where}: must be at least ${schema.minimum}`);
  }
  if (schema.maximum !== undefined && !atMost(value, schema.maximum)) {
    errors.push(`${where}: must be at most ${schema.maximum}`);
  }
  if (schema.exclusiveMinimum !== undefined && value <= schema.exclusiveMinimum) {
    errors.push(`${where}: must be greater than ${schema.exclusiveMinimum}`);
  }
  if (schema.exclusiveMaximum !== undefined && value >= schema.exclusiveMaximum) {
    errors.push(`${where}: must be less than ${schema.exclusiveMaximum}`);
  }
  if (schema.multipleOf !== undefined) {
    const ratio = value / schema.multipleOf;
    if (Math.abs(ratio - Math.round(ratio)) > 1e-9) {
      errors.push(`${where}: must be a multiple of ${schema.multipleOf}`);
    }
  }
}

function check(schema, value, where, errors) {
  if (schema.enum) {
    if (!schema.enum.includes(value)) {
      errors.push(`${where}: must be one of ${schema.enum.map(v => JSON.stringify(v)).join(', ')}`);
    }
    return;
  }
  const types = allowedTypes(schema);
  const actual = typeName(value);
  if (actual === 'null') {
    if (!types.includes('null')) errors.push(`${where}: must not be null`);
    return;
  }
  if (actual === 'number') {
    if (types.includes('integer') && !types.includes('number') && !Number.isInteger(value)) {
      errors.push(`${where}: must be a whole number`);
      return;
    }
    if (!types.includes('number') && !types.includes('integer')) {
      errors.push(`${where}: must be ${types.filter(t => t !== 'null').join(' or ')}`);
      return;
    }
    checkNumber(schema, value, where, errors);
    return;
  }
  if (!types.includes(actual)) {
    const wanted = types.filter(t => t !== 'null').map(t => (t === 'integer' ? 'a whole number' : `a ${t}`));
    errors.push(`${where}: must be ${wanted.join(' or ')}`);
    return;
  }
  if (actual === 'string') {
    if (schema.maxLength !== undefined && Array.from(value).length > schema.maxLength) {
      errors.push(`${where}: must have at most ${schema.maxLength} characters`);
      return;
    }
    if (schema.pattern && !new RegExp(schema.pattern).test(value)) {
      errors.push(`${where}: must match the pattern ${schema.pattern}`);
    }
    return;
  }
  if (actual === 'array') {
    if (schema.minItems !== undefined && value.length < schema.minItems) {
      errors.push(`${where}: must have at least ${schema.minItems} items`);
    }
    if (schema.maxItems !== undefined && value.length > schema.maxItems) {
      errors.push(`${where}: must have at most ${schema.maxItems} items`);
      return; // do not walk an oversized list
    }
    if (schema.items) value.forEach((item, i) => check(schema.items, item, `${where}.${i}`, errors));
    return;
  }
  if (actual === 'object') {
    const props = schema.properties || {};
    for (const key of Object.keys(value)) {
      if (!Object.prototype.hasOwnProperty.call(props, key) && schema.additionalProperties === false) {
        errors.push('unknown field: use only the fields in the tool\'s schema');
      }
    }
    for (const key of schema.required || []) {
      if (!Object.prototype.hasOwnProperty.call(value, key)) errors.push(`${where ? `${where}.` : ''}${key}: field required`);
    }
    for (const [key, sub] of Object.entries(props)) {
      if (Object.prototype.hasOwnProperty.call(value, key)) {
        check(sub, value[key], where ? `${where}.${key}` : key, errors);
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
    check(schema, value, '', errors);
  }
  if (!errors.length) return null;
  const unique = [...new Set(errors)];
  const shown = unique.slice(0, MAX_REPORTED_ERRORS);
  if (unique.length > MAX_REPORTED_ERRORS) shown.push(`and ${unique.length - MAX_REPORTED_ERRORS} more`);
  return `Input refused. ${shown.join('; ')}`;
}

module.exports = { validate };
