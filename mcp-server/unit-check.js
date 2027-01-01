'use strict';

// Warns when the size of an input suggests that it was entered in another unit.
//
// A tool lists `unitChecks`. Each entry is either
//   { field, unit, low, high, hint, basis, value? }  an ordinary range for one quantity, or
//   { relation: args => message or null, ordinary }  a comparison between inputs, which can see a slip that
//                                                    leaves every value in its range, or
//   { note: args => sentence or null }               a second reading that cannot be told from a correct entry.
// A note is an assumption, not a warning, and withholds nothing. `ordinary` describes a relation in validity_range.
// Where a value outside the range can be real, the warning asks a question and gives the result for both readings:
// `hint` is then a function of the arguments, and
// `holds: args => true` says that the verdict is the same in both readings, so that it is not withheld.
// `what` names what is in doubt when it is not the unit.
// `rule` is advice without values that follows a refusal while the check is not met; `rule: true` repeats the hint. It is for
// dimensions and angles, where a wrong unit is refused for a ratio or a limit that does not point to the unit.
// `basis` states where the range comes from: a source or a physical argument. The range is
// what is ordinary, not what is possible, so a value outside it is calculated, not refused.
// Zero is zero in every unit and is never reported.
//
// A tool with a verdict lists `verdicts: [{ field, pass }]`. A field can be a
// result key or group.key. A range can supply valuesForVerdict(args, result, field)
// to check only the inputs that contribute to that verdict. A passing verdict is withheld
// when a unit is in doubt: text becomes CHECK_UNITS and true/false becomes null. A failing
// verdict and every number stay as calculated.

const { atMost, atLeast, exceeds } = require('./limits');
const { RefusedInput } = require('./tools/common');

const CHECK_UNITS = 'CHECK_UNITS';
const WITHHELD_WARNING = 'The passing verdict is withheld until the units are confirmed. '
  + 'The numbers are calculated from the values as entered.';

const UNDETECTED = 'A wrong unit that still gives an ordinary size is not detected.';

const plain = value => String(Number(value.toPrecision(7)));
const readAs = (value, unit) => `read as ${[].concat(value).map(plain).join(', ')} ${unit}`;

const rangeText = c => `${c.low} to ${c.high} ${c.unit}`;

// Ordinary range on a validated number or list of numbers, in the declared unit.
function outOfRange(check, args, given = check.value ? check.value(args) : args[check.field]) {
  const sizes = (Array.isArray(given) ? given : [given])
    .filter(v => typeof v === 'number' && v !== 0);
  const low = sizes.filter(v => !atLeast(Math.abs(v), check.low));
  const high = sizes.filter(v => !atMost(Math.abs(v), check.high));
  const outside = low.length ? low : high;
  return outside.length ? { value: outside[0], side: low.length ? 'below' : 'above' } : null;
}

function rangeWarning(check, args) {
  const found = outOfRange(check, args);
  if (!found) return null;
  const hint = typeof check.hint === 'function' ? check.hint(args) : check.hint;
  return `Check the ${check.what || 'unit'} of ${check.field}. It is read in ${check.unit}, and the value, ${readAs(found.value, check.unit)}, is ${found.side} the `
    + `ordinary range of ${rangeText(check)} (${check.basis}). ${hint}`;
}

// --- The line that repeats the inputs, from the units declared in the input schema ---

const PLAIN_UNITS = new Set(['dimensionless', '-', 'count']);
const MAX_LISTED = 4;

/** The unit in the first square brackets of a description: '' for a plain number, null where none is declared. */
function declaredUnit(description) {
  const found = /\[([^\]]+)\]/.exec(description || '');
  if (!found) return null;
  const unit = found[1].split(',')[0].replace(/^%/, 'percent');
  return PLAIN_UNITS.has(unit) ? '' : unit;
}

/** Adds the numbers in value to seen, keyed by their path in the schema. The items of a list share one entry. */
function collect(schema, value, path, unit, seen) {
  if (typeof value === 'number') {
    if (unit === null) return; // a year, a block or a row number
    if (!seen.has(path)) seen.set(path, { unit, values: [] });
    seen.get(path).values.push(value);
  } else if (Array.isArray(value)) {
    for (const item of value) collect(schema.items, item, path, declaredUnit(schema.items.description) ?? unit, seen);
  } else if (value && typeof value === 'object') {
    for (const [key, sub] of Object.entries(schema.properties || {})) {
      if (key in value) collect(sub, value[key], path ? `${path}.${key}` : key, declaredUnit(sub.description), seen);
    }
    // A map of names to numbers (additionalProperties a schema): its entries share one entry, as list items do.
    const entry = schema.additionalProperties;
    if (entry && typeof entry === 'object') {
      for (const [key, sub] of Object.entries(value)) {
        if (!(schema.properties && key in schema.properties)) collect(entry, sub, path, declaredUnit(entry.description), seen);
      }
    }
  }
}

