'use strict';

// S-N fatigue life of a welded steel detail to DNV-RP-C203.
// Port of digitalmodel.fatigue.weld_fatigue_quickcheck.weld_fatigue_quickcheck
// (curve values from digitalmodel.fatigue.c203_sn_tables). As in digitalmodel.fatigue.sn_library, the slope
// changes at the knee stress SD of the first segment: log a1 at and above SD, the tabulated log a2 below it.

const { fsum } = require('../numeric');
const { SITE, RefusedInput } = require('./common');
const { atMost, below, exceeds } = require('../limits');
const { readAs, short, resultFor, passesWith, MPA_PER_KSI } = require('../unit-check');
const { CODE_VALUES_SCHEMA, CANNOT_REPRESENT, suppliedValues } = require('../code-values');

// DNV-RP-C203 (October 2011) Tables 2-1 and 2-2:
// m1, log a1 in air, log a1 with CP, m2, log a2, thickness exponent k.
const BILINEAR = {
  B1: [4.0, 15.117, 14.917, 5.0, 17.146, 0.0],
  B2: [4.0, 14.885, 14.685, 5.0, 16.856, 0.0],
  C: [3.0, 12.592, 12.192, 5.0, 16.320, 0.15],
  C1: [3.0, 12.449, 12.049, 5.0, 16.081, 0.15],
  C2: [3.0, 12.301, 11.901, 5.0, 15.835, 0.15],
  D: [3.0, 12.164, 11.764, 5.0, 15.606, 0.20],
  E: [3.0, 12.010, 11.610, 5.0, 15.350, 0.20],
  F: [3.0, 11.855, 11.455, 5.0, 15.091, 0.25],
  F1: [3.0, 11.699, 11.299, 5.0, 14.832, 0.25],
  F3: [3.0, 11.546, 11.146, 5.0, 14.576, 0.25],
  G: [3.0, 11.398, 10.998, 5.0, 14.330, 0.25],
  W1: [3.0, 11.261, 10.861, 5.0, 14.101, 0.25],
  W2: [3.0, 11.107, 10.707, 5.0, 13.845, 0.25],
  W3: [3.0, 10.970, 10.570, 5.0, 13.617, 0.25],
};
// Table 2-3 (2011): log a for free corrosion, m = 3.0 for every class.
const FREE_CORROSION_LOG_A = {
  B1: 12.436, B2: 12.262, C: 12.115, C1: 11.972, C2: 11.824, D: 11.687, E: 11.533,
  F: 11.378, F1: 11.222, F3: 11.068, G: 10.921, W1: 10.784, W2: 10.630, W3: 10.493,
};
const M_FREE_CORROSION = 3.0;
const N_KNEE_AIR = 1e7;
const N_KNEE_SEAWATER_CP = 1e6;
const T_REF_MM = 25.0;
const MIN_CURVE_CYCLES = 1e4;
// pass_fail when a bin is below MIN_CURVE_CYCLES and the bins within the curve range do not decide a FAIL.
const OUTSIDE_CURVE_RANGE = 'OUTSIDE_CURVE_RANGE';
const LOW_CYCLE_CAP_CYCLES = 1e5;

const C203_LABEL = 'DNV-RP-C203 (2011)';
const TABLE = { air: 'Table 2-1', seawater_cp: 'Table 2-2', free_corrosion: 'Table 2-3' };

/** Curve parameters of a curve in the form of curveReport: slopes, knee cycles, knee stress of the first segment
 * and the second intercept (null for a single slope, which is anchored at the knee in air). */
function woehler({ m1: k1, log10_a1: logA1, m2, log10_a2: logA2, slope_change_cycles: knee }) {
  const k2 = m2 ?? k1;
  const nd = knee ?? N_KNEE_AIR;
  const sd = 10 ** ((logA1 - Math.log10(nd)) / k1);
  return { k1, k2, nd, sd, logA2: m2 == null ? null : logA2 ?? null };
}

/** Allowable cycles: log a1 and m1 at and above the knee stress, the tabulated log a2 and m2 below it
 * (DNV-RP-C203 (2011) Tables 2-1 and 2-2), as digitalmodel.fatigue.sn_library does since digitalmodel #5456. */
function allowableCycles(curve, s) {
  if (s < curve.sd && curve.logA2 !== null) return 10 ** (curve.logA2 - curve.k2 * Math.log10(s));
  return curve.nd * (s / curve.sd) ** -curve.k1;
}

