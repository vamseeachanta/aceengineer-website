'use strict';

// Warns when the size of an input suggests that it was entered in another unit.
//
// A tool lists `unitChecks`. Each entry is either
//   { field, unit, low, high, hint, basis, value? }  an ordinary range for one quantity, or
//   { relation: args => message or null }            a comparison between inputs.
// `basis` states where the range comes from: a source or a physical argument. The range is
// what is ordinary, not what is possible, so a value outside it is calculated, not refused.
// Zero is zero in every unit and is never reported.
//
// A tool with a verdict lists `verdicts: [{ field, pass }]`. A passing verdict is withheld
// when a unit is in doubt: text becomes CHECK_UNITS and true/false becomes null. A failing
// verdict and every number stay as calculated.

const { atMost, atLeast } = require('./limits');

const CHECK_UNITS = 'CHECK_UNITS';
const WITHHELD_WARNING = 'The passing verdict is withheld until the units are confirmed. '
  + 'The numbers are calculated from the values as entered.';

const rangeText = c => `${c.low} to ${c.high} ${c.unit}`;

function rangeWarning(check, args) {
  const given = check.value ? check.value(args) : args[check.field];
  const sizes = (Array.isArray(given) ? given : [given])
    .filter(v => typeof v === 'number' && v !== 0).map(Math.abs);
  const low = sizes.some(v => !atLeast(v, check.low));
  const high = sizes.some(v => !atMost(v, check.high));
  if (!low && !high) return null;
  return `Check the unit of ${check.field}. It is read in ${check.unit}, and the value is ${low ? 'below' : 'above'} the `
    + `ordinary range of ${rangeText(check)} (${check.basis}). ${check.hint}`;
}

/** Warnings for inputs whose size is out of the ordinary. Relations are read only when every range is met. */
function unitWarnings(tool, args) {
  const checks = tool.unitChecks || [];
  const ranges = checks.filter(c => !c.relation).map(c => rangeWarning(c, args)).filter(Boolean);
  if (ranges.length) return ranges;
  return checks.filter(c => c.relation).map(c => c.relation(args)).filter(Boolean);
}

/** The outcome of tool.compute with unit warnings first and any passing verdict withheld. */
function applyUnitCheck(tool, args, outcome) {
  const checks = (tool.unitChecks || []).filter(c => !c.relation);
  const validity = checks.length ? [...outcome.validity_range,
    `Ordinary ranges, outside which the result carries a unit warning: ${checks.map(c => `${c.field} ${rangeText(c)}`).join('; ')}.`]
    : outcome.validity_range;
  const warnings = unitWarnings(tool, args);
  if (!warnings.length) return { ...outcome, validity_range: validity };
  const passing = (tool.verdicts || []).filter(v => outcome.result[v.field] === v.pass);
  const result = { ...outcome.result };
  for (const v of passing) result[v.field] = typeof v.pass === 'string' ? CHECK_UNITS : null;
  return {
    ...outcome,
    result,
    validity_range: validity,
    warnings: [...warnings, ...(passing.length ? [WITHHELD_WARNING] : []), ...outcome.warnings],
  };
}

// Ranges that several pipe tools share.
const PIPE_DIAMETER_M = {
  field: 'outside_diameter_m', unit: 'm', low: 0.02, high: 1.5,
  basis: 'steel line pipe runs from NPS 1/2, 0.021 m, to NPS 56, 1.42 m',
  hint: 'A diameter in inches must be multiplied by 0.0254.',
};
const PIPE_WALL_M = {
  field: 'wall_thickness_m', unit: 'm', low: 0.002, high: 0.1,
  basis: 'line pipe walls run from about 2 mm to 100 mm',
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
  field, unit: 'MPa', low: 0.1, high: 45,
  basis: 'sea water gives 0.1 MPa at 10 m and 45 MPa at about 4,500 m',
  hint: 'A pressure in bar must be divided by 10 and in psi by 145.',
});
const COLLAPSE_DEPTH_M = {
  field: 'water_depth_m', unit: 'm', low: 10, high: 4000,
  basis: 'at less than 10 m the external pressure is below 1 bar and cannot govern collapse',
  hint: 'A depth in km must be multiplied by 1000.',
};
const WATER_DENSITY = {
  field: 'water_density_kg_m3', unit: 'kg/m3', low: 950, high: 1100,
  basis: 'fresh water at 100 °C is 958 kg/m3 and sea water is 1020 to 1030 kg/m3',
  hint: 'A density in t/m3, or a specific gravity, must be multiplied by 1000.',
};

module.exports = {
  CHECK_UNITS, WITHHELD_WARNING, unitWarnings, applyUnitCheck,
  PIPE_DIAMETER_M, PIPE_WALL_M, SMYS_MPA, SMTS_MPA, COLLAPSE_DEPTH_M, WATER_DENSITY, internalPressure, externalPressure,
};
