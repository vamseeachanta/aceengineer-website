'use strict';

// Plate anchor design check in clay: design line tension, characteristic cyclic loading factor Ucy and Rd - Td >= 0,
// DNV-RP-E302 (December 2002) as digitalmodel reads it. Port of digitalmodel.geotechnical.plate_anchor_cyclic
// (#8343, part of digitalmodel#7320): design_line_tension (Eq. (2.2), Table 3-1), characteristic_cyclic_loading_factor
// (Sec. 3.2.5, Eqs. (3.11)-(3.19), fixed point then bisection) and plate_anchor_design_check (Sec. 3.3, Eqs. (3.20)-(3.21)),
// with an additional check for multiple roots before either solver. The static resistance Rs is the caller's input.
const { RefusedInput, EDITION_NOT_ESTABLISHED } = require('./common');
const { atLeast } = require('../limits');
const { validate } = require('../validate');

const SOURCE = 'DNV-RP-E302 (December 2002)';
// Eq. (3.13): (slope on ln Neqv, intercept) for a0, a1, a2, a3, as digitalmodel holds them.
const DRAMMEN_COEFFICIENTS = [[-0.1401, 1.2415], [0.0995, 1.0588], [-0.5795, 0.3426], [0.6170, -1.6048]];
const NEQV_PLOTTED = [3.0, 25.0];
// Table 3-1: [gamma_mean, gamma_dyn, gamma_m] by limit state and consequence class, as digitalmodel holds them.
const PARTIAL_FACTORS = {
  'ULS-CC1': [1.10, 1.50, 1.40],
  'ULS-CC2': [1.40, 2.10, 1.40],
  'ALS-CC1': [1.00, 1.10, 1.00],
  'ALS-CC2': [1.00, 1.25, 1.30],
};
const MAX_ITERATIONS = 500;
const TOLERANCE = 1e-13;
// On [0, 1] the schema bounds give |D|, |D'|, |D''| <= 10, 18, 24 for the Drammen cubic
// (sum the absolute coefficients), and |S|, |S'| <= 11, 10 for S = (Ucy0/a0)(1-x) + x.
// For K = 1 - B Q in Eq. (3.16), B and its first two derivatives are bounded by 0.4, 0.65, 1
// and Q = (2/pi) atan[A(OCR-1)] by 1, 0.18, 0.10. Hence |K|, |K'|, |K''| <= 1, 1, 2.
// The product rule for K D S bounds |g''| as Td,mean / Td <= 1.
const MAX_CURVATURE = (2 * 10 + 2 * 18 + 24) * 11 + 2 * (10 + 18) * 10;
const MAX_SUBDIVISIONS = 4096;
const FIXED_POINT = 'fixed point (Sec. 3.2.5.3 Steps 1-5)';
const BISECTION = 'bisection on [0, 1] after the fixed-point iteration left the range';

const REFERENCES = [
  `${SOURCE}, Eq. (2.2) and Table 3-1: design line tension and partial factors`,
  `${SOURCE}, Sec. 3.2.5.1 Eqs. (3.11)-(3.13): Ucy of Drammen clay; Sec. 3.2.5.2 Eq. (3.16): OCR adjustment`,
  `${SOURCE}, Sec. 3.2.5.3 Eqs. (3.18)-(3.19): characteristic Ucy by iteration`,
  `${SOURCE}, Sec. 3.3 Eqs. (3.20)-(3.21): design resistance Rd = Rs Ucy / gamma_m and Rd - Td >= 0`,
];

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['static_resistance_kn', 'mean_tension_kn', 'dynamic_tension_kn', 'limit_state', 'consequence_class',
    'neqv', 'ucy0'],
  properties: {
    static_resistance_kn: { type: 'number', exclusiveMinimum: 0, maximum: 1e6, description: 'Rs, Sec. 3.2.1-3.2.4 [kN]' },
    mean_tension_kn: { type: 'number', minimum: 0, maximum: 1e6, description: 'TC,mean [kN]' },
    dynamic_tension_kn: { type: 'number', minimum: 0, maximum: 1e6, description: 'TC,dyn [kN]' },
    limit_state: { enum: ['ULS', 'ALS'], description: 'Table 3-1' },
    consequence_class: { enum: ['CC1', 'CC2'], description: 'Table 3-1' },
    neqv: { type: 'number', minimum: 1, maximum: 1000, description: 'Equivalent cycles Neqv [-]' },
    ucy0: { type: 'number', exclusiveMinimum: 0, maximum: 3, description: 'Clay two-way mean Ucy0 [-]' },
    ocr: { type: 'number', minimum: 1, maximum: 100, description: 'OCR, default 1 [-]' },
  },
};

