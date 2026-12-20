'use strict';

// Port of digitalmodel.well.drilling.casing_seats.kick_tolerance for one open-hole section,
// with the same order of arithmetic. The mud weight and the required fracture gradient follow
// select_casing_seats in the same module: pore + trip margin, and mud weight + kick margin.
const { RefusedInput } = require('./common');
const { atLeast, below, exceeds } = require('../limits');
const { otherReading } = require('../unit-check');

const PPG_TO_PSI_PER_FT = 0.052; // digitalmodel casing_seats.PPG_TO_PSI_PER_FT
const ANNULAR_CAPACITY_DIVISOR = 1029.4; // digitalmodel casing_seats.ANNULAR_CAPACITY_DIVISOR
const PPG_PER_SG = 8.3454; // fresh water at 4 °C, 1000 kg/m3
const BBL_PER_M3 = 6.2898;
const NO_DEFAULT = 'Required: there is no default';

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['shoe_depth_ft', 'section_bottom_depth_ft', 'pore_emw_at_bottom_ppg', 'fracture_emw_at_shoe_ppg', 'trip_margin_ppg',
    'kick_margin_ppg', 'kick_intensity_ppg', 'influx_density_ppg', 'hole_diameter_in', 'pipe_diameter_in', 'minimum_volume_bbl'],
  properties: {
    shoe_depth_ft: { type: 'number', minimum: 1, maximum: 40000, description: 'True vertical depth of the casing shoe at the top of the open hole [ft], from the same datum as the bottom' },
    section_bottom_depth_ft: { type: 'number', minimum: 1, maximum: 40000, description: 'True vertical depth of the bottom of the open-hole section, where the kick enters [ft]' },
    pore_emw_at_bottom_ppg: { type: 'number', minimum: 1, maximum: 30, description: 'Pore pressure at the section bottom as equivalent mud weight [ppg]' },
    fracture_emw_at_shoe_ppg: { type: 'number', minimum: 1, maximum: 30, description: 'Fracture gradient at the shoe as equivalent mud weight [ppg]. It must be the lowest in the open hole' },
    trip_margin_ppg: { type: 'number', minimum: 0, maximum: 10, description: `Trip margin added to the pore pressure to give the mud weight [ppg]. ${NO_DEFAULT}` },
    kick_margin_ppg: { type: 'number', minimum: 0, maximum: 10, description: `Kick margin that the shoe fracture gradient must hold above the mud weight [ppg]. ${NO_DEFAULT}` },
    kick_intensity_ppg: { type: 'number', minimum: 0, maximum: 10, description: 'Design kick intensity: formation pressure in excess of the mud weight, not of the pore pressure [ppg]. '
      + `0 is a swabbed kick. ${NO_DEFAULT}` },
    influx_density_ppg: { type: 'number', minimum: 0, maximum: 20, description: `Density of the influx at bottom-hole conditions [ppg]. ${NO_DEFAULT}` },
    hole_diameter_in: { type: 'number', minimum: 1, maximum: 60, description: 'Open-hole diameter [in]' },
    pipe_diameter_in: { type: 'number', minimum: 0.5, maximum: 48, description: 'Outside diameter of the pipe opposite the influx [in]. Use the drill collar diameter for an influx beside the collars' },
    minimum_volume_bbl: { type: 'number', minimum: 0, maximum: 10000, description: `Smallest influx volume that the section must tolerate [bbl]. ${NO_DEFAULT}` },
  },
};

const marginCheck = (field, high, basis) => ({
  field, unit: 'ppg', low: 0.1, high, basis,
  hint: 'A value in specific gravity must be multiplied by 8.345, in psi/ft divided by 0.052 and in kg/m3 divided by 119.8.',
});
const depthCheck = field => ({
  field, unit: 'ft', low: 200, high: 40000,
  basis: 'surface casing is set from a few hundred feet and the deepest wells reach about 40,000 ft',
  hint: 'A depth in m must be multiplied by 3.281 and in km by 3281.',
});

