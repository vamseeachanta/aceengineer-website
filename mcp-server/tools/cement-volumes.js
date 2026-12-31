'use strict';

// Port of digitalmodel.well.drilling.cementing.PrimaryCementing (plan and top_of_cement_ft): volume balances for one
// uniform hole and casing string, with the same order of arithmetic. Placement pressures are not ported.
const { RefusedInput } = require('./common');
const { below } = require('../limits');

// pi d^2 / 4 [in^2] x 12 [in/ft] / (42 x 231) [in^3/bbl], digitalmodel cementing._CAPACITY_FACTOR.
const CAPACITY_FACTOR = 3.0 * Math.PI / (42.0 * 231.0);

const num = (exclusive, description) => ({
  type: 'number', ...(exclusive ? { exclusiveMinimum: 0 } : { minimum: 0 }), description,
});

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['hole_in', 'casing_od_in', 'casing_id_in', 'shoe_ft', 'collar_ft', 'excess', 'toc_ft', 'spacer_ft'],
  properties: {
    hole_in: num(true, '[in]'),
    casing_od_in: num(true, '[in]'),
    casing_id_in: num(true, '[in]'),
    shoe_ft: num(true, 'MD [ft]'),
    collar_ft: num(false, 'MD [ft]'),
    excess: num(false, 'annular [fraction]'),
    toc_ft: num(false, 'MD [ft]'),
    spacer_ft: num(false, '[ft]'),
    slurry_bbl: num(false, 'optional [bbl]'),
  },
};

function crossCheck(a) {
  if (!below(a.casing_id_in, a.casing_od_in)) return 'casing_id_in must be less than casing_od_in';
  if (!below(a.casing_od_in, a.hole_in)) return 'hole_in must be greater than casing_od_in';
  if (a.collar_ft > a.shoe_ft) return 'collar_ft must not be deeper than shoe_ft';
  if (a.toc_ft > a.shoe_ft) return 'toc_ft must not be deeper than shoe_ft';
  if (a.spacer_ft > a.shoe_ft) return 'spacer_ft must not exceed shoe_ft';
  return null;
}

function topOfCement(slurry, shoe, track, effective) {
  const maximum = track + effective * shoe;
  const close = (x, y) => Math.abs(x - y) <= 1e-12 * Math.max(Math.abs(x), Math.abs(y));
  if (slurry < track && !close(slurry, track)) throw new RefusedInput('slurry_bbl cannot fill the shoe track');
  if (slurry > maximum && !close(slurry, maximum)) {
    throw new RefusedInput('slurry_bbl exceeds the shoe track plus the annulus to surface');
  }
  return Math.max(0, Math.min(shoe, shoe - (slurry - track) / effective));
}

function compute(a) {
  const { hole_in: dh, casing_od_in: od, casing_id_in: id, shoe_ft: shoe, collar_ft: collar, excess: x,
    toc_ft: toc, spacer_ft: spacer } = a;
  const bore = CAPACITY_FACTOR * id * id;
  const annular = CAPACITY_FACTOR * (dh - od) * (dh + od);
  const effective = annular * (1.0 + x);
  const track = bore * (shoe - collar);
  const nominal = annular * (shoe - toc);
  const excess = nominal * x;
  const result = {
    nominal_annular_slurry_bbl: nominal,
    annular_excess_bbl: excess,
    shoe_track_bbl: track,
    total_slurry_bbl: nominal + excess + track,
    spacer_bbl: effective * spacer,
    displacement_to_bump_bbl: bore * collar,
  };
  if (![bore, effective, shoe * (bore + effective), ...Object.values(result)].every(Number.isFinite)) {
    throw new RefusedInput('The cement volumes fall outside the numeric range of this tool');
  }
  if (a.slurry_bbl !== undefined) result.top_of_cement_from_slurry_ft = topOfCement(a.slurry_bbl, shoe, track, effective);
  const warnings = [];
  if (x === 0) warnings.push('excess is 0: the slurry fills the nominal hole diameter with no allowance for washout.');
  if (collar === shoe) warnings.push('collar_ft equals shoe_ft: there is no shoe track, so no slurry is left inside the casing.');
  if (spacer > toc) warnings.push('spacer_ft is longer than the annulus above toc_ft: the spacer would reach surface.');
  return {
    result,
    method: 'Circular area times length in barrels: capacity = (π/4) d² × 12 / (42 × 231) bbl/ft with d in inches. Annular '
      + 'capacity uses (D_hole - D_od)(D_hole + D_od) and is multiplied by (1 + excess); the casing bore uses D_id² without '
      + 'excess. Slurry = annulus from toc_ft to shoe_ft plus excess plus the shoe track (bore from collar_ft to shoe_ft). '
      + 'Spacer = effective annular capacity × spacer_ft. Displacement = bore capacity × collar_ft. Top of cement from '
      + 'slurry_bbl inverts the same balance.',
    references: [
      'Primary cementing volume balance for one hole and casing string, as implemented by digitalmodel '
        + 'well.drilling.cementing.PrimaryCementing; geometry only, no code clause',
    ],
    assumptions: [
      'Screening only. This is not a cement job design, a barrier verification or an approval.',
      'One uniform hole diameter and one casing string from surface to the shoe; depths are measured along the casing.',
      'excess is the user\'s fractional increase of the nominal annular capacity; it sizes slurry and spacer and the top of '
        + 'cement inversion, not the casing bore. No default excess, spacer or cement length is assumed.',
      'Incompressible fluids, complete displacement and no losses.',
    ],
    validity_range: [
      'Excludes multi-section annuli, rat hole, surface lines, cement returns, mixing, contamination and bond quality.',
      'Placement pressures (digitalmodel placement_pressures) are not part of this tool.',
    ],
    warnings,
  };
}

