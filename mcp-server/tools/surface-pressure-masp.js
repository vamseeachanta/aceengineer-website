'use strict';

// Port of digitalmodel.well.drilling.masp.masp_screen (static MASP screens of a vertical well), with the same
// order of arithmetic. The shut-in balance is exact decimal arithmetic in digitalmodel; here a balance within
// 1e-9 relative of its terms is taken as 0, so a column that exactly balances the influx gives the same flag. In the
// same way an evacuation case whose column density equals the pore-pressure gradient (MW - dMW_ob), and a shoe limit
// with MW equal to FG + dFG, are 0 and not a rounding residue such as -1.39e-12 psi.
const { RefusedInput } = require('./common');
const { same, atMost, below } = require('../limits');

const G = 0.052; // psi/ft per ppg, digitalmodel casing_seats.PPG_TO_PSI_PER_FT
const BBL_FT3 = 5.615; // digitalmodel masp._BBL_FT3
const IN2_PER_FT2 = 144;

const num = (min, max = null, description, exclusive = true) => ({
  type: 'number', ...(exclusive ? { exclusiveMinimum: min } : { minimum: min }), ...(max === null ? {} : { maximum: max }),
  ...(description ? { description } : {}),
});

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['water_depth_ft', 'air_gap_ft', 'total_depth_ft', 'shoe_depth_ft', 'mud_ppg', 'shoe_fg_ppg',
    'influx_height_ft', 'influx_ppg', 'seawater_ppg', 'overbalance_ppg', 'fg_offset_ppg',
    'hc_fraction', 'applied_psi', 'hole_in', 'pipe_od_in'],
  properties: {
    water_depth_ft: num(0, null, '[ft]'),
    air_gap_ft: num(0, null, '[ft]', false),
    total_depth_ft: num(0, null, '[ft]'),
    shoe_depth_ft: num(0, null, '[ft]'),
    mud_ppg: num(0, null, '[ppg]'),
    shoe_fg_ppg: num(0, null, '[ppg]'),
    influx_height_ft: num(0, null, '[ft]', false),
    influx_ppg: num(0, null, '[ppg]'),
    seawater_ppg: num(0, null, '[ppg]'),
    overbalance_ppg: num(0, null, '[ppg]', false),
    fg_offset_ppg: { type: 'number', description: '[ppg]' },
    hc_fraction: num(0, 1, '[dimensionless]', false),
    applied_psi: { type: 'number', description: '[psi]' },
    hole_in: num(0, null, '[in]'),
    pipe_od_in: num(0, null, '[in]', false),
  },
};

function crossCheck(a) {
  const mudline = a.water_depth_ft + a.air_gap_ft;
  if (!below(mudline, a.total_depth_ft)) return 'water_depth_ft + air_gap_ft must be less than total_depth_ft';
  if (!below(mudline, a.shoe_depth_ft)) return 'shoe_depth_ft must be below the mudline (water_depth_ft + air_gap_ft)';
  if (a.shoe_depth_ft > a.total_depth_ft) return 'shoe_depth_ft must not be deeper than total_depth_ft';
  if (!atMost(a.influx_height_ft, a.total_depth_ft - mudline)) {
    return 'influx_height_ft must not exceed the interval below the mudline (total_depth_ft - water_depth_ft - air_gap_ft)';
  }
  if (!below(a.pipe_od_in, a.hole_in)) return 'pipe_od_in must be less than hole_in';
  if (!below(a.overbalance_ppg, a.mud_ppg)) return 'overbalance_ppg must be less than mud_ppg';
  return null;
}

const annularVolume = (dh, dp, length) => Math.PI / 4 * (dh * dh - dp * dp) / IN2_PER_FT2 * length / BBL_FT3;