function crossCheck(a) {
  if (a.mean_tension_kn + a.dynamic_tension_kn <= 0) {
    return 'mean_tension_kn, dynamic_tension_kn: at least one must be greater than 0';
  }
  return null;
}

function drammenCoefficients(neqv) {
  const logN = Math.log(neqv);
  return DRAMMEN_COEFFICIENTS.map(([slope, intercept]) => slope * logN + intercept);
}

function ucyDrammen(neqv, x) {
  const [a0, a1, a2, a3] = drammenCoefficients(neqv);
  return a0 + a1 * x + a2 * x * x + a3 * x ** 3;
}

function ocrAdjustmentFactor(ocr, x) {
  const a = 0.359 * Math.exp(-0.543 * x);
  const b = 0.429 * Math.log(1.0 + 1.496 * (1.0 - x));
  return 1.0 - b * (2.0 / Math.PI) * Math.atan(a * (ocr - 1.0));
}

function cyclicLoadingFactor(neqv, x, ucy0, ocr) {
  if (!(x >= 0.0 && x <= 1.0)) throw new Error(`tau_ratio must be in [0, 1], got ${x}`);
  const a0 = drammenCoefficients(neqv)[0];
  return ocrAdjustmentFactor(ocr, x) * ucyDrammen(neqv, x) * ((ucy0 / a0) * (1.0 - x) + x);
}

