'use strict';

// Fatigue margin screen of an unwelded part: Goodman, Gerber and Soderberg factors of safety, Basquin life and
// margin at a cycle count. Port of digitalmodel.fatigue.fatigue_margin.fatigue_margin_screen (digitalmodel#8070, part of
// digitalmodel#8062). Material strengths are user inputs; no data are held.

const { RefusedInput } = require('./common');
const { validate } = require('../validate');

const MARIN_KEYS = ['ka', 'kb', 'kc', 'kd', 'ke', 'kf'];
const MARIN_NAMES = { ka: 'Surface', kb: 'Size', kc: 'Load', kd: 'Temperature', ke: 'Reliability', kf: 'Miscellaneous' };

const REFERENCES = [
  "Shigley's Mechanical Engineering Design, 10th ed., Ch. 6: Marin endurance-limit modifying factors",
  "Shigley's Mechanical Engineering Design, 10th ed., Ch. 6: idealised S-N line, f Sut at 1e3 to Se at 1e6 cycles (Basquin form)",
  "Shigley's Mechanical Engineering Design, 10th ed., Ch. 6: fluctuating-stress criteria (Soderberg, modified Goodman, Gerber)",
  "Shigley's Mechanical Engineering Design, 10th ed., Ch. 6: Goodman equivalent fully reversed stress",
];

const strength = (description, title) => ({ type: 'number', exclusiveMinimum: 0, maximum: 5000, title, description });
const factor = (description, title) => ({ type: 'number', exclusiveMinimum: 0, maximum: 1, title, description });

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['stress_amplitude_mpa', 'mean_stress_mpa', 'ultimate_strength_mpa', 'endurance_limit_mpa'],
  properties: {
    stress_amplitude_mpa: strength('Nominal alternating stress amplitude [MPa]', 'Nominal alternating [MPa]'),
    mean_stress_mpa: { type: 'number', minimum: -5000, maximum: 5000, title: 'Nominal, compression negative [MPa]', description: 'Nominal mean stress, compression negative [MPa]' },
    ultimate_strength_mpa: strength('Ultimate tensile strength Sut [MPa]', 'Tensile Sut [MPa]'),
    endurance_limit_mpa: strength("Uncorrected endurance limit Se' [MPa]", "Uncorrected Se' [MPa]"),
    kt: { type: 'number', minimum: 1, maximum: 20, title: 'Stress concentration, default 1 [dimensionless]', description: 'Stress concentration factor Kt, default 1 [dimensionless]' },
    surface_and_size_factors: {
      type: 'object',
      additionalProperties: false,
      description: 'Marin factors in (0, 1], 1 if missing',
      properties: Object.fromEntries(MARIN_KEYS.map(k => [k, factor(`${MARIN_NAMES[k]} factor ${k} [dimensionless]`, `${MARIN_NAMES[k]} [dimensionless]`)])),
    },
    cycles: { type: 'number', exclusiveMinimum: 0, maximum: 1e12, title: 'For margin, default 1e6 [cycles]', description: 'Required cycles for the margin, default 1e6 [cycles]' },
    yield_strength_mpa: strength('Yield strength Sy, for Soderberg and first-cycle yield [MPa]', 'Sy for Soderberg and first-cycle yield [MPa]'),
    notch_sensitivity: { type: 'number', minimum: 0, maximum: 1, title: 'q, default 1 (Kf = Kt) [dimensionless]', description: 'Notch sensitivity q, default 1 (Kf = Kt) [dimensionless]' },
    fatigue_strength_fraction: factor('Fraction f of Sut at 1e3 cycles, default 0.9 [dimensionless]', 'f of Sut at 1e3 cycles, default 0.9 [dimensionless]'),
  },
};

function defaults(a) {
  return {
    kt: a.kt ?? 1.0,
    cycles: a.cycles ?? 1e6,
    q: a.notch_sensitivity ?? 1.0,
    f: a.fatigue_strength_fraction ?? 0.9,
  };
}

function marinProduct(factors) {
  let product = 1.0;
  for (const v of Object.values(factors || {})) product *= v;
  return product;
}