function listed({ unit, values }) {
  const suffix = unit ? ` ${unit}` : '';
  if (values.length <= MAX_LISTED) return `read as ${values.map(plain).join(', ')}${suffix}`;
  const [low, high] = values.reduce(([a, b], v) => [Math.min(a, v), Math.max(b, v)], [Infinity, -Infinity]);
  return `read as ${plain(low)} to ${plain(high)}${suffix} (${values.length} values)`;
}

/** Every number given, with its declared unit, so that a reader can compare it with the source. */
function valuesAsRead(tool, args) {
  if (tool.comparison) return [tool.comparison(args)];
  const seen = new Map();
  collect(tool.inputSchema, args, '', null, seen);
  return seen.size ? [`Compare these values with the source: ${[...seen].map(([path, found]) => `${path} ${listed(found)}`).join('; ')}. ${UNDETECTED}`] : [];
}

// --- Both readings of a value that may be in another unit ---

const short = value => String(Number(value.toPrecision(4)));

/** say(result) for the arguments, or the reason for which the tool refuses them. */
function resultFor(compute, args, say) {
  try { return say(compute(args).result); } catch (error) {
    if (error instanceof RefusedInput) return `refused (${error.message})`;
    throw error;
  }
}

/** True when a verdict is a pass for these arguments. */
const passesWith = (compute, args, [name, pass]) => resultFor(compute, args, result => result[name] === pass) === true;

const MPA_PER_KSI = 6.895;

/**
 * A pressure that uses little of what the pipe can hold. The wall of a pressure pipe is ordinarily chosen for its pressure,
 * so a sound design uses most of the capacity. The same pressure in ksi reads as 1/6.895, or 14.5 %, of that. The limit of 20 %
 * also sees a design up to 1.38 times too weak, which the slip would turn into a pass. Small-bore pipe has far more wall than its
 * pressure needs, so a value above 15 MPa is left alone: 15 ksi is the top class of ordinary high-pressure subsea equipment.
 * A low pressure can be real, so the warning asks.
 */
const MIN_PRESSURE_USE = 0.2;
const MAX_PRESSURE_KSI = 15;
const pressureInKsi = ({ field, others = [], use, of, compute, verdict }) => {
  const inKsi = args => Object.fromEntries([field, ...others.filter(key => args[key] > 0)].map(key => [key, args[key] * MPA_PER_KSI]));
  const low = args => args[field] > 0 && atMost(args[field], MAX_PRESSURE_KSI) && !atLeast(use(compute(args).result), MIN_PRESSURE_USE);
  const say = args => resultFor(compute, args, r => `${short(use(r) * 100)} % of ${of} (${r[verdict[0]] === verdict[1] ? 'a pass' : 'not a pass'})`);
  return {
    ordinary: `${field} zero, above ${MAX_PRESSURE_KSI} MPa or at least ${MIN_PRESSURE_USE * 100} % of ${of}`,
    holds: args => passesWith(compute, { ...args, ...inKsi(args) }, verdict),
    relation: args => (args[field] !== undefined && low(args)
      ? `Check the unit of ${field}. It is read in MPa, and the value, ${readAs(args[field], 'MPa')}, is ${say(args)}, below the ordinary range of `
        + `${MIN_PRESSURE_USE * 100} to 100 % (the wall of a pressure pipe is ordinarily chosen for its pressure). Is it in ksi? `
        + `Then enter ${Object.entries(inKsi(args)).map(([key, value]) => `${key} ${short(value)}`).join(' and ')}: ${say({ ...args, ...inKsi(args) })}. `
        + 'A low pressure can be real: if it is in MPa, the numbers stand.'
      : null),
  };
};

/**
 * A note for a value that is ordinary as read and also ordinary in another unit. It appears only
 * when the verdict passes as read and would not pass in the other unit, `factor` times larger.
 */