// From the validated tensions and Table 3-1: 0 <= tdMean <= td, td > 0 (kN).
// The remaining arguments retain the schema bounds for Neqv, Ucy0 and OCR.
function characteristicUcy(tdMean, td, neqv, ucy0, ocr) {
  const ratio = tdMean / td;
  const ucyAt = x => cyclicLoadingFactor(neqv, x, ucy0, ocr);
  const g = x => x - ratio * ucyAt(x);
  // Check before either solver: convergence from Ucy = 1 does not establish uniqueness.
  const g1 = g(1);
  if (g1 < 0.0) {
    throw new RefusedInput('neqv, ucy0, ocr: x - (Td,mean / Td) Ucy(x) has the same sign at tau_a / su,D = 0 and 1, so '
      + 'Eqs. (3.18)-(3.19) have either no root or more than one in [0, 1] and Ucy is not established; lower the mean '
      + 'share of the tension or check Ucy0');
  }
  // Purely dynamic tension gives g(x) = x, with its only root at zero.
  const pending = ratio === 0 ? [] : [[0, g(0), 1, g1]];
  let splits = 0;
  while (pending.length) {
    const [left, gl, right, gr] = pending.pop();
    // g starts negative and ends nonnegative. A downward crossing implies another root.
    if (gl >= 0 && gr <= 0) {
      throw new RefusedInput('neqv, ucy0, ocr: the root search for Eqs. (3.18)-(3.19) found more than one in [0, 1] '
        + 'and Ucy is not established. Check Ucy0 and the mean share of the tension');
    }
    // Two zeros (including a double zero) force |g| <= max |g''| * width^2 / 2
    // by the linear interpolation remainder at those zeros. Subdivide only possible pairs.
    const width = right - left;
    if (Math.max(Math.abs(gl), Math.abs(gr)) > MAX_CURVATURE * width ** 2 / 2 + TOLERANCE) continue;
    if (width <= TOLERANCE || splits >= MAX_SUBDIVISIONS) {
      throw new RefusedInput('neqv, ucy0, ocr: cannot establish a unique root in [0, 1] for Eqs. (3.18)-(3.19). '
        + 'Ucy is not established. Check Ucy0 and the mean share of the tension');
    }
    const mid = (left + right) / 2;
    const gm = g(mid);
    pending.push([left, gl, mid, gm], [mid, gm, right, gr]);
    splits += 1;
  }

  let ucy = null;
  let iteration = 0;
  let solver = FIXED_POINT;
  let trial = 1.0;
  for (iteration = 1; iteration <= MAX_ITERATIONS; iteration += 1) {
    const x = ratio * trial;
    if (x > 1.0) break;
    const updated = ucyAt(x);
    if (Math.abs(updated - trial) <= TOLERANCE * Math.max(1.0, Math.abs(updated))) { ucy = updated; break; }
    trial = updated;
  }
  if (iteration > MAX_ITERATIONS) iteration = MAX_ITERATIONS;
  if (ucy === null) {
    solver = BISECTION;
    let low = 0.0;
    let high = 1.0;
    const start = iteration + 1;
    for (iteration = start; iteration < start + 200; iteration += 1) {
      const mid = 0.5 * (low + high);
      if (g(mid) < 0.0) low = mid; else high = mid;
      if (high - low <= 1e-15) break;
    }
    ucy = ucyAt(high);
  }
  let x = ratio * ucy;
  if (x > 1.0 + 1e-12) {
    throw new RefusedInput(`neqv, ucy0, ocr: tau_a / su,D = ${x.toFixed(6)} exceeds 1 at convergence, so Ucy is not established`);
  }
  x = Math.min(x, 1.0);
  const notes = [];
  if (!(NEQV_PLOTTED[0] <= neqv && neqv <= NEQV_PLOTTED[1])) {
    notes.push(`Neqv = ${formatG(neqv)} is outside the range plotted in Figure 3-4 (3 to 25)`);
  }
  notes.push('Eq. (3.11) is fitted to Drammen clay; Ucy0 sets the clay in question (Eq. (3.19))');
  return { ucy, x, ucyDrammen: ucyDrammen(neqv, x), kocr: ocrAdjustmentFactor(ocr, x), solver, notes };
}

// Python's format(value, 'g'): six significant digits, trailing zeros removed.
function formatG(value) {
  if (value === 0) return '0';
  const exponent = Math.floor(Math.log10(Math.abs(value)));
  if (exponent < -4 || exponent >= 6) {
    const [mantissa, exp] = value.toExponential(5).split('e');
    const m = mantissa.includes('.') ? mantissa.replace(/0+$/, '').replace(/\.$/, '') : mantissa;
    const e = Number(exp);
    return `${m}e${e < 0 ? '-' : '+'}${String(Math.abs(e)).padStart(2, '0')}`;
  }
  const fixed = value.toFixed(Math.max(0, 5 - exponent));
  return fixed.includes('.') ? fixed.replace(/0+$/, '').replace(/\.$/, '') : fixed;
}