function crossCheck(a) {
  const { kt, q, f } = defaults(a);
  const sut = a.ultimate_strength_mpa;
  if (a.yield_strength_mpa !== undefined && a.yield_strength_mpa > sut) {
    return 'yield_strength_mpa: must not exceed ultimate_strength_mpa';
  }
  const se = marinProduct(a.surface_and_size_factors) * a.endurance_limit_mpa;
  if (se >= f * sut) {
    return 'endurance_limit_mpa: the corrected endurance limit must be below f x Sut; check endurance_limit_mpa';
  }
  const kf = 1.0 + q * (kt - 1.0);
  if (kf * a.mean_stress_mpa >= sut) {
    return 'mean_stress_mpa: mean stress (with Kf) reaches Sut: static failure, not a fatigue case';
  }
  if (a.mean_stress_mpa + a.stress_amplitude_mpa >= sut) {
    return 'stress_amplitude_mpa: nominal tensile peak reaches or exceeds Sut, so fatigue life cannot be established';
  }
  return null;
}

// Accepted domain: a JSON object that passes validate(inputSchema) and crossCheck, the checks the server runs first:
// finite JSON numbers within each field's bounds (mean stress -5000 to 5000 MPa, strengths in (0, 5000] MPa, Marin
// factors in (0, 1], Kt 1 to 20, q 0 to 1, f in (0, 1], cycles in (0, 1e12]), Sy <= Sut, Se < f Sut, Kf sm < Sut and
// sm + sa < Sut. They are repeated here so a direct call refuses booleans, text, null, NaN, infinities, BigInt,
// dates, arrays, objects, out-of-range numbers and unknown fields the same way.
function compute(a) {
  const problem = validate(inputSchema, a) || crossCheck(a);
  if (problem) throw new RefusedInput(problem);
  const { kt, cycles: nReq, q, f } = defaults(a);
  const saNom = a.stress_amplitude_mpa;
  const smNom = a.mean_stress_mpa;
  const sut = a.ultimate_strength_mpa;
  const sePrime = a.endurance_limit_mpa;
  const sy = a.yield_strength_mpa ?? null;
  const marinUsed = { ...(a.surface_and_size_factors || {}) };
  const marin = marinProduct(marinUsed);
  const se = marin * sePrime;

  const kf = 1.0 + q * (kt - 1.0);
  const sa = kf * saNom;
  const sm = kf * smNom;

  const warnings = [];
  const notEstablished = [];

  let nGood;
  let nGerb;
  let nSod;
  if (sm <= 0.0) {
    nGood = se / sa;
    nGerb = nGood;
    nSod = sy !== null ? se / sa : null;
    if (sm < 0.0) warnings.push('compressive mean stress: no mean-stress benefit taken (n = Se / sigma_a)');
  } else {
    nGood = 1.0 / (sa / se + sm / sut);
    const r = (2.0 * sm * se) / (sut * sa);
    // Rationalised positive root of n sa / Se + (n sm / Sut)^2 = 1, as in digitalmodel b89e84715b (#8101). The equal form
    // 0.5 (Sut / sm)^2 (sa / Se) (-1 + sqrt(1 + r^2)) cancels for a small mean: 1 + r^2 rounds to 1 and n came out 0.
    nGerb = 2.0 * (se / sa) / (1.0 + Math.sqrt(1.0 + r * r));
    nSod = sy !== null ? 1.0 / (sa / se + sm / sy) : null;
  }

  const peakElastic = kt * (saNom + Math.abs(smNom));
  let nYield = null;
  let nPeak = null;
  if (sy === null) {
    notEstablished.push('Soderberg factor and first-cycle yield: yield_strength_mpa not given');
  } else {
    nYield = sy / (sa + Math.abs(sm));
    nPeak = sy / peakElastic;
    // Kt >= Kf, so this warning also covers every exceedance on the fatigue stresses.
    if (nPeak < 1.0) warnings.push('First-cycle yield: the elastic peak stress (Kt times the nominal absolute peak) exceeds Sy. '
      + 'Local yielding invalidates the elastic notch assumption.');
  }

  const fos = { goodman: nGood, gerber: nGerb, soderberg: nSod };
  let governing = null;
  for (const k of Object.keys(fos)) {
    if (fos[k] !== null && (governing === null || fos[k] < fos[governing])) governing = k;
  }

  // Basquin line through (1e3, f Sut) and (1e6, Se)
  const aB = (f * sut) ** 2 / se;
  const b = -Math.log10((f * sut) / se) / 3.0;
  // Resolve round-off at the two S-N endpoints before computing life and margin.
  const atStress = (value, limit) => Math.abs(value - limit) <= 4 * Number.EPSILON * limit;
  let sRev = sm > 0.0 ? sa * sut / (sut - sm) : sa;
  if (atStress(sRev, se)) sRev = se;
  else if (atStress(sRev, f * sut)) sRev = f * sut;
  const infinite = sRev <= se;
  let life = null;
  if (!infinite) {
    life = sRev === f * sut ? 1e3 : (sRev / aB) ** (1.0 / b);
    if (life < 1e3) warnings.push('Basquin life below 1e3 cycles: low-cycle regime, outside the high-cycle line');
  }

  let sf;
  if (nReq <= 1e6) {
    if (nReq < 1e3) warnings.push('cycles below 1e3: S-N line not valid; strength capped at f x Sut');
    sf = nReq <= 1e3 ? f * sut : nReq === 1e6 ? se : aB * nReq ** b;
  } else {
    sf = se;
    warnings.push('cycles above 1e6: Se taken as the fatigue strength (steels with a knee); '
      + 'materials without an endurance limit need a test-based S-N curve');
  }
  const margin = sf / sRev - 1.0;

  return {
    result: {
      fatigue_stress_concentration_kf: kf,
      marin_product: marin,
      surface_and_size_factors: marinUsed,
      corrected_endurance_limit_mpa: se,
      local_stress_amplitude_mpa: sa,
      local_mean_stress_mpa: sm,
      factor_of_safety: fos,
      governing_criterion: governing,
      governing_factor_of_safety: fos[governing],
      first_cycle_yield_factor_of_safety: nYield,
      first_cycle_yield_criterion: 'Langer line on the Kf-amplified stresses: n = Sy / (sigma_a + |sigma_m|)',
      elastic_peak_stress_mpa: peakElastic,
      elastic_peak_yield_factor_of_safety: nPeak,
      elastic_peak_yield_criterion: 'n = Sy / (Kt (sigma_a,nom + |sigma_m,nom|)), the elastic peak, independent of the notch sensitivity',
      basquin: { a_mpa: aB, b, relation: 'Sf = a N^b, 1e3 <= N <= 1e6' },
      equivalent_reversed_stress_mpa: sRev,
      infinite_life: infinite,
      life_cycles: life,
      fatigue_strength_at_cycles_mpa: sf,
      margin_of_safety: margin,
      margin_criterion: 'MS = Sf(N) / sigma_rev - 1 (Goodman equivalent reversed stress)',
      not_established: notEstablished,
    },
    method: 'Stress-life method of Shigley Ch. 6. Corrected endurance limit Se = (product of Marin factors) x Se\'. '
      + 'Both stresses are multiplied by Kf = 1 + q (Kt - 1). Modified Goodman 1 / n = sa / Se + sm / Sut; Soderberg '
      + '1 / n = sa / Se + sm / Sy; Gerber n = (1/2) (Sut / sm)^2 (sa / Se) (-1 + sqrt(1 + r^2)) with r = 2 sm Se / (Sut sa), '
      + 'evaluated as n = 2 (Se / sa) / (1 + sqrt(1 + r^2)), which does not cancel for a small mean; for a '
      + 'compressive mean n = Se / sa (no benefit taken). The governing criterion is the lowest fatigue factor. '
      + 'Yield is checked separately on the Kf stresses and the absolute elastic peak with Kt. Basquin line '
      + 'Sf = a N^b through (1e3, f Sut) and (1e6, Se); life from the Goodman equivalent reversed stress '
      + 'sigma_rev = sa / (1 - sm / Sut); margin of safety Sf(N) / sigma_rev - 1, with Sf = Se above 1e6 cycles.',
    references: [...REFERENCES],
    citations: [{
      code_id: "Shigley's Mechanical Engineering Design", publisher: 'McGraw-Hill (Budynas and Nisbett)', revision: '10th ed.',
      section: 'Ch. 6 (stress-life method; fluctuating-stress criteria)',
      note: 'Chapter-level locators as ported by digitalmodel fatigue.fatigue_margin (digitalmodel #8070); equation numbers not checked against the text.',
    }],
    assumptions: [
      'Unwelded parent material: the mean-stress criteria do not apply to as-welded details (use sn_fatigue_life with a weld class).',
      'Uniaxial stress; Kf applied to both the alternating and the mean stress.',
      `Fraction f = ${f} of Sut at 1e3 cycles; Shigley gives 0.9 below about 490 MPa Sut and a figure above that.`,
    ],
    validity_range: [
      'High-cycle fatigue, 1e3 to 1e6 cycles on the S-N line; Se taken above 1e6 cycles (materials with a knee).',
      'Screening of one stress state; not a design verification.',
    ],
    warnings,
  };
}