function curveReport(detailClass, environment) {
  if (environment === 'free_corrosion') {
    return {
      m1: M_FREE_CORROSION,
      log10_a1: FREE_CORROSION_LOG_A[detailClass],
      m2: null,
      log10_a2: null,
      slope_change_cycles: null,
    };
  }
  const [m1, logA1Air, logA1Cp, m2, logA2] = BILINEAR[detailClass];
  const inAir = environment === 'air';
  return {
    m1,
    log10_a1: inAir ? logA1Air : logA1Cp,
    m2,
    log10_a2: logA2,
    slope_change_cycles: inAir ? N_KNEE_AIR : N_KNEE_SEAWATER_CP,
  };
}

/** Our curve for a class and environment, with the thickness correction. */
const ourCurve = (detailClass, environment) => ({
  ...curveReport(detailClass, environment),
  thickness_exponent_k: BILINEAR[detailClass][5],
  reference_thickness_mm: T_REF_MM,
});

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['detail_class', 'environment', 'thickness_mm', 'stress_histogram',
    'histogram_period_years', 'design_life_years', 'allowable_damage'],
  properties: {
    detail_class: {
      enum: Object.keys(BILINEAR),
    },
    environment: {
      enum: ['air', 'seawater_cp', 'free_corrosion'],
    },
    thickness_mm: { type: 'number', minimum: 3, maximum: 200, description: 'Plate at weld [mm]' },
    stress_histogram: {
      type: 'array',
      minItems: 1,
      maxItems: 200,
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['stress_range_mpa', 'cycles'],
        properties: {
          stress_range_mpa: { type: 'number', exclusiveMinimum: 0, maximum: 1000, description: '[MPa] (ksi × 6.895)' },
          cycles: { type: 'number', minimum: 0, maximum: 1e10, description: '[count]' },
        },
      },
    },
    histogram_period_years: { type: 'number', exclusiveMinimum: 0, maximum: 100, description: '[years]' },
    design_life_years: { type: 'number', exclusiveMinimum: 0, maximum: 100, description: '[years]' },
    allowable_damage: {
      type: 'number', exclusiveMinimum: 0, maximum: 1,
      description: '1/DFF [dimensionless]',
    },
    code_values: CODE_VALUES_SCHEMA,
  },
};

function crossCheck(args) {
  if (!args.stress_histogram.some(bin => bin.cycles > 0)) {
    return 'at least one bin must have more than zero cycles';
  }
  return null;
}

// The steps between occupied stress ranges in an ordinary histogram are far smaller than 10 times: bins of
// equal width with the first one occupied start at 1 : 3 : 5. GPa and MPa are a factor of 1000 apart.
const MAX_STEP = 10;
const rises = values => values.every((v, i) => i === 0 || v >= values[i - 1]);
const inOrder = values => rises(values) || rises([...values].reverse());

/** A stress range below 1 MPa that does not fit the others, and the reason; else null. */
function mixedUnits({ stress_histogram: histogram }) {
  const ranges = histogram.filter(bin => bin.cycles > 0).map(bin => bin.stress_range_mpa);
  const sorted = [...new Set(ranges)].sort((a, b) => a - b);
  const firstMPa = sorted.findIndex(s => !below(s, 1));
  if (firstMPa <= 0) return null;
  // Check all gaps before using the input order, which can suggest a different bin.
  for (let i = 0; i < firstMPa; i++) {
    const suspect = sorted[i];
    const next = sorted[i + 1];
    if (exceeds(next / suspect, MAX_STEP)) return { suspect, reason: `more than ${MAX_STEP} times smaller than the next stress range, ${readAs(next, 'MPa')}` };
  }
  if (inOrder(ranges)) return null;
  for (const [index, suspect] of ranges.entries()) {
    if (below(suspect, 1) && inOrder(ranges.map((s, i) => i === index ? s * 1000 : s))) {
      return { suspect, reason: 'out of order in a list that is in order when this value is read in GPa' };
    }
  }
  // Several small bins may also have been entered together in GPa.
  if (inOrder(ranges.map(s => (below(s, 1) ? s * 1000 : s)))) {
    return { suspect: sorted[firstMPa - 1], reason: 'out of order in a list that is in order when the values below 1 are read in GPa' };
  }
  return null;
}

