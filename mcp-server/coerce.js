'use strict';

// Reads text that a client sent in place of a number, a true/false or a list (#coerce, 31 Dec 2026 user test).
// Some clients send every argument as text ("7850" for 7850). The schema says what each field takes, so a text
// that is exactly a plain number is read as that number only where the schema expects a number or whole number
// at that path, and never where the field takes text. "true" and "false" are read the same way where only true or
// false is expected, and a list or object written as JSON text where only a list or object is expected.
//
// Nothing else changes: "10 inch", "1,000", "NaN", "Infinity", "0x10" and "" stay text and validate.js refuses
// them as before. Range, whole-number and every other check run after this step, unchanged, so a converted
// value is refused or calculated exactly as the same number sent as a number.

// Optional sign, digits with at most one decimal point, optional exponent. No thousands separator, unit,
// hex, NaN or Infinity. Outer spaces are trimmed first.
const PLAIN_NUMBER = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;
const OUTER_SPACE = /^[ \t\r\n]+|[ \t\r\n]+$/g;

const typeName = value => (value === null ? 'null' : Array.isArray(value) ? 'array' : typeof value);

/** The types a schema node accepts, or null when it does not restrict the type. */
function typesOf(schema) {
  if (!schema || typeof schema !== 'object') return null;
  if (schema.enum) {
    const kinds = new Set(schema.enum.map(v => (typeof v === 'number' ? 'number' : typeName(v))));
    return [...kinds];
  }
  if (schema.const !== undefined) return [typeof schema.const === 'number' ? 'number' : typeName(schema.const)];
  if (schema.type === undefined) return null;
  return Array.isArray(schema.type) ? schema.type : [schema.type];
}

/** The branches of a node: its anyOf or oneOf alternatives, or the node itself. */
function branchesOf(schema) {
  const alternatives = (schema && (schema.anyOf || schema.oneOf)) || null;
  return alternatives ? alternatives : [schema];
}

/** True when some branch takes a text as it is: then a text is never converted. */
function takesText(schema, text) {
  return branchesOf(schema).some(branch => {
    if (branch.anyOf || branch.oneOf) return takesText(branch, text);
    if (branch.enum) return branch.enum.includes(text);
    const types = typesOf(branch);
    return types === null || types.includes('string');
  });
}

/** The first branch that accepts a value of this kind ('number', 'boolean', 'array' or 'object'). */
function branchFor(schema, kind) {
  for (const branch of branchesOf(schema)) {
    if (branch.anyOf || branch.oneOf) {
      const inner = branchFor(branch, kind);
      if (inner) return inner;
      continue;
    }
    const types = typesOf(branch) || [];
    if (types.includes(kind) || (kind === 'number' && types.includes('integer'))) return branch;
  }
  return null;
}

/** The number a text states exactly, or undefined. */
function plainNumber(text) {
  const trimmed = text.replace(OUTER_SPACE, '');
  return PLAIN_NUMBER.test(trimmed) ? Number(trimmed) : undefined;
}

function plainBoolean(text) {
  const trimmed = text.replace(OUTER_SPACE, '');
  return trimmed === 'true' ? true : trimmed === 'false' ? false : undefined;
}

function withinDepth(value, remaining) {
  if (value === null || typeof value !== 'object') return true;
  if (remaining === 0) return false;
  return Object.values(value).every(child => withinDepth(child, remaining - 1));
}

/**
 * A list or object written as JSON text, parsed once within the request limits, or undefined. depthLeft is the
 * nesting depth left at the field, so the parsed value meets the same depth limit as the same value sent as JSON.
 */
function jsonText(text, limits, depthLeft) {
  const trimmed = text.replace(OUTER_SPACE, '');
  if (!/^[[{]/.test(trimmed) || Buffer.byteLength(trimmed) > limits.maxBytes) return undefined;
  let parsed;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return undefined;
  }
  return parsed !== null && typeof parsed === 'object' && withinDepth(parsed, depthLeft) ? parsed : undefined;
}

function convertText(schema, text, path, read, limits, parsedOnce, depthLeft) {
  if (takesText(schema, text)) return text;
  const number = plainNumber(text);
  if (number !== undefined) {
    if (branchFor(schema, 'number')) { read.push(path); return number; }
    return text;
  }
  const flag = plainBoolean(text);
  if (flag !== undefined) {
    if (branchFor(schema, 'boolean')) { read.push(path); return flag; }
    return text;
  }
  if (parsedOnce) return text;
  const parsed = jsonText(text, limits, depthLeft);
  if (parsed === undefined) return text;
  const branch = branchFor(schema, Array.isArray(parsed) ? 'array' : 'object');
  if (!branch) return text;
  read.push(path);
  // Numbers written as text inside the parsed value are read too, under the one path of the field;
  // a text inside it is not parsed again.
  return walk(branch, parsed, path, [], limits, true, depthLeft);
}

function walk(schema, value, path, read, limits, parsedOnce, depthLeft) {
  if (!schema || typeof schema !== 'object') return value;
  const kind = typeName(value);
  if (kind === 'string') return convertText(schema, value, path, read, limits, parsedOnce, depthLeft);
  if (kind !== 'array' && kind !== 'object') return value;
  const branch = schema.anyOf || schema.oneOf ? branchFor(schema, kind) : schema;
  if (!branch) return value;
  if (kind === 'array') {
    if (!branch.items || (branch.maxItems !== undefined && value.length > branch.maxItems)) return value;
    let copy = null;
    value.forEach((item, i) => {
      const next = walk(branch.items, item, path ? `${path}.${i}` : String(i), read, limits, parsedOnce, depthLeft - 1);
      if (next !== item) (copy = copy || [...value])[i] = next;
    });
    return copy || value;
  }
  const props = branch.properties || {};
  let copy = null;
  const extra = branch.additionalProperties && typeof branch.additionalProperties === 'object' ? branch.additionalProperties : null;
  for (const key of Object.keys(value)) {
    const sub = Object.prototype.hasOwnProperty.call(props, key) ? props[key] : extra;
    if (!sub) continue;
    const next = walk(sub, value[key], path ? `${path}.${key}` : key, read, limits, parsedOnce, depthLeft - 1);
    if (next !== value[key]) (copy = copy || { ...value })[key] = next;
  }
  return copy || value;
}

/**
 * The arguments with text read as numbers, true/false, lists or objects where the schema expects only those.
 * limits.maxDepth is the nesting depth left at the arguments object (withinDepth counting).
 * Returns { args, read }: read lists the paths of the inputs converted, in the dotted form validate.js uses.
 * args is the same object when nothing was converted; the input is never changed in place.
 */
function readTextValues(schema, args, limits = {}) {
  const read = [];
  const bounds = { maxBytes: limits.maxBytes ?? 64 * 1024, maxDepth: limits.maxDepth ?? 10 };
  if (typeName(args) !== 'object') return { args, read };
  const converted = walk(schema, args, '', read, bounds, false, bounds.maxDepth);
  if (read.length) read.sort();
  return { args: converted, read };
}

module.exports = { readTextValues, PLAIN_NUMBER };
