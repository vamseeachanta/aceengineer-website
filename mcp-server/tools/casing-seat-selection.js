'use strict';

// Port of digitalmodel.well.drilling.casing_seats.select_casing_seats (bottom-up casing seats from a pore and
// fracture EMW profile), with the same order of arithmetic. Each selected seat also gets the static shoe margin and
// the zero-volume kick intensity of digitalmodel kick_tolerance; those two need no hole size or influx, so a seat can
// then be checked for volume with casing_kick_tolerance.
const { RefusedInput } = require('./common');
const { atMost, below, exceeds, same } = require('../limits');

const PPG_TO_PSI_PER_FT = 0.052; // digitalmodel casing_seats.PPG_TO_PSI_PER_FT
const MAX_SECTIONS = 100; // digitalmodel select_casing_seats max_sections default, a computational limit
const MAX_KNOTS = 50;
// Independent screening choice for fracture_gradient sections. Even with an open window, a sharp EMW
// change or TD just below a seat can produce a section shorter than this.
const MIN_SECTION_FT = 1;
// Depths and gradients in refusal text, without binary noise (12.600000000000001 -> 12.6).
const shown = x => Number(x.toPrecision(12));

const list = (min, max, description, minimumExclusive = false) => ({
  type: 'array', minItems: 2, maxItems: MAX_KNOTS, description,
  items: { type: 'number', ...(minimumExclusive ? { exclusiveMinimum: min } : { minimum: min }), maximum: max },
});

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['depths_ft', 'pore_ppg', 'fracture_ppg', 'td_ft', 'trip_margin_ppg', 'kick_margin_ppg'],
  properties: {
    depths_ft: list(0, 40000, 'TVD knots, increasing [ft]'),
    pore_ppg: list(0, 30, 'Pore EMW at each knot [ppg]', true),
    fracture_ppg: list(0, 30, 'Fracture EMW at each knot [ppg]', true),
    td_ft: { type: 'number', exclusiveMinimum: 0, maximum: 40000, description: 'TVD [ft]' },
    trip_margin_ppg: { type: 'number', minimum: 0, maximum: 10, description: 'MW above pore, no default [ppg]' },
    kick_margin_ppg: { type: 'number', minimum: 0, maximum: 10, description: 'FG above MW, no default [ppg]' },
  },
};

function crossCheck(a) {
  const n = a.depths_ft.length;
  if (a.pore_ppg.length !== n || a.fracture_ppg.length !== n) {
    return 'depths_ft, pore_ppg and fracture_ppg must have the same number of knots';
  }
  for (let i = 1; i < n; i += 1) {
    if (!(a.depths_ft[i] > a.depths_ft[i - 1])) return 'depths_ft must be strictly increasing';
  }
  for (let i = 0; i < n; i += 1) {
    if (a.fracture_ppg[i] < a.pore_ppg[i]) return `fracture_ppg must not be below pore_ppg (knot ${i + 1})`;
  }
  if (!(a.depths_ft[0] < a.td_ft && a.td_ft <= a.depths_ft[n - 1])) {
    return 'td_ft must be deeper than the first knot of depths_ft and not deeper than the last';
  }
  return null;
}

// CasingPressureProfile._at: piecewise-linear interpolation, no extrapolation.
function at(depths, values, depth) {
  let i = 0;
  // bisect_right(depths, depth) - 1, capped at the last segment.
  while (i < depths.length && depths[i] <= depth) i += 1;
  i = Math.min(i - 1, values.length - 2);
  const fraction = (depth - depths[i]) / (depths[i + 1] - depths[i]);
  return values[i] + fraction * (values[i + 1] - values[i]);
}