const unitChecks = [
  depthCheck('shoe_depth_ft'),
  depthCheck('section_bottom_depth_ft'),
  {
    field: 'pore_emw_at_bottom_ppg', unit: 'ppg', low: 3, high: 20,
    basis: 'fresh water is 8.3 ppg, strongly depleted reservoirs fall to a few ppg and the overburden is about 19 ppg',
    hint: 'A specific gravity must be multiplied by 8.345, a gradient in psi/ft divided by 0.052 and a density in kg/m3 divided by 119.8.',
  },
  {
    field: 'fracture_emw_at_shoe_ppg', unit: 'ppg', low: 5, high: 22,
    basis: 'fracture gradients lie between the pore pressure and a little above the overburden of about 19 ppg',
    hint: 'A specific gravity must be multiplied by 8.345, a gradient in psi/ft divided by 0.052 and a density in kg/m3 divided by 119.8.',
  },
  marginCheck('trip_margin_ppg', 5, 'trip margins are some tenths of a ppg, and the overbalance on a depleted zone can be a few ppg'),
  marginCheck('kick_margin_ppg', 3, 'kick margins are some tenths of a ppg to about 1 ppg'),
  marginCheck('kick_intensity_ppg', 3, 'design kick intensities run from some tenths of a ppg to about 2 ppg'),
  {
    field: 'influx_density_ppg', unit: 'ppg', low: 0.2, high: 11,
    basis: 'methane at about 500 psi is 0.2 ppg, gas at depth is about 2 ppg and concentrated brine is about 11 ppg',
    hint: 'A gradient in psi/ft must be divided by 0.052 and a density in kg/m3 by 119.8.',
  },
  {
    field: 'hole_diameter_in', unit: 'in', low: 2.5, high: 42,
    basis: 'holes run from slim sidetracks of about 3 in to conductor holes of 42 in',
    hint: 'A diameter in mm must be divided by 25.4.',
  },
  {
    field: 'pipe_diameter_in', unit: 'in', low: 1, high: 20,
    basis: 'coiled tubing starts at 1 in, drill collars reach about 11 in and casing used as drill string about 20 in',
    hint: 'A diameter in mm must be divided by 25.4.',
  },
  {
    field: 'minimum_volume_bbl', unit: 'bbl', low: 1, high: 500,
    basis: '1 bbl is about the smallest gain that a pit measurement shows, and 500 bbl is the size of a whole mud pit',
    hint: 'A volume in m3 must be multiplied by 6.29, in gallons divided by 42 and in litres divided by 159.',
  },
  // Small margins in ppg are also ordinary in specific gravity, and small volumes in bbl are also ordinary in m3.
  ...['trip_margin_ppg', 'kick_margin_ppg', 'kick_intensity_ppg'].map(field => otherReading({
    field, unit: 'ppg', other: 'specific gravity', factor: PPG_PER_SG, upTo: 0.2, compute, verdict: ['pass_fail', 'PASS'],
  })),
  otherReading({ field: 'minimum_volume_bbl', unit: 'bbl', other: 'm3', factor: BBL_PER_M3, upTo: 16, compute, verdict: ['pass_fail', 'PASS'] }),
];

function crossCheck(args) {
  if (!below(args.shoe_depth_ft, args.section_bottom_depth_ft)) return 'shoe_depth_ft must be less than section_bottom_depth_ft';
  if (!below(args.pipe_diameter_in, args.hole_diameter_in)) return 'pipe_diameter_in must be less than hole_diameter_in';
  if (!below(args.influx_density_ppg, args.pore_emw_at_bottom_ppg + args.trip_margin_ppg)) {
    return 'influx_density_ppg must be less than the mud weight (pore_emw_at_bottom_ppg + trip_margin_ppg)';
  }
  return null;
}