const otherReading = ({ field, unit, other, factor, upTo, compute, verdict: [name, pass], when = () => true }) => ({
  note: args => {
    const value = args[field];
    if (!(value > 0) || exceeds(value, upTo) || !when(args)) return null;
    const passes = v => passesWith(compute, { ...args, [field]: v }, [name, pass]);
    if (!passes(value) || passes(value * factor)) return null;
    return `${field} is ${readAs(value, unit)}. If ${plain(value)} ${other} was meant, enter ${plain(value * factor)}: `
      + 'the verdict is then not a pass. Both readings are ordinary, so no warning is given.';
  },
});

/** [check, warning] for inputs whose size is out of the ordinary. Relations are read only when every range is met. */
function unitFindings(tool, args) {
  const checks = tool.unitChecks || [];
  const found = (some, warn) => checks.filter(some).map(c => [c, warn(c)]).filter(([, text]) => text);
  const ranges = found(c => c.low !== undefined, c => rangeWarning(c, args));
  return ranges.length ? ranges : found(c => c.relation, c => c.relation(args));
}

const unitWarnings = (tool, args) => unitFindings(tool, args).map(([, text]) => text);

/**
 * Advice on units to follow a refusal, from the checks with a `rule` that are not met, without the values given.
 * The arguments may be malformed, so a check that cannot read them says nothing.
 */
function refusalAdvice(tool, args) {
  if (!args || typeof args !== 'object' || Array.isArray(args)) return '';
  const advice = (tool.unitChecks || []).map(check => {
    if (!check.rule) return null;
    try {
      if (check.low === undefined) return check.relation(args) && check.rule;
      return outOfRange(check, args) && `Check the ${check.what || 'unit'} of ${check.field}: it is read in ${check.unit} and is ordinarily `
        + `${rangeText(check)}. ${check.rule === true ? check.hint : check.rule}`;
    } catch { return null; }
  }).filter(Boolean);
  return advice.length ? ` ${advice.join(' ')}` : '';
}

// Fields are declared by the tool, never by the caller. Older replies can lack a group.
function verdictValue(result, field) {
  const [key, sub] = field.split('.');
  return sub ? result[key]?.[sub] : result[key];
}

/**
 * The passing verdicts of `result` that a unit in doubt withholds: those of tool.verdicts whose field holds its
 * pass value while a unit finding on `args` does not hold in both readings. `args` are arguments the tool's input
 * schema accepted; `findings` defaults to the findings on `args`.
 */
function inDoubtPasses(tool, args, result, findings = unitFindings(tool, args)) {
  const doubtful = findings.filter(([check]) => !check.holds?.(args));
  return (tool.verdicts || []).filter(v => verdictValue(result, v.field) === v.pass
    && doubtful.some(([check]) => !check.valuesForVerdict
      || outOfRange(check, args, check.valuesForVerdict(args, result, v.field))));
}

/** A copy of `result` with each verdict in `passing` withheld: text becomes CHECK_UNITS and true/false becomes null. */
function withhold(passing, result) {
  const copy = { ...result };
  for (const { field, pass } of passing) {
    const [key, sub] = field.split('.');
    const value = typeof pass === 'string' ? CHECK_UNITS : null;
    if (!sub) copy[key] = value;
    else {
      copy[key] = { ...copy[key], [sub]: value };
      // A reason for a pass can itself say that no further check is needed.
      if (sub === 'status' && copy[key].reason) copy[key].reason = WITHHELD_WARNING;
    }
  }
  return copy;
}

/** The outcome of tool.compute with unit warnings first and any passing verdict withheld. */
function applyUnitCheck(tool, args, outcome) {
  const checks = tool.unitChecks || [];
  const ordinary = checks.filter(c => c.low !== undefined).map(c => `${c.field} ${rangeText(c)}`)
    .concat(checks.map(c => c.ordinary).filter(Boolean));
  const validity = ordinary.length ? [...outcome.validity_range,
    `Ordinary ranges, outside which the result carries a unit warning: ${ordinary.join('; ')}.`]
    : outcome.validity_range;
  const assumptions = [...checks.map(c => c.note?.(args)).filter(Boolean), ...valuesAsRead(tool, args), ...outcome.assumptions];
  const findings = unitFindings(tool, args);
  const warnings = findings.map(([, text]) => text);
  if (!warnings.length) return { ...outcome, assumptions, validity_range: validity };
  const passing = inDoubtPasses(tool, args, outcome.result, findings);
  const result = withhold(passing, outcome.result);
  return {
    ...outcome,
    result,
    assumptions,
    validity_range: validity,
    warnings: [...warnings, ...(passing.length ? [WITHHELD_WARNING] : []), ...outcome.warnings],
  };
}