const largestRange = args => Math.max(...args.stress_histogram.filter(bin => bin.cycles > 0).map(bin => bin.stress_range_mpa));
const inKsi = args => ({
  ...args, stress_histogram: args.stress_histogram.map(bin => ({ ...bin, stress_range_mpa: bin.stress_range_mpa * MPA_PER_KSI })),
});
const CONVERT = 'A stress range in GPa must be multiplied by 1000 and in ksi by 6.895.';

const unitChecks = [
  {
    // A thickness in inches reads 25.4 times too thin. Below the 25 mm reference the thickness correction is 1, so
    // the slip removes the correction without any other sign.
    field: 'thickness_mm', unit: 'mm', low: 6, high: 200,
    basis: 'welded offshore steel plate and tubular walls are ordinarily 6 mm or thicker; the thickness correction of DNV-RP-C203 starts at its 25 mm reference',
    hint: 'A thickness in inches must be multiplied by 25.4 and in m by 1000.',
    rule: true,
  },
  {
    // The low end follows from Table 2-1: the lowest curve, W3 in air, allows 1e7 cycles at 10^((10.970 - 7)/3) = 21 MPa. A histogram
    // that decides a design ordinarily has some ranges above that, while 20 ksi would be 138 MPa. Small stresses can be real, so a
    // value from 1 MPa up is asked about. Below 1 MPa no welded detail accumulates damage that matters, and GPa is as likely.
    field: 'largest stress_range_mpa in stress_histogram', unit: 'MPa', low: 20, high: 800,
    value: largestRange,
    basis: 'at 20 MPa the W3 curve in air at the 25 mm reference thickness allows more than 10 million cycles, and 800 MPa is about twice the yield of structural steel',
    hint: args => {
      const largest = largestRange(args);
      if (below(largest, 1) || exceeds(largest, 20)) return CONVERT;
      const damage = a => resultFor(compute, a, r => `${short(r.miner_damage_over_design_life)}, ${r.pass_fail}`);
      return `Is the list in ksi? Then multiply every stress range by 6.895: the damage is ${damage(inKsi(args))}, instead of ${damage(args)}, for an allowable `
        + `${short(args.allowable_damage)}. Small stress ranges can be real: if the list is in MPa, the damage and the life stand.`;
    },
    holds: args => !below(largestRange(args), 1) && !exceeds(largestRange(args), 20) && passesWith(compute, inKsi(args), ['pass_fail', 'PASS']),
  },
  {
    independent: true, // A whole-list ksi reading cannot resolve a single bin in GPa.
    ordinary: `each stress_range_mpa below 1 MPa within ${MAX_STEP} times of the next larger one`,
    relation: args => {
      const found = mixedUnits(args);
      return found && `Check the unit of every stress_range_mpa in stress_histogram. All are read in MPa, and one, ${readAs(found.suspect, 'MPa')}, is ${found.reason}. `
        + `The ordinary range of the step between stress ranges is up to ${MAX_STEP} times. A stress range in GPa must be multiplied by 1000. `
        + 'If the histogram is in MPa throughout, the damage and the life stand.';
    },
  },
];