function compute(a) {
  const { water_depth_ft: wd, total_depth_ft: td, shoe_depth_ft: shoe, mud_ppg: mw, shoe_fg_ppg: fg,
    influx_height_ft: h, influx_ppg: rho, seawater_ppg: rhoSw, overbalance_ppg: ob,
    fg_offset_ppg: dfg, hc_fraction: f, applied_psi: papp,
    hole_in: dh, pipe_od_in: dp } = a;
  const mudline = wd + a.air_gap_ft;
  const interval = td - mudline;
  const bottomHole = G * (mw - ob) * td;
  const influxHead = (mw - rho) * h;
  const overbalanceHead = ob * td;
  let balance = G * (influxHead - overbalanceHead);
  if (Math.abs(influxHead - overbalanceHead) <= 1e-9 * Math.max(Math.abs(influxHead), Math.abs(overbalanceHead))) balance = 0;
  const shutIn = balance + papp;
  const mudlineDiff = bottomHole - G * rho * h - G * mw * (interval - h) - G * rhoSw * wd + papp;
  const pore = mw - ob;
  const partialRho = f * rho + (1 - f) * mw;
  const partial = same(partialRho, pore) ? 0 : bottomHole - G * td * partialRho;
  const full = same(rho, pore) ? 0 : bottomHole - G * rho * td;
  const shoeLimit = same(fg + dfg, mw) ? 0 : G * shoe * (fg + dfg - mw);
  const cases = { influx_shut_in: shutIn, partial_evacuation: partial, full_evacuation: full };
  let governing = 'influx_shut_in';
  for (const name of ['partial_evacuation', 'full_evacuation']) if (cases[name] > cases[governing]) governing = name;
  const result = {
    bottom_hole_psi: bottomHole,
    shut_in_surface_psi: shutIn,
    mud_column_holds_well: balance < 0,
    mudline_differential_psi: mudlineDiff,
    masp_partial_psi: partial,
    masp_full_psi: full,
    masp_shoe_psi: shoeLimit,
    shoe_broken_down: mw > fg,
    influx_volume_bbl: annularVolume(dh, dp, h),
    annulus_below_mudline_bbl: annularVolume(dh, dp, interval),
    masp_psi: cases[governing],
    governing_case: governing,
  };
  if (!Object.values(result).filter(v => typeof v === 'number').every(Number.isFinite)) {
    throw new RefusedInput('The MASP screen falls outside the numeric range of this tool');
  }
  const warnings = [];
  if (result.mud_column_holds_well) {
    warnings.push('The mud column with the influx at the bit is heavier than the pore pressure: the shut-in surface pressure before '
      + 'applied_psi is negative, and the well does not flow with this influx.');
  }
  if (result.masp_psi < 0) warnings.push('Every surface case is negative: none of these loads puts pressure on the surface equipment.');
  if (result.shoe_broken_down) warnings.push('The mud weight is above the fracture gradient at the shoe: the shoe breaks down statically.');
  if (shoeLimit < 0) {
    warnings.push('The shoe-limited pressure is negative: the mud weight is above shoe_fg_ppg + fg_offset_ppg.');
  }
  if (dfg > 0) {
    warnings.push('fg_offset_ppg is positive, so the shoe limit is above the fracture gradient. The legacy workbook adds 1 ppg; '
      + 'practice usually subtracts a margin.');
  }
  return {
    result,
    method: 'Static hydrostatics, g = 0.052 psi/ft per ppg. Pore pressure P_bh = g (MW - dMW_ob) TD. Shut-in with the influx at the bit: '
      + 'P_s = P_bh - g ρ_i h_i - g MW (TD - h_i) + P_app. Mudline differential with the riser displaced to sea water: '
      + 'P_ml = P_bh - g ρ_i h_i - g MW (TD - h_i - Z_ml) - g ρ_sw WD + P_app, Z_ml = WD + air gap. Partial evacuation: '
      + 'P_bh - g TD (f_hc ρ_i + (1 - f_hc) MW). Full evacuation: P_bh - g ρ_i TD. MASP is the largest of the shut-in and the two '
      + 'evacuation cases. Shoe-limited pressure g D_shoe (FG + dFG - MW) is a separate capacity. Annular volume '
      + '(π/4)(D_h² - D_p²)/144 × length / 5.615 bbl.',
    references: [
      'Static MASP screens of a vertical well, as implemented by digitalmodel well.drilling.masp (issue 7826). digitalmodel names '
        + 'Bourgoyne et al., Applied Drilling Engineering, SPE Textbook vol. 2 (1986), ch. 4, API Std 53 (MASP definitions) and the IADC '
        + 'Drilling Manual, well-control chapter; their editions and clauses are not confirmed',
    ],
    assumptions: [
      'Screening only. This is not a well-control approval or a casing, riser or BOP design.',
      'Vertical well, static fluids, one influx of known height at the bit. Depths are true vertical. water_depth_ft is measured '
        + 'from sea level to the mudline. total_depth_ft and shoe_depth_ft are measured from the well datum, air_gap_ft above sea '
        + 'level, so the mudline is at water_depth_ft + air_gap_ft below the datum.',
      'Mud weight, influx and sea-water densities, overbalance, fracture-gradient offset, hydrocarbon fraction and applied pressure are '
        + 'the user\'s. The tool has no default for them and does not judge them.',
      'One hole and one pipe diameter for both annular volumes.',
    ],
    validity_range: [
      'Excludes gas expansion and migration, temperature, circulation and choke pressure, well deviation and the strength of casing, '
        + 'wellhead, riser or BOP.',
      'The shoe-limited pressure is a capacity at the shoe, not a surface load; it is not part of MASP.',
    ],
    warnings,
  };
}