const EXAMPLE = {
  hole_in: 12.25, casing_od_in: 9.625, casing_id_in: 8.681, shoe_ft: 10000, collar_ft: 9920,
  excess: 0.2, toc_ft: 8000, spacer_ft: 500,
};

module.exports = {
  name: 'cement_volumes',
  title: 'Primary cementing slurry, spacer and displacement volumes for one casing string',
  description: 'Cement slurry, spacer and displacement (bbl) for one casing string in one hole size, with annular excess; '
    + 'top of cement from a slurry volume. Geometry only.',
  listDescription: 'Cement slurry, spacer, displacement (bbl); top of cement.',
  inputSchema,
  crossCheck,
  compute,
  portedFrom: ['digitalmodel.well.drilling.cementing.PrimaryCementing'],
  source: 'mcp-server/tools/cement-volumes.js',
  links: {},
  example: EXAMPLE,
  evidence: {
    checked_against: {
      check_kind: 'hand calculation only',
      comparator: 'The tool example worked by hand: annular capacity (12.25² - 9.625²) × 3π / 9702 = 0.0557811 bbl/ft; nominal '
        + 'slurry 0.0557811 × 2000 = 111.562 bbl, excess 22.312 bbl; bore capacity 8.681² × 3π / 9702 = 0.0732065 bbl/ft, shoe '
        + 'track × 80 ft = 5.857 bbl; total 139.731 bbl; spacer 0.0669373 × 500 = 33.469 bbl; displacement 0.0732065 × 9920 = '
        + '726.208 bbl. '
        + 'Parity with digitalmodel well.drilling.cementing. No published worked example is pinned.',
    },
    known_limits: [
      'One hole size and one casing string: no tapered string, liner lap or multi-section annulus.',
      'Annular excess is the user\'s; no washout or caliper value is built in.',
      'Displacement ends at the float collar and excludes surface lines and compressibility.',
      'Placement pressures and fracture margin are not calculated here.',
    ],
  },
  catalog: {
    label: { text: 'cement volumes', intro: 'size primary cementing slurry, spacer and displacement for one casing string' },
    page: {
      summary: 'Primary cementing volume balance for one casing string in one hole size, in barrels: nominal annular slurry, '
        + 'the user\'s annular excess, the shoe track, total slurry, spacer and displacement to the float collar, and the '
        + 'top of cement for a given slurry volume. Geometry only: not a cement job design or barrier verification.',
      basis: 'Circular area times length, as implemented by digitalmodel. No code clause',
      example: 'A casing of 9.625 in OD and 8.681 in ID is set at 10,000 ft MD in a 12.25 in hole with the float collar at '
        + '9,920 ft. With an annular excess of 0.2, a target top of cement at 8,000 ft and 500 ft of spacer in the annulus, how much '
        + 'slurry, spacer and displacement are needed?',
    },
  },
};