function compute(args) {
  const { detail_class: cls, environment: env, thickness_mm: t } = args;
  const code = { ...ourCurve(cls, env), ...suppliedValues(args) };
  const { thickness_exponent_k: k, reference_thickness_mm: tRef } = code;
  const curve = woehler(code);
  const factor = t > tRef ? (t / tRef) ** k : 1;
  const occupied = args.stress_histogram.filter(bin => bin.cycles > 0);
  const bins = occupied.map(({ stress_range_mpa: s, cycles }) => {
    const applied = t > tRef ? s * factor : s;
    const allowable = allowableCycles(curve, applied);
    if (!Number.isFinite(allowable) || allowable <= 0) {
      throw new RefusedInput('allowable cycles fall outside the numeric range of this screen');
    }
    return { s, applied, cycles, allowable, damage: cycles / allowable };
  });
  const smallest = Math.min(...bins.map(b => b.allowable));
  const outside = bins.filter(b => below(b.allowable, MIN_CURVE_CYCLES));
  const warnings = [];
  if (outside.length) {
    warnings.push(
      `${outside.length === 1 ? 'A stress range gives' : `${outside.length} stress ranges give`} fewer than 1e4 allowable cycles `
      + `(${outside.map(b => Number(b.applied.toPrecision(7))).join(', ')} MPa after the thickness correction). There the S-N curve is outside its range, `
      + 'which starts at 1e4 cycles: the allowable cycles, damage and life are the curve formula extended below 1e4 cycles and are not '
      + 'established. No PASS is given; FAIL is given only when the bins within the curve range alone exceed allowable_damage. '
      + 'Check that stress_range_mpa holds stress ranges (not amplitudes) in MPa (a value in ksi must be multiplied by 6.895). '
      + 'A real stress range this large needs a low-cycle fatigue method.',
    );
  }
  if (below(smallest, LOW_CYCLE_CAP_CYCLES)) {
    warnings.push(
      'A stress range gives fewer than 1e5 allowable cycles. The low-cycle cap of DNV-RP-C203 in that '
      + 'range is not applied, so its damage may be understated.',
    );
  }
  const scale = args.design_life_years / args.histogram_period_years;
  const blockDamage = fsum(bins.map(b => b.damage));
  const total = blockDamage * scale;
  const fatigueLife = (args.allowable_damage / blockDamage) * args.histogram_period_years;
  if (!Number.isFinite(total) || total <= 0 || !Number.isFinite(fatigueLife) || fatigueLife <= 0) {
    throw new RefusedInput('fatigue damage or life falls outside the numeric range of this screen');
  }
  const inRangeDamage = fsum(bins.filter(b => !outside.includes(b)).map(b => b.damage)) * scale;
  const verdict = () => {
    if (!outside.length) return atMost(total, args.allowable_damage) ? 'PASS' : 'FAIL';
    return atMost(inRangeDamage, args.allowable_damage) ? OUTSIDE_CURVE_RANGE : 'FAIL';
  };
  return {
    result: {
      pass_fail: verdict(),
      miner_damage_over_design_life: total,
      allowable_damage: args.allowable_damage,
      fatigue_life_years: fatigueLife,
      fatigue_life_basis: 'time for Miner damage to reach allowable_damage',
      sn_curve: code,
      bins: bins.map(b => ({
        stress_range_mpa: b.s,
        thickness_corrected_stress_range_mpa: b.applied,
        cycles: b.cycles,
        allowable_cycles: b.allowable,
        damage_per_histogram_period: b.damage,
      })),
    },
    method: 'log10 N = log10 a - m log10 S with the thickness correction S (t/t_ref)^k for t above t_ref; '
      + 'Palmgren-Miner sum, scaled linearly from the histogram period to the design life.',
    references: [
      `${C203_LABEL} ${TABLE[env]} (S-N curve)`,
      `${C203_LABEL} Sec. 2.4 (S-N curves and thickness effect)`,
    ],
    citations: [{
      code_id: 'dnv-rp-c203', publisher: 'DNV', revision: '2011-10', section: `Sec. 2.4, ${TABLE[env]}`,
      wiki_path: 'wikis/engineering-standards/wiki/datasets/dnv-rp-c203-2011-sn/README.md', source_sibling: 'generic',
    }],
    assumptions: [
      'The stress ranges are already those the detail class calls for (nominal or hot-spot); no stress '
        + 'concentration factor is applied.',
      'The histogram repeats unchanged over the design life.',
      'Bins with zero cycles are omitted from the calculation and the low-cycle check.',
      ...(env === 'free_corrosion' ? [] : [
        'The slope changes at the knee stress of the first segment, S_knee = 10^((log10_a1 - log10 N_knee) / m1). '
          + 'Below it the second segment uses the table value: log10 N = log10_a2 - m2 log10 S.',
      ]),
      'allowable_damage already includes the design fatigue factor.',
    ],
    validity_range: [
      'Welded steel details other than tubular joints; the T curve and the 32 mm reference thickness are '
        + 'not covered.',
      'Thickness 3 to 200 mm; stress range up to 1000 MPa (input limits of this tool).',
      'S-N curve range: 1e4 allowable cycles and more. A bin below it is calculated with the curve formula and warned about, '
        + `and pass_fail is then ${OUTSIDE_CURVE_RANGE} unless the bins within the range alone give FAIL.`,
    ],
    warnings,
  };
}

const TWO_SLOPES = args => args.environment !== 'free_corrosion';
const ONE_SLOPE = 'not used with free_corrosion, where the tool has one slope. A free corrosion curve with two slopes is another formula. '
  + CANNOT_REPRESENT;