// Ranges that several pipe tools share.
const PIPE_DIAMETER_M = {
  field: 'outside_diameter_m', unit: 'm', low: 0.02, high: 2.1,
  basis: 'ASME B36.10M steel pipe of NPS 1/2 is 0.0213 m and of NPS 80 is 2.032 m',
  hint: 'A diameter in inches must be multiplied by 0.0254 and in mm divided by 1000.',
  rule: true,
};
const PIPE_WALL_M = {
  field: 'wall_thickness_m', unit: 'm', low: 0.0015, high: 0.1,
  basis: 'NPS 1/2 Schedule 5 pipe has a 1.65 mm wall and the heaviest line pipe about 100 mm',
  hint: 'A wall in inches must be multiplied by 0.0254 and in mm divided by 1000.',
  rule: true,
};
const SMYS_MPA = {
  field: 'smys_mpa', unit: 'MPa', low: 170, high: 1100,
  basis: 'API 5L Grade A25 is 172 MPa and the strongest 150 ksi casing is 1034 MPa',
  hint: 'A strength in ksi must be multiplied by 6.895.',
};
const SMTS_MPA = {
  field: 'smts_mpa', unit: 'MPa', low: 300, high: 1300,
  basis: 'API 5L Grade A25 is 310 MPa and the strongest 150 ksi casing is about 1100 MPa',
  hint: 'A strength in ksi must be multiplied by 6.895.',
};
// The schema refuses a modulus outside 100,000 to 300,000 MPa, where a value in ksi (about 30,000) or GPa (about 200) falls;
// the rule then names the unit. The range equals the schema, so an accepted value carries no warning.
const STEEL_MODULUS_MPA = {
  field: 'youngs_modulus_mpa', unit: 'MPa', low: 100000, high: 300000,
  basis: 'carbon steels have a modulus of about 200,000 to 210,000 MPa',
  hint: 'A modulus in ksi must be multiplied by 6.895 and in GPa by 1000.',
  rule: true,
};
const internalPressure = field => ({
  field, unit: 'MPa', low: 0.1, high: 140,
  basis: '0.1 MPa is 1 bar and the 20 ksi class of high-pressure equipment is 138 MPa',
  hint: 'A pressure in bar must be divided by 10 and in psi by 145.',
});
const externalPressure = field => ({
  field, unit: 'MPa', low: 0.01, high: 45,
  basis: 'sea water gives 0.01 MPa at 1 m and 45 MPa at about 4,500 m',
  hint: 'A pressure in bar must be divided by 10 and in psi by 145.',
});
// Depths of 1 to 4 m are ordinary near shore and 1 to 4 km are ordinary offshore: kilometreNote tells the reader.
const WATER_DEPTH = {
  unit: 'm', low: 1, high: 4000,
  basis: 'shore approaches start in about 1 m of water and the deepest pipelines lie at about 3,000 m',
  hint: 'A depth in km must be multiplied by 1000.',
};
const kilometreNote = (field, compute, verdict) => otherReading({
  field, unit: 'm', other: 'km', factor: 1000, upTo: WATER_DEPTH.high / 1000, compute, verdict,
});
const WATER_DENSITY = {
  field: 'water_density_kg_m3', unit: 'kg/m3', low: 950, high: 1100,
  basis: 'fresh water at 100 °C is 958 kg/m3 and sea water is 1020 to 1030 kg/m3',
  hint: 'A density in t/m3, or a specific gravity, must be multiplied by 1000.',
};

module.exports = {
  CHECK_UNITS, WITHHELD_WARNING, unitWarnings, applyUnitCheck, inDoubtPasses, withhold, verdictValue, refusalAdvice, declaredUnit, short, resultFor, passesWith, MPA_PER_KSI, pressureInKsi,
  PIPE_DIAMETER_M, PIPE_WALL_M, SMYS_MPA, SMTS_MPA, STEEL_MODULUS_MPA, WATER_DEPTH, WATER_DENSITY, otherReading, readAs, kilometreNote, internalPressure, externalPressure,
};