function compute(a) {
  const problem = validate(inputSchema, a) || crossCheck(a);
  if (problem) throw new RefusedInput(problem);
  const ocr = a.ocr ?? 1.0;
  const [gMean, gDyn, gM] = PARTIAL_FACTORS[`${a.limit_state}-${a.consequence_class}`];
  // Eq. (2.2): Td = TC,mean gamma_mean + TC,dyn gamma_dyn; Td,mean = TC,mean gamma_mean.
  const td = a.mean_tension_kn * gMean + a.dynamic_tension_kn * gDyn;
  const tdMean = a.mean_tension_kn * gMean;
  const cyc = characteristicUcy(tdMean, td, a.neqv, a.ucy0, ocr);
  // Eqs. (3.20)-(3.21): Rd = Rs Ucy / gamma_m; Rd - Td >= 0.
  const rc = a.static_resistance_kn * cyc.ucy;
  const rd = rc / gM;
  return {
    result: {
      design_tension_kn: td,
      design_mean_tension_kn: tdMean,
      gamma_mean: gMean,
      gamma_dyn: gDyn,
      gamma_m: gM,
      cyclic_loading_factor_ucy: cyc.ucy,
      tau_ratio: cyc.x,
      ucy_drammen: cyc.ucyDrammen,
      kocr: cyc.kocr,
      ucy_solver: cyc.solver,
      characteristic_resistance_kn: rc,
      design_resistance_kn: rd,
      margin_kn: rd - td,
      utilisation: td / rd,
      // Rd - Td >= 0 (Eq. (3.21)), with a value at the limit counted as meeting it (limits.js).
      resistance_adequate: atLeast(rd, td),
    },
    method: 'Td = TC,mean gamma_mean + TC,dyn gamma_dyn and Td,mean = TC,mean gamma_mean (Eq. (2.2), Table 3-1). Ucy,Drammen = '
      + 'a0 + a1 x + a2 x^2 + a3 x^3 with a_i linear in ln Neqv (Eqs. (3.11)-(3.13)); KOCR = 1 - B (2 / pi) arctan[A (OCR - 1)] '
      + '(Eq. (3.16)); Ucy = KOCR Ucy,Drammen [(Ucy0 / a0)(1 - x) + x] with x = (Td,mean / Td) Ucy (Eqs. (3.18)-(3.19)). '
      + 'The tool checks for a unique root on [0, 1] before iterating from Ucy = 1. If iteration leaves the range or fails '
      + 'to converge, it uses bisection. Rd = Rs Ucy / gamma_m '
      + 'against Td (Eqs. (3.20)-(3.21)).',
    references: [...REFERENCES],
    citations: [{
      code_id: 'dnv-rp-e302', publisher: 'DNV', revision: '2002-12',
      section: 'Sec. 2 Eq. (2.2); Sec. 3.2.5 Eqs. (3.11)-(3.19); Sec. 3.3 Eqs. (3.20)-(3.21); Table 3-1',
      note: 'Locators and values as read by digitalmodel geotechnical.plate_anchor_cyclic (#8343); assumed, not yet '
        + 'confirmed against an official copy of the December 2002 edition. The digitalmodel reading takes the printed '
        + 'slope "-05795" of Eq. (3.13) and "0543" of Eq. (3.16) as -0.5795 and 0.543; that these values reproduce '
        + 'Figures 3-4 and 3-5 is also assumed.',
    }],
    assumptions: [
      'The static resistance Rs (Sec. 3.2.1 to 3.2.4) is the caller\'s value; this tool does not compute it.',
      'Ucy0 is the clay\'s own mean Ucy in purely two-way cyclic loading; it is an input, never a default.',
      'The table, equation and figure locators, the coefficients of Eqs. (3.13) and (3.16) and the partial factors of Table 3-1 '
        + 'are as digitalmodel reads DNV-RP-E302 (December 2002); they are assumed pending confirmation against an official copy.',
      'digitalmodel reads Sec. 3.2.5.1 as saying that Ucy = 1.0 is normally on the safe side; that reading is assumed pending '
        + 'source confirmation, and the tool does not apply it.',
    ],
    validity_range: [
      'Plate anchors in clay under a design line tension with a mean and a dynamic part; Eq. (3.11) is fitted to Drammen clay for 0 <= tau_a / su,D <= 1.',
      'Keying loss and the anchor\'s installation are not covered; the minimum depth of Eq. (3.24) is not part of this tool.',
    ],
    warnings: cyc.notes,
  };
}