const CURVE_TABLE = 'Table of S-N curves for the environment, in the chapter on S-N curves';
// Rounding the constants to two decimals can move log10 a2 by about this much. Our own curves meet within 0.002.
const MAX_INTERCEPT_STEP = 0.02;

// What a user may supply from another edition (see ../code-values.js).
const codeValues = {
  standard: 'DNV-RP-C203',
  edition: () => '2011-10',
  ours: ({ detail_class: cls, environment: env }) => ({
    ...(cls ? { thickness_exponent_k: BILINEAR[cls][5] } : {}),
    reference_thickness_mm: T_REF_MM,
    ...(cls && env ? ourCurve(cls, env) : {}),
  }),
  oursNeeds: 'the detail class and the environment',
  fields: [
    {
      field: 'm1', unit: 'dimensionless', meaning: 'Slope of the S-N curve at the higher stress ranges', stands: CURVE_TABLE,
      low: 3, high: 5, basis: 'curves of welded and plain steel', min: 1, max: 10,
    },
    {
      field: 'log10_a1', unit: 'dimensionless', meaning: 'Base-10 logarithm of the curve constant of the first slope, for stress in MPa',
      stands: CURVE_TABLE, low: 10, high: 16, basis: 'curves of welded and plain steel', min: 5, max: 30,
    },
    {
      field: 'm2', unit: 'dimensionless', meaning: 'Slope of the S-N curve at the lower stress ranges', stands: CURVE_TABLE,
      low: 4, high: 6, basis: 'second slope of welded steel curves', min: 1, max: 25, when: TWO_SLOPES, unless: ONE_SLOPE,
    },
    {
      field: 'log10_a2', unit: 'dimensionless',
      meaning: 'Base-10 logarithm of the curve constant of the second slope, for stress in MPa. Used below the knee stress; it must meet the first slope within 0.02',
      stands: CURVE_TABLE, low: 12, high: 20, basis: 'second slope of welded steel curves', min: 5, max: 100, when: TWO_SLOPES, unless: ONE_SLOPE,
    },
    {
      field: 'slope_change_cycles', unit: 'cycles', meaning: 'Number of cycles at which the slope changes', stands: CURVE_TABLE,
      low: 1e6, high: 1e8, basis: 'slope changes of welded steel curves', min: 1e4, max: 1e9, when: TWO_SLOPES, unless: ONE_SLOPE,
    },
    {
      field: 'thickness_exponent_k', unit: 'dimensionless', meaning: 'Exponent of the thickness correction for the detail class. Zero is no correction',
      stands: 'Table of S-N curves, or the section on the thickness effect', low: 0, high: 0.3, basis: 'exponents of welded details', min: 0, max: 1,
    },
    {
      field: 'reference_thickness_mm', unit: 'mm', meaning: 'Thickness above which the correction applies', stands: 'Section on the thickness effect',
      low: 16, high: 32, basis: 'reference thicknesses of welded details', min: 1, max: 200,
    },
  ],
  compared: ['miner_damage_over_design_life', 'fatigue_life_years'],
  formulas: 'log10 N = log10 a - m log10 S: log10_a1 and m1 at and above the knee stress of the first slope at slope_change_cycles, log10_a2 '
    + 'and m2 below it, or one slope in free corrosion. Above the reference '
    + 'thickness S is multiplied by (t / t_ref)^k. Damage is the sum of n / N.',
  kept: [
    'No cap for low-cycle fatigue is applied. A stress range with fewer than 1e4 allowable cycles is outside the curve range: it is '
      + 'calculated and warned about, and no PASS is given.',
    'There is no fatigue limit: the second slope continues to the lowest stress range.',
  ],
  check(v) {
    const { sd, nd } = woehler(v);
    if (below(sd, 1) || exceeds(sd, 1000)) {
      return 'the supplied slope and constant do not give a curve for steel: the stress range at the slope change is outside 1 to 1000 MPa. '
        + 'Check that log10_a1 is a base-10 logarithm for stress in MPa and belongs to m1';
    }
    if (v.m2 === undefined) return null;
    if (below(v.m2, v.m1)) return 'm2 must be at least m1: the curve is flatter at the lower stress ranges';
    const meeting = Math.log10(nd) + v.m2 * Math.log10(sd);
    if (exceeds(Math.abs(v.log10_a2 - meeting), MAX_INTERCEPT_STEP)) {
      return `the two slopes do not meet at slope_change_cycles: log10_a2 differs by more than ${MAX_INTERCEPT_STEP} from the value that m1, log10_a1, `
        + `m2 and slope_change_cycles give. Check these five values. If they are right, the curve has another form. ${CANNOT_REPRESENT}`;
    }
    return null;
  },
};