function compute(args) {
  const { shoe_depth_ft: shoe, section_bottom_depth_ft: bottom, fracture_emw_at_shoe_ppg: fracture, kick_intensity_ppg: intensity,
    minimum_volume_bbl: minimum } = args;
  const mud = args.pore_emw_at_bottom_ppg + args.trip_margin_ppg;
  const required = mud + args.kick_margin_ppg;
  const margin = shoe * (fracture - mud);
  const demand = bottom * intensity;
  let available = margin - demand;
  if (Math.abs(available) <= 1e-9) available = 0; // as digitalmodel: cancellation at the limit is zero
  const height = Math.max(0, available / (mud - args.influx_density_ppg));
  const capacity = (args.hole_diameter_in ** 2 - args.pipe_diameter_in ** 2) / ANNULAR_CAPACITY_DIVISOR;
  const volume = height * capacity;
  const open = bottom - shoe;
  if (![mud, required, margin, height, capacity, volume, open].every(Number.isFinite)) {
    throw new RefusedInput('Kick tolerance falls outside the numeric range of this screen');
  }
  if (atLeast(height, open)) {
    throw new RefusedInput('The influx height limit reaches the casing shoe. Once the influx fills the open hole, the static shoe pressure no '
      + 'longer rises with volume, so this method has no volume limit to report. This is neither a pass nor a fail: such a section needs a '
      + 'surface or casing pressure criterion. If this is not expected, check shoe_depth_ft, section_bottom_depth_ft and fracture_emw_at_shoe_ppg');
  }
  // Nothing left at the shoe after the kick intensity, or no more than rounding, is no tolerance, whatever the minimum volume.
  const noTolerance = height === 0 || !exceeds(margin, demand);
  const volumeHolds = !noTolerance && atLeast(volume, minimum);
  const marginHolds = atLeast(fracture, required);
  const warnings = [];
  if (noTolerance) {
    warnings.push('NO KICK TOLERANCE: at this kick intensity the shoe reaches its fracture pressure at shut-in with no influx volume. The section fails for every minimum volume.');
  } else if (!volumeHolds) warnings.push('The kick tolerance is below minimum_volume_bbl: the section fails.');
  if (!marginHolds) {
    warnings.push('The fracture gradient at the shoe is below the mud weight plus the kick margin: the shoe is too shallow for this section, and the section fails.');
  }
  if (minimum === 0) warnings.push('minimum_volume_bbl is 0, so the volume check shows only whether there is any tolerance. Supply the volume that the rig can detect and shut in.');
  if (intensity === 0) warnings.push('kick_intensity_ppg is 0: the result covers a swabbed kick only, not a formation pressure above the mud weight.');
  return {
    result: {
      mud_weight_ppg: mud,
      required_fracture_emw_ppg: required,
      shoe_margin_psi: PPG_TO_PSI_PER_FT * margin,
      zero_volume_kick_intensity_ppg: margin / bottom,
      open_hole_length_ft: open,
      annular_capacity_bbl_ft: capacity,
      influx_height_ft: height,
      kick_tolerance_bbl: volume,
      minimum_volume_bbl: minimum,
      no_tolerance: noTolerance,
      shoe_margin_pass_fail: marginHolds ? 'PASS' : 'FAIL',
      volume_pass_fail: volumeHolds ? 'PASS' : 'FAIL',
      pass_fail: marginHolds && volumeHolds ? 'PASS' : 'FAIL',
    },
    method: 'Mud weight MW = pore + trip margin. Shoe margin = 0.052 D_shoe (FG - MW) psi. Kick intensity at zero volume = D_shoe (FG - MW) / D_bottom. '
      + 'Influx height H = (D_shoe (FG - MW) - D_bottom KI) / (MW - ρ_influx) ft, and no tolerance when H <= 0. Kick tolerance = H (D_hole² - D_pipe²) / 1029.4 bbl. '
      + 'pass_fail is PASS only when FG at the shoe is at least MW + kick margin and the kick tolerance is above zero and at least the minimum volume.',
    references: ['Static single-bubble kick tolerance of a vertical well, as implemented by digitalmodel kick_tolerance. No standard or clause is cited: digitalmodel lists the citation as still to be confirmed'],
    citations: [{
      code_id: 'digitalmodel', publisher: 'digitalmodel', revision: '942b6eb0459b4a5e2178dd885e2d9ceb0cd583b7',
      section: 'well.drilling.casing_seats.kick_tolerance',
      note: 'Standard oilfield method. No code clause or edition is claimed. The rounded factors 0.052 psi/ft per ppg and 1029.4 in2 ft/bbl are used.',
    }],
    assumptions: [
      'Screening only. This is not an operational casing programme or a well-control approval.',
      'Vertical well, static shut-in, and one undispersed influx bubble at the bit. All depths are true vertical from one datum.',
      'The fracture gradient at the shoe is the lowest in the open hole. A weaker zone below the shoe is not checked.',
      'One annulus between one hole and one pipe diameter along the whole influx.',
      'The margins, kick intensity, influx density and minimum volume are the user\'s. The tool has no default for them and does not judge them. Record the basis of each with the result.',
    ],
    validity_range: [
      'Excludes gas expansion and migration, temperature, circulation and choke pressure, riser margin, well deviation and casing or wellhead strength.',
      'One open-hole section per call. An influx that would reach the shoe is refused, because this method then has no volume limit.',
      'Tool limits are 1 to 40000 ft, 1 to 30 ppg for pore and fracture gradients, 0 to 10 ppg for margins and kick intensity, 0 to 20 ppg influx density, '
        + '1 to 60 in hole, 0.5 to 48 in pipe and 0 to 10000 bbl.',
    ],
    warnings,
  };
}