// Synthetic steel part chosen for hand arithmetic: Se = 0.8 x 225 = 180 MPa, sigma_rev = 200 / (1 - 50 / 450) = 225 MPa.
const EXAMPLE = {
  stress_amplitude_mpa: 200,
  mean_stress_mpa: 50,
  ultimate_strength_mpa: 450,
  yield_strength_mpa: 300,
  endurance_limit_mpa: 225,
  surface_and_size_factors: { ka: 0.8 },
  cycles: 100000,
};

module.exports = {
  name: 'fatigue_margin_screen',
  listTitle: 'Fatigue margin',
  title: 'Fatigue margin of an unwelded part (Goodman, Basquin)',
  description: 'Goodman, Gerber, Soderberg factors, S-N life and margin of an unwelded part (Shigley Ch. 6).',
  inputSchema,
  crossCheck,
  compute,
  evidence: {
    checked_against: {
      check_kind: 'hand calculation only',
      comparator: 'The hand check of the golden reference case (the tool example), worked again in this batch: Se = 0.8 x 225 = '
        + '180 MPa; Goodman n = 1 / (200/180 + 50/450) = 0.818; Soderberg n = 1 / (200/180 + 50/300) = 0.783 (governs); '
        + 'sigma_rev = 200 / (1 - 50/450) = 225 MPa; Basquin a = 405^2 / 180 = 911.25 MPa, b = -log10(405/180) / 3 = -0.11739, '
        + 'N = 1.494e5 cycles. The Shigley Ch. 6 closed forms are written by hand in the test of this tool; '
        + 'the other golden values are digitalmodel fatigue.fatigue_margin.fatigue_margin_screen (review basis of the golden case). '
        + 'No published worked example is pinned.',
    },
    known_limits: [
      'Unwelded parent material only: the mean-stress criteria do not apply to as-welded details.',
      'Uniaxial stress with Kf on both the alternating and the mean stress; multiaxial and variable-amplitude loading are not covered.',
      'Above 1e6 cycles Se is taken as the fatigue strength, which overstates the life of materials without an endurance limit.',
      'Shigley Ch. 6 is cited at chapter level; equation numbers are not checked against the text.',
    ],
  },
  portedFrom: ['digitalmodel.fatigue.fatigue_margin.fatigue_margin_screen'],
  source: 'mcp-server/tools/fatigue-margin-screen.js',
  links: {},
  example: EXAMPLE,
  catalog: {
    label: { text: 'fatigue margin of an unwelded part', intro: 'check a shaft or bracket against Goodman, Gerber and Soderberg' },
    page: {
      summary: 'Modified Goodman, Gerber and Soderberg factors of safety, first-cycle yield, the corrected endurance limit, '
        + 'Basquin life and the margin of safety at a cycle count, for one alternating plus mean stress on an unwelded part.',
      basis: "Stress-life method of Shigley's Mechanical Engineering Design, 10th ed., Ch. 6, as ported by digitalmodel",
      example: 'A machined steel part with Sut 450 MPa, Sy 300 MPa and an uncorrected endurance limit of 225 MPa (surface '
        + 'factor 0.8) sees 200 MPa alternating on a 50 MPa mean. What are its fatigue factors of safety, and what is its '
        + 'life and margin at 100,000 cycles?',
    },
  },
};