module.exports = {
  name: 'sn_fatigue_life',
  listTitle: 'S-N fatigue',
  title: 'S-N fatigue life (DNV-RP-C203)',
  description: 'DNV-RP-C203 S-N life and Miner damage. Welded plate (25 mm ref). No tubular joints or low-cycle fatigue. See code_values_needed.',
  inputSchema,
  crossCheck,
  compute,
  unitChecks,
  codeValues,
  verdicts: [{ field: 'pass_fail', pass: 'PASS' }],
  portedFrom: ['digitalmodel.fatigue.weld_fatigue_quickcheck.weld_fatigue_quickcheck'],
  source: 'mcp-server/tools/sn-fatigue-life.js',
  links: {
    calculator: `${SITE}/calculators/fatigue-life-calculator.html`,
    standards_page: `${SITE}/standards/dnv-rp-c203-fatigue.html`,
  },
  // Issue #374 record: digitalmodel f3534edcb src/digitalmodel/fatigue/c203_sn_tables.py and
  // its test test_c203_sn_values.py. Section 2.4 and Tables 2-1 to 2-3 were read in the October 2011 edition.
  editionBasis: require('./common').followsEdition('DNV-RP-C203', '2011-10'),
  evidence: {
    checked_against: {
      check_kind: 'hand calculation only',
      comparator: 'Curve data from digitalmodel fatigue.c203_sn_tables (DNV-RP-C203 October 2011, Tables 2-1 to 2-3) and the '
        + 'Table 2-1 formula worked by hand below 1e4 allowable cycles: class G in air at 400 MPa, log N = 11.398 - 3 log 400 = 3.5918, '
        + 'N = 3,906.8; at 100 MPa N = 250,034.5; no thickness correction at 20 mm. Damage and allowable cycles changed by the '
        + 'knee rule (digitalmodel #5456) are digitalmodel main 7156e0b7 values. No published worked fatigue example is pinned.',
    },
    known_limits: [
      'Stress ranges must already be the ones the detail class calls for: no stress concentration factor is applied, so a nominal stress on a hot-spot class understates damage.',
      'Linear (Miner) damage from a histogram that repeats unchanged over the design life; load sequence and mean stress are not covered.',
      'Tubular joints, the T curve and its 32 mm reference thickness are not covered.',
      'Below 1e4 allowable cycles the curve formula is used outside its range: pass_fail is OUTSIDE_CURVE_RANGE unless the bins within range alone give FAIL.',
      'Later editions of DNV-RP-C203 were not checked.',
    ],
  },
  example: {
    detail_class: 'F',
    environment: 'air',
    thickness_mm: 25,
    stress_histogram: [{ stress_range_mpa: 90, cycles: 10000 }],
    histogram_period_years: 1,
    design_life_years: 25,
    allowable_damage: 1,
  },
  // Text for the generated tool lists (see mcp-server/catalog.js).
  catalog: {
    order: 1,
    label: {
      rank: 1,
      text: 'fatigue',
      intro: 'screen a weld for fatigue',
    },
    page: {
      rank: 1,
      summary:
        'Miner damage for a welded steel detail from a stress-range histogram, including the thickness '
        + 'correction (t<sub>ref</sub> = 25 mm). Fatigue life is the time to reach the specified '
        + 'allowable damage, which already includes the design fatigue factor. Covers classes B1 to W3 '
        + 'in air, seawater with cathodic protection, or free corrosion. Excludes tubular joints and '
        + 'low-cycle fatigue.',
      basis: 'DNV-RP-C203 (2011), Tables 2-1 to 2-3',
      example:
        'Using the AceEngineer tools, check the fatigue life of a DNV-RP-C203 class F weld in air, 25 '
        + 'mm plate, with 10,000 cycles a year at 90 MPa, for a 25-year design life and an allowable '
        + 'damage of 1.0.',
    },
  },
};