// _shallowest_shoe: walk upward over the linear segments to the first crossing below the requirement.
// Unlike digitalmodel d151e0f7, which compares raw floats, FG within rounding of the requirement holds it (limits.js), and
// the crossing is clamped to the deeper end of its segment. Inputs: knots already checked by the schema and crossCheck
// (finite numbers, depths strictly increasing), bottom inside the profile, required a finite sum of those inputs.
function shallowestShoe(a, bottom, required) {
  const { depths_ft: depths, pore_ppg: pore, fracture_ppg: fracture, trip_margin_ppg: trip, kick_margin_ppg: kick } = a;
  let deeper = bottom;
  let deeperFg = at(depths, fracture, bottom);
  if (below(deeperFg, required)) {
    throw new RefusedInput(`fracture_ppg at ${shown(bottom)} ft is below the required MW + kick margin of ${shown(required)} ppg: `
      + 'no seat can hold this section. Check fracture_ppg, trip_margin_ppg and kick_margin_ppg, or give a shallower td_ft.');
  }
  for (let k = depths.length - 1; k >= 0; k -= 1) {
    const depth = depths[k];
    if (depth >= bottom) continue;
    // A section reaching this knot would need more mud just below it than the knot can hold.
    // Compare the input slope directly, before the FG tolerance can let the walk skip the knot.
    if (same(fracture[k], pore[k] + trip + kick) && pore[k + 1] > pore[k]) {
      throw new RefusedInput(`The fracture EMW at ${shown(depth)} ft matches pore EMW plus both margins `
        + 'within tolerance, but pore EMW rises immediately below it. Check pore_ppg, fracture_ppg and both margins.');
    }
    const fg = at(depths, fracture, depth);
    if (below(fg, required)) return Math.min(deeper, depth + (required - fg) * (deeper - depth) / (deeperFg - fg));
    deeper = depth;
    deeperFg = fg;
  }
  return depths[0];
}

