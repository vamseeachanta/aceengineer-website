'use strict';

// Warns when the size of an input suggests that it was entered in another unit.
//
// A tool lists `unitChecks`. Each entry is either
//   { field, unit, low, high, hint, basis, value? }  an ordinary range for one quantity, or
//   { relation: args => message or null, ordinary }  a comparison between inputs, which can see a slip that
//                                                    leaves every value in its range, or
//   { note: args => sentence or null }               a second reading that cannot be told from a correct entry.
// A note is an assumption, not a warning, and withholds nothing. `ordinary` describes a relation in validity_range.
// A relation with `field` and `unit` has its value repeated with those of the ranges.
// `basis` states where the range comes from: a source or a physical argument. The range is
// what is ordinary, not what is possible, so a value outside it is calculated, not refused.
// Zero is zero in every unit and is never reported.
//
// A tool with a verdict lists `verdicts: [{ field, pass }]`. A passing verdict is withheld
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

function rangeWarning(check, args) {
  const given = check.value ? check.value(args) : args[check.field];
  const sizes = (Array.isArray(given) ? given : [given])
    .filter(v => typeof v === 'number' && v !== 0);
  const low = sizes.filter(v => !atLeast(Math.abs(v), check.low));
  const high = sizes.filter(v => !atMost(Math.abs(v), check.high));
  const outside = low.length ? low : high;
  if (!outside.length) return null;
  return `Check the unit of ${check.field}. It is read in ${check.unit}, and the value, ${readAs(outside[0], check.unit)}, is ${low.length ? 'below' : 'above'} the `
    + `ordinary range of ${rangeText(check)} (${check.basis}). ${check.hint}`;
}

/** Every checked input with the unit it was read in, so that a reader can compare it with the source. */
function valuesAsRead(checks, args) {
  const seen = checks.filter(c => c.field && c.unit).map(c => [c, args[c.field] ?? c.value?.(args)])
    .filter(([, value]) => value !== undefined && value !== null && !(typeof value === 'object' && !Array.isArray(value)))
    .map(([c, value]) => `${c.field} ${readAs(value, c.unit)}`);
  return seen.length ? [`Compare these values with the source: ${seen.join('; ')}. ${UNDETECTED}`] : [];
}

/**
 * A note for a value that is ordinary as read and also ordinary in another unit. It appears only
 * when the verdict passes as read and would not pass in the other unit, `factor` times larger.
 */
const otherReading = ({ field, unit, other, factor, upTo, compute, verdict: [name, pass], when = () => true }) => ({
  note: args => {
    const value = args[field];
    if (!(value > 0) || exceeds(value, upTo) || !when(args)) return null;
    const passes = v => {
      try { return compute({ ...args, [field]: v }).result[name] === pass; } catch (error) {
        if (error instanceof RefusedInput) return false;
        throw error;
      }
    };
    if (!passes(value) || passes(value * factor)) return null;
    return `${field} is ${readAs(value, unit)}. If ${plain(value)} ${other} was meant, enter ${plain(value * factor)}: `
      + 'the verdict is then not a pass. Both readings are ordinary, so no warning is given.';
  },
});

/** Warnings for inputs whose size is out of the ordinary. Relations are read only when every range is met. */
function unitWarnings(tool, args) {
  const checks = tool.unitChecks || [];
  const ranges = checks.filter(c => c.low !== undefined).map(c => rangeWarning(c, args)).filter(Boolean);
  if (ranges.length) return ranges;
  return checks.filter(c => c.relation).map(c => c.relation(args)).filter(Boolean);
}

/** The outcome of tool.compute with unit warnings first and any passing verdict withheld. */
function applyUnitCheck(tool, args, outcome) {
  const checks = tool.unitChecks || [];
  const ordinary = checks.filter(c => c.low !== undefined).map(c => `${c.field} ${rangeText(c)}`)
    .concat(checks.map(c => c.ordinary).filter(Boolean));
  const validity = ordinary.length ? [...outcome.validity_range,
    `Ordinary ranges, outside which the result carries a unit warning: ${ordinary.join('; ')}.`]
    : outcome.validity_range;
  const assumptions = [...checks.map(c => c.note?.(args)).filter(Boolean), ...valuesAsRead(checks, args), ...outcome.assumptions];
  const warnings = unitWarnings(tool, args);
  if (!warnings.length) return { ...outcome, assumptions, validity_range: validity };
  const passing = (tool.verdicts || []).filter(v => outcome.result[v.field] === v.pass);
  const result = { ...outcome.result };
  for (const v of passing) result[v.field] = typeof v.pass === 'string' ? CHECK_UNITS : null;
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
  hint: 'A diameter in inches must be multiplied by 0.0254.',
};
const PIPE_WALL_M = {
  field: 'wall_thickness_m', unit: 'm', low: 0.0015, high: 0.1,
  basis: 'NPS 1/2 Schedule 5 pipe has a 1.65 mm wall and the heaviest line pipe about 100 mm',
  hint: 'A wall in inches must be multiplied by 0.0254.',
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
  CHECK_UNITS, WITHHELD_WARNING, unitWarnings, applyUnitCheck,
  PIPE_DIAMETER_M, PIPE_WALL_M, SMYS_MPA, SMTS_MPA, WATER_DEPTH, WATER_DENSITY, otherReading, readAs, kilometreNote, internalPressure, externalPressure,
};