const EXAMPLE = {
  water_depth_ft: 5000, air_gap_ft: 0, total_depth_ft: 20000, shoe_depth_ft: 15000, mud_ppg: 14,
  shoe_fg_ppg: 15, influx_height_ft: 1000, influx_ppg: 3, seawater_ppg: 8.5,
  overbalance_ppg: 0.5, fg_offset_ppg: 0, hc_fraction: 0.33, applied_psi: 0,
  hole_in: 12.25, pipe_od_in: 5,
};

module.exports = {
  name: 'surface_pressure_masp',
  title: 'Static maximum anticipated surface pressure of a vertical well',
  description: 'Static MASP (psi): shut-in with influx at bit, partial and full evacuation, mudline differential, shoe limit. Vertical well. No well-control approval.',
  listDescription: 'Static MASP, vertical well: shut-in, evacuation, mudline.',
  inputSchema,
  crossCheck,
  compute,
  portedFrom: ['digitalmodel.well.drilling.masp.masp_screen'],
  source: 'mcp-server/tools/surface-pressure-masp.js',
  links: {},
  example: EXAMPLE,
  evidence: {
    checked_against: {
      check_kind: 'hand calculation only',
      comparator: 'The tool example worked by hand: P_bh = 0.052 x 13.5 x 20000 = 14040 psi; shut-in = 0.052 x ((14 - 3) x 1000 - 0.5 x '
        + '20000) = 52 psi; partial = 14040 - 0.052 x 20000 x (0.33 x 3 + 0.67 x 14) = 3255.20 psi; full = 14040 - 0.052 x 3 x 20000 = '
        + '10920 psi, the governing case; shoe = 0.052 x 15000 x (15 - 14) = 780 psi. Parity with digitalmodel well.drilling.masp. No '
        + 'published worked example is pinned, and no standard clause is confirmed.',
    },
    known_limits: [
      'Static model of a vertical well: gas expansion and migration, temperature and circulation are not included.',
      'One influx at the bit with the height the user gives; the kick height is not derived (use casing_kick_tolerance for that).',
      'The hydrocarbon fraction for partial evacuation is the user\'s; 0.33 in the legacy workbook is not a code value.',
      'The shoe-limited pressure is a separate capacity and is not compared with MASP.',
      'The rounded factor 0.052 psi/ft per ppg is used.',
    ],
  },
  catalog: {
    label: { text: 'surface pressure (MASP)', intro: 'screen the maximum anticipated surface pressure of a vertical well' },
    page: {
      summary: 'Static maximum anticipated surface pressure of a vertical well in psi: shut-in with one influx at the bit, partial and '
        + 'full evacuation to hydrocarbon, the governing case, the mudline differential with the riser displaced to sea water, the '
        + 'shoe-limited pressure and the influx and annulus volumes. Screening only: not a well-control approval.',
      basis: 'Static hydrostatics as implemented by digitalmodel. No standard clause is confirmed',
      example: 'A vertical well in 5,000 ft of water reaches 20,000 ft TVD with the shoe at 15,000 ft. Mud is 14 ppg with 0.5 ppg '
        + 'overbalance; the fracture gradient at the shoe is 15 ppg. Take a 1,000 ft influx of 3 ppg at the bit, sea water 8.5 ppg and '
        + 'a hydrocarbon fraction of 0.33 in a 12.25 in hole with 5 in pipe; the air gap is 0 ft, the fracture-gradient offset 0 ppg and '
        + 'the applied pressure 0 psi. What is the MASP and which case governs?',
    },
  },
};