// The server applies inputSchema and crossCheck first. All six inputs are required: three equal-length
// lists of 2–50 finite knots (increasing TVD, fracture >= pore), TD in (top, last] and two finite margins.
function compute(a) {
  const { depths_ft: depths, pore_ppg: pore, fracture_ppg: fracture, td_ft: td,
    trip_margin_ppg: trip, kick_margin_ppg: kick } = a;
  const sections = [];
  let bottom = td;
  for (;;) {
    if (sections.length >= MAX_SECTIONS) {
      throw new RefusedInput(`The selection exceeds ${MAX_SECTIONS} sections: the profile may not converge. Check pore_ppg and `
        + 'fracture_ppg near the profile top.');
    }
    const mud = at(depths, pore, bottom) + trip;
    const required = mud + kick;
    const shoe = shallowestShoe(a, bottom, required);
    if (bottom - shoe <= 1e-8) throw new RefusedInput(`The selection cannot move up from ${shown(bottom)} ft: check fracture_ppg there.`);
    const criterion = shoe === depths[0] ? 'profile_top' : 'fracture_gradient';
    if (criterion === 'fracture_gradient' && bottom - shoe < MIN_SECTION_FT) {
      throw new RefusedInput(`The next seat above ${shown(bottom)} ft is at ${shown(shoe)} ft, less than ${MIN_SECTION_FT} ft `
        + 'higher. This tool refuses seat sections under 1 ft (a screening choice). This can happen where pore or fracture EMW '
        + 'changes sharply within a few feet or td_ft is just below a seat depth. Check pore_ppg, fracture_ppg and td_ft there.');
    }
    const peak = depths.some(d => shoe <= d && d <= bottom && exceeds(at(depths, pore, d) + trip, mud))
      || exceeds(at(depths, pore, shoe) + trip, mud);
    if (peak) {
      throw new RefusedInput(`The mud weight set at ${shown(bottom)} ft (${shown(mud)} ppg) loses trip_margin_ppg at a pore peak in pore_ppg `
        + 'higher in the section: the bottom-up method gives no seat here. Check pore_ppg, or set a seat above the peak and '
        + 'give it as td_ft; that analyses only the well above the peak.');
    }
    const fgShoe = at(depths, fracture, shoe);
    const row = {
      shoe_tvd_ft: shoe, bottom_ft: bottom, mud_weight_ppg: mud, required_fracture_ppg: required,
      fracture_at_shoe_ppg: fgShoe, criterion, shoe_margin_psi: null, zero_volume_kick_intensity_ppg: null,
    };
    if (criterion === 'fracture_gradient') {
      // kick_tolerance: margin = D_shoe (FG - MW); shoe margin 0.052 x margin psi; KI_0 = margin / D_bottom.
      // FG at the shoe can sit a rounding below MW when kick_margin_ppg is 0: that margin is zero, as available is in
      // casing_kick_tolerance.
      const margin = atMost(fgShoe, mud) ? 0 : shoe * (fgShoe - mud);
      row.shoe_margin_psi = PPG_TO_PSI_PER_FT * margin;
      row.zero_volume_kick_intensity_ppg = margin / bottom;
    }
    sections.push(row);
    if (criterion === 'profile_top') break;
    bottom = shoe;
  }
  const values = sections.flatMap(s => Object.values(s).filter(v => typeof v === 'number'));
  if (!values.every(Number.isFinite)) throw new RefusedInput('The seat selection falls outside the numeric range of this tool');
  const seats = sections.filter(s => s.criterion === 'fracture_gradient').map(s => s.shoe_tvd_ft);
  const warnings = [];
  if (seats.length === 0) {
    warnings.push('No seat is needed below the profile top: the fracture EMW holds MW + kick margin from td_ft to the first knot. '
      + 'Shallower strings are set by other criteria.');
  }
  if (kick === 0) {
    warnings.push('kick_margin_ppg is 0: each seat is where the fracture EMW only equals the mud weight, so the shoe has no static '
      + 'margin for a kick.');
  }
  return {
    result: { seat_depths_ft: seats, section_count: sections.length, casing_sections: sections },
    method: 'Bottom-up selection on a piecewise-linear pore and fracture EMW profile (no extrapolation). From each section bottom: '
      + 'MW = pore(bottom) + trip margin; required FG = MW + kick margin; the shoe is the shallowest depth below which FG >= '
      + 'required FG down to the bottom, found on the exact linear segments; FG within 1e-9 (relative) of the requirement holds '
      + 'it. At any knot shallower than TD, including the profile top, the tool refuses a profile if FG equals pore EMW plus '
      + 'both margins within that tolerance and pore EMW rises immediately below the knot. A seat section shorter than 1 ft is refused '
      + '(a screening choice). Repeat from each shoe until the profile top holds the requirement (criterion profile_top, not a seat). '
      + 'A pore peak above the bottom that loses the trip margin is refused. For each seat, shoe margin = 0.052 D_shoe (FG_shoe - MW) '
      + 'psi and zero-volume kick intensity KI_0 = D_shoe (FG_shoe - MW) / D_bottom ppg.',
    references: [
      'Bottom-up casing seats and static kick tolerance as implemented by digitalmodel well.drilling.casing_seats (issue 3842, '
        + 'screening basis of 19 Dec 2026). No standard or clause is cited: none is established for this method in digitalmodel',
    ],
    citations: [{
      code_id: 'digitalmodel', publisher: 'digitalmodel', revision: 'd151e0f7acd7f5ac08da3ba64781ee1672489b0b',
      section: 'well.drilling.casing_seats.select_casing_seats',
      note: 'Bottom-up seat selection on the fracture gradient. No code clause or edition is claimed. The rounded factor 0.052 '
        + 'psi/ft per ppg is used.',
    }],
    assumptions: [
      'Screening only. This is not an operational casing programme or a well-control approval.',
      'Vertical well; depths are true vertical from one datum; gradients are equivalent mud weights in ppg.',
      'The profile, trip margin and kick margin are the user\'s. The tool has no default for them and does not judge them.',
      'Sections are listed deepest first. The last one reaches the profile top and is not a seat.',
    ],
    validity_range: [
      'Pore and fracture EMW are linear between knots and are not extrapolated beyond them.',
      'Excludes riser margin, well deviation, gas expansion, temperature, circulation, casing strength and setting-depth rules '
        + 'other than the fracture gradient (for example shallow hazards or regulatory minimums).',
      'The kick volume of each seat needs a hole and pipe size and an influx: use casing_kick_tolerance with the seat values.',
    ],
    warnings,
  };
}