module.exports = {
  name: 'casing_kick_tolerance',
  title: 'Static kick tolerance of one open-hole section',
  description:
    'Screen the static kick tolerance of one open-hole section below a casing shoe: vertical well, single influx bubble at the bit. '
    + 'Returns the shoe margin in psi, the kick intensity at zero volume in ppg, the influx height in ft and the kick tolerance in bbl, compared with '
    + 'a minimum volume. A section with no tolerance is a FAIL. Supply shoe and bottom depth in ft, pore and fracture gradients, trip margin, kick margin, '
    + 'kick intensity and influx density in ppg, hole and pipe diameters in inches, and the minimum volume in bbl. The margins, kick intensity, influx '
    + 'density and minimum volume have no defaults: ask the user. Not a casing programme or a well-control approval. Screening result only. '
    + 'Show the notice in the result word for word.',
  inputSchema,
  crossCheck,
  compute,
  unitChecks,
  verdicts: [
    { field: 'pass_fail', pass: 'PASS' },
    { field: 'volume_pass_fail', pass: 'PASS' },
    { field: 'shoe_margin_pass_fail', pass: 'PASS' },
  ],
  portedFrom: [
    'digitalmodel.well.drilling.casing_seats.kick_tolerance',
    'digitalmodel.well.drilling.casing_seats.select_casing_seats',
  ],
  source: 'mcp-server/tools/casing-kick-tolerance.js',
  links: {},
  example: {
    shoe_depth_ft: 8800, section_bottom_depth_ft: 12000, pore_emw_at_bottom_ppg: 15, fracture_emw_at_shoe_ppg: 16, trip_margin_ppg: 0.5,
    kick_margin_ppg: 0.5, kick_intensity_ppg: 0.25, influx_density_ppg: 2, hole_diameter_in: 12.25, pipe_diameter_in: 5, minimum_volume_bbl: 10,
  },
  // Text for the generated tool lists (see mcp-server/catalog.js).
  catalog: {
    instructions: {
      text: 'static kick tolerance of one open-hole section',
    },
    label: {
      text: 'kick tolerance',
      intro: 'screen the kick tolerance below a casing shoe',
    },
    page: {
      summary:
        'Static kick tolerance in bbl of one open-hole section in a vertical well, for a single influx bubble at the bit, with the '
        + 'shoe margin in psi and the kick intensity at zero volume. The margins, kick intensity, influx density and minimum volume '
        + 'are required. A section with no tolerance fails. Screening only: not a casing programme or a well-control approval.',
      basis: 'Static single-bubble method as implemented by digitalmodel. No standard is cited',
      example:
        'The casing shoe is at 8,800 ft and the 12.25 in section ends at 12,000 ft, both true vertical. Pore pressure at the bottom is 15 ppg and '
        + 'the fracture gradient at the shoe is 16 ppg. Use a trip margin and a kick margin of 0.5 ppg each, a kick intensity of 0.25 ppg, '
        + 'an influx of 2 ppg and 5 in pipe. Does the section tolerate a 10 bbl influx?',
    },
  },
};