const unitChecks = [
  {
    field: 'mean_tension_kn + dynamic_tension_kn', unit: 'kN', low: 20, high: 1e5,
    value: args => args.mean_tension_kn + args.dynamic_tension_kn,
    basis: 'a mooring line held by a plate anchor carries some hundreds to some tens of thousands of kN; under 20 kN is most likely MN or tonnes',
    hint: 'The tensions are in kN: a tension in MN must be multiplied by 1000 and in tonnes-force by 9.81.',
  },
  {
    field: 'static_resistance_kn', unit: 'kN', low: 20, high: 1e5,
    basis: 'a plate anchor for a mooring line resists some hundreds to some tens of thousands of kN; under 20 kN is most likely MN or tonnes',
    hint: 'Rs is in kN: a resistance in MN must be multiplied by 1000 and in tonnes-force by 9.81.',
  },
];

// Synthetic anchor: Rs 2100 kN; TC,mean 1000 kN and TC,dyn 500 kN at ULS, class 1; Neqv 10 with Ucy0 at the Drammen a0.
const EXAMPLE = {
  static_resistance_kn: 2100, mean_tension_kn: 1000, dynamic_tension_kn: 500, limit_state: 'ULS', consequence_class: 'CC1',
  neqv: 10, ucy0: 0.9189078284715342,
};

module.exports = {
  name: 'plate_anchor_design_check',
  title: 'Plate anchor design check (DNV-RP-E302, cyclic Ucy)',
  description: 'Plate anchor in clay: Td, cyclic Ucy and Rd = Rs Ucy / gamma_m against Td (DNV-RP-E302); Rs is your input.',
  inputSchema,
  crossCheck,
  compute,
  unitChecks,
  portedFrom: [
    'digitalmodel.geotechnical.plate_anchor_cyclic.design_line_tension',
    'digitalmodel.geotechnical.plate_anchor_cyclic.characteristic_cyclic_loading_factor',
    'digitalmodel.geotechnical.plate_anchor_cyclic.plate_anchor_design_check',
  ],
  source: 'mcp-server/tools/plate-anchor-design-check.js',
  links: {},
  editionBasis: EDITION_NOT_ESTABLISHED,
  example: EXAMPLE,
  evidence: {
    checked_against: {
      check_kind: 'hand calculation only',
      comparator: 'The tool example by hand (DNV-RP-E302 Eq. (2.2), Table 3-1 ULS class 1): Td = 1000 x 1.10 + 500 x 1.50 = 1850 kN; '
        + 'with the engine test\'s Ucy 1.252084 at Neqv 10, Rd = 2100 x 1.252084 / 1.40 = 1878.1 kN, so Rd - Td >= 0. The Ucy '
        + 'iteration (Eqs. (3.11)-(3.19)) is checked against digitalmodel geotechnical.plate_anchor_cyclic and its tests by parity, '
        + 'not by hand. No published worked example is pinned.',
    },
    known_limits: [
      'Ucy follows the Drammen clay fit of Eq. (3.11) for 0 <= tau_a / su,D <= 1; other clays are not established.',
      'The static resistance Rs is the caller\'s; keying loss, installation and the minimum depth of Eq. (3.24) are not covered.',
    ],
  },
  verdicts: [{ field: 'resistance_adequate', pass: true }],
  catalog: {
    label: { text: 'plate anchor design check', intro: 'check a plate anchor in clay against its design line tension' },
    page: {
      summary: 'Design line tension from the mean and dynamic tensions, the characteristic cyclic loading factor Ucy of '
        + 'the clay by the iteration of DNV-RP-E302 Sec. 3.2.5, and the design resistance Rd = Rs Ucy / gamma_m against '
        + 'Td, from the static resistance Rs the caller supplies.',
      basis: 'DNV-RP-E302 (December 2002) Eq. (2.2), Sec. 3.2.5 and Sec. 3.3, as ported by digitalmodel',
      example: 'A plate anchor in clay has a static resistance of 2,100 kN. The characteristic mean line tension is '
        + '1,000 kN and the dynamic part 500 kN, at ULS in consequence class CC1, with 10 equivalent cycles and a two-way '
        + 'mean cyclic loading factor of 0.9189078284715342 for the clay. Does the anchor pass the DNV-RP-E302 design check?',
    },
  },
};