const EXAMPLE = {
  depths_ft: [0, 5000, 10000, 15000], pore_ppg: [8.6, 9, 12, 14], fracture_ppg: [10, 13, 15.5, 17],
  td_ft: 15000, trip_margin_ppg: 0.5, kick_margin_ppg: 0.5,
};

module.exports = {
  name: 'casing_seat_selection',
  title: 'Bottom-up casing seats from pore and fracture pressure',
  description: 'Casing seat depths (ft) bottom-up from pore and fracture EMW profiles, MW per section, shoe margin and zero-volume kick intensity. Vertical well. No casing programme.',
  listDescription: 'Casing seats bottom-up from pore and fracture EMW.',
  inputSchema,
  crossCheck,
  compute,
  portedFrom: ['digitalmodel.well.drilling.casing_seats.select_casing_seats'],
  source: 'mcp-server/tools/casing-seat-selection.js',
  links: {},
  example: EXAMPLE,
  evidence: {
    checked_against: {
      check_kind: 'hand calculation only',
      comparator: 'The tool example worked by hand: at TD 15000 ft MW = 14 + 0.5 = 14.5 ppg and required FG 15 ppg; FG crosses 15 '
        + 'ppg between 5000 ft (13) and 10000 ft (15.5) at 5000 + 2 x 5000 / 2.5 = 9000 ft. From 9000 ft pore 11.4, MW 11.9, '
        + 'required 12.4 ppg, crossing between 0 ft (10) and 5000 ft (13) at 2.4 x 5000 / 3 = 4000 ft. From 4000 ft required 9.92 '
        + 'ppg holds to the top. Seats 9000 and 4000 ft; shoe margins 0.052 x 9000 x 0.5 = 234 psi and 0.052 x 4000 x 0.5 = 104 '
        + 'psi; KI_0 4500 / 15000 = 0.3 and 2000 / 9000 = 0.222 ppg. No published worked example is pinned.',
    },
    known_limits: [
      'Bottom-up selection on the fracture gradient only; other setting-depth criteria are not applied.',
      'Vertical well, static fluids; no riser margin, deviation, gas expansion or temperature.',
      'The kick volume of each seat is not computed here; casing_kick_tolerance does that for one section.',
      'The rounded factor 0.052 psi/ft per ppg is used.',
      'At a knot shallower than TD, including the profile top, the tool refuses equality of FG and pore EMW plus both '
        + 'margins (within 1e-9 relative) if pore EMW rises immediately below the knot.',
      'A seat section shorter than 1 ft is refused (a screening choice). A sharp change in pore or fracture EMW or a TD '
        + 'just below a seat can produce such a section even with an open window.',
    ],
  },
  catalog: {
    label: { text: 'casing seat selection', intro: 'pick casing seat depths bottom-up from pore and fracture pressure' },
    page: {
      summary: 'Casing seat depths of a vertical well, selected bottom-up from piecewise-linear pore and fracture EMW profiles with '
        + 'a trip margin and a kick margin: the mud weight and required fracture gradient of each section, the fracture gradient at '
        + 'each shoe, the static shoe margin and the zero-volume kick intensity. Screening only: not a casing programme.',
      basis: 'Bottom-up selection as implemented by digitalmodel. No standard clause is established',
      example: 'Pore pressure is 8.6, 9, 12 and 14 ppg and fracture pressure 10, 13, 15.5 and 17 ppg at 0, 5,000, 10,000 and '
        + '15,000 ft TVD. With TD 15,000 ft, a trip margin of 0.5 ppg and a kick margin of 0.5 ppg, where do the casing seats go?',
    },
  },
};
