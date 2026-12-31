'use strict';

// One-dimensional tolerance stack-up: worst case and root-sum-square (RSS), with Cp and Cpk of the gap.
// Port of digitalmodel.specialized.manufacturing.tolerance_stackup.tolerance_stackup_1d (#8076, part of
// digitalmodel#8063), with the same order of arithmetic (sums compensated as Python 3.12 sum()).
// The Monte Carlo method of the engine is not offered: its NumPy random stream cannot be reproduced here.
const { RefusedInput } = require('./common');
const { atLeast, atMost } = require('../limits');

const DISTRIBUTIONS = ['normal', 'uniform', 'triangular'];

const REFERENCES = [
  "NIST/SEMATECH e-Handbook of Statistical Methods, section 6.1.6 'What is Process Capability?': Cp, Cpk, Cpu, Cpl",
  'Worst-case and root-sum-square linear stack-up: closed form of the linear sum (derived in digitalmodel)',
  'Uniform sigma = half-band / sqrt(3); symmetric triangular sigma = half-band / sqrt(6)',
];

const SCREENING_NOTICE = 'Screening calculation only: a linear one-dimensional stack with independent links. '
  + 'Geometric tolerances, datum shifts and bonus tolerance are not modelled; a released design needs the '
  + "drawing's own tolerance analysis.";

const spec = { type: 'number', minimum: -1e6, maximum: 1e6, description: '[length]' };
const dev = { type: 'number', minimum: 0, maximum: 1e5, description: '[length]' };

const linkSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['nominal'],
  properties: {
    name: { type: 'string', maxLength: 40 },
    nominal: spec,
    tol: { ...dev, description: 'Or plus and minus [length]' },
    plus: dev,
    minus: dev,
    direction: { enum: [1, -1], description: 'Default +1 [-]' },
    distribution: { enum: DISTRIBUTIONS, description: 'Default normal' },
    sigma_level: { type: 'number', exclusiveMinimum: 0, maximum: 10, description: 'Normal links [-]' },
  },
};


const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['dimension_chain'],
  properties: {
    dimension_chain: { type: 'array', minItems: 1, maxItems: 50, items: linkSchema, },
    method: { enum: ['worst_case', 'rss'], description: 'Default worst_case' },
    lower_spec: spec,
    upper_spec: spec,
    sigma_level: { type: 'number', exclusiveMinimum: 0, maximum: 10, description: 'Default 3 [-]' },
  },
};

function crossCheck(a) {
  for (const [i, link] of a.dimension_chain.entries()) {
    const sided = 'plus' in link || 'minus' in link;
    if ('tol' in link && sided) return `dimension_chain.${i}: give tol or plus and minus, not both`;
    if (!('tol' in link) && !('plus' in link && 'minus' in link)) {
      return `dimension_chain.${i}: give tol, or both plus and minus`;
    }
  }
  if (a.lower_spec !== undefined && a.upper_spec !== undefined && a.upper_spec <= a.lower_spec) {
    return 'upper_spec must exceed lower_spec';
  }
  return null;
}

// erfc to near double precision: the positive-term series of erf below 1.5, Lentz continued fraction above.
function erfc(x) {
  if (x < 0) return 2 - erfc(-x);
  if (x < 1.5) {
    let term = x;
    let sum = x;
    for (let n = 1; n < 200 && Math.abs(term) > 1e-17 * Math.abs(sum); n += 1) {
      term *= (2 * x * x) / (2 * n + 1);
      sum += term;
    }
    return 1 - (2 / Math.sqrt(Math.PI)) * Math.exp(-x * x) * sum;
  }
  // erfc(x) = exp(-x^2) / sqrt(pi) / (x + (1/2) / (x + 1 / (x + (3/2) / (x + ...))))
  const tiny = 1e-300;
  let f = x;
  let c = x;
  let d = 0;
  for (let n = 1; n < 5000; n += 1) {
    const an = n / 2;
    d = x + an * d;
    d = d === 0 ? tiny : d;
    c = x + an / c;
    c = c === 0 ? tiny : c;
    d = 1 / d;
    const delta = c * d;
    f *= delta;
    if (Math.abs(delta - 1) < 1e-16) break;
  }
  return Math.exp(-x * x) / Math.sqrt(Math.PI) / f;
}

function capability(mu, s, lo, hi) {
  if (s === 0) return { cp: null, cpk: null, cpu: null, cpl: null };
  const cpu = hi === null ? null : (hi - mu) / (3.0 * s);
  const cpl = lo === null ? null : (mu - lo) / (3.0 * s);
  const cp = lo === null || hi === null ? null : (hi - lo) / (6.0 * s);
  const sided = [cpu, cpl].filter(v => v !== null);
  return { cp, cpk: sided.length ? Math.min(...sided) : null, cpu, cpl };
}

function normalOutOfSpec(mu, s, lo, hi, roundoff) {
  if (s === 0) return within(mu, mu, lo, hi, roundoff) ? 0.0 : 100.0;
  let frac = 0.0;
  if (lo !== null) frac += 0.5 * erfc((mu - lo) / (s * Math.sqrt(2.0)));
  if (hi !== null) frac += 0.5 * erfc((hi - mu) / (s * Math.sqrt(2.0)));
  return 100.0 * frac;
}

function within(min, max, lo, hi, roundoff) {
  if (lo === null && hi === null) return null;
  return (lo === null || atLeast(min, lo) || lo - min <= roundoff)
    && (hi === null || atMost(max, hi) || max - hi <= roundoff);
}

// Python 3.12 sum() of floats: Neumaier compensated summation (CPython builtin_sum_impl), so the port gives the
// engine's last bit. Plain left-to-right addition differs in the last bits, e.g. 3.55e-15 for 1.78e-15.
function sum(values) {
  let total = 0.0;
  let c = 0.0;
  for (const x of values) {
    const t = total + x;
    if (Math.abs(total) >= Math.abs(x)) c += (total - t) + x;
    else c += (x - t) + total;
    total = t;
  }
  return c !== 0 && Number.isFinite(c) ? total + c : total;
}

function link(i, raw, kDefault) {
  const name = raw.name === undefined ? `link ${i + 1}` : raw.name;
  const plus = 'tol' in raw ? raw.tol : raw.plus;
  const minus = 'tol' in raw ? raw.tol : raw.minus;
  const direction = raw.direction === undefined ? 1 : raw.direction;
  const distribution = raw.distribution || 'normal';
  const half = (plus + minus) / 2.0;
  let k;
  if (distribution === 'normal') k = raw.sigma_level === undefined ? kDefault : raw.sigma_level;
  else if (distribution === 'uniform') k = Math.sqrt(3.0);
  else k = Math.sqrt(6.0);
  return {
    name, nominal: raw.nominal, plus, minus, direction, distribution,
    mean: raw.nominal + (plus - minus) / 2.0, half_band: half, sigma: half / k,
  };
}

function compute(a) {
  const method = a.method || 'worst_case';
  const kDefault = a.sigma_level === undefined ? 3.0 : a.sigma_level;
  const lo = a.lower_spec === undefined ? null : a.lower_spec;
  const hi = a.upper_spec === undefined ? null : a.upper_spec;
  const links = a.dimension_chain.map((raw, i) => link(i, raw, kDefault));
  if (links.some(lk => !Number.isFinite(lk.mean) || !Number.isFinite(lk.sigma))) {
    throw new RefusedInput('dimension_chain: a link mean or sigma is not finite. Give finite nominal and deviations');
  }

  const gapNominal = sum(links.map(lk => lk.direction * lk.nominal));
  const wcMax = sum(links.map(lk => lk.direction * (lk.nominal + (lk.direction > 0 ? lk.plus : -lk.minus))));
  const wcMin = sum(links.map(lk => lk.direction * (lk.nominal + (lk.direction > 0 ? -lk.minus : lk.plus))));
  // Near zero, cancellation leaves rounding at the scale of the original dimensions.
  const roundoff = Number.EPSILON * sum(links.map(lk => Math.abs(lk.nominal) + Math.max(lk.plus, lk.minus)));
  const worst = { min: wcMin, max: wcMax, within_spec: within(wcMin, wcMax, lo, hi, roundoff) };

  const mean = sum(links.map(lk => lk.direction * lk.mean));
  const rssHalf = Math.sqrt(sum(links.map(lk => lk.half_band ** 2)));
  const sigma = Math.sqrt(sum(links.map(lk => lk.sigma ** 2)));
  const rss = {
    mean, half_band: rssHalf, min: mean - rssHalf, max: mean + rssHalf, sigma,
    percent_out_of_spec: lo === null && hi === null ? null : normalOutOfSpec(mean, sigma, lo, hi, roundoff),
    capability: capability(mean, sigma, lo, hi),
  };
  // Links that share a name are summed, so the shares always total 100 %.
  const shares = new Map();
  for (const lk of links) {
    const share = sigma > 0 ? (100.0 * lk.sigma ** 2) / sigma ** 2 : 0.0;
    shares.set(lk.name, (shares.get(lk.name) || 0.0) + share);
  }

  const warnings = [];
  if (links.some(lk => lk.distribution !== 'normal')) {
    warnings.push('RSS limits use the half-bands; gap sigma uses each link\'s own distribution '
      + '(the RSS half-band may differ from 3 gap sigma)');
  }
  if (lo !== null || hi !== null) warnings.push('RSS out-of-specification fraction takes the gap as normal');

  return {
    result: {
      method,
      gap_nominal: gapNominal,
      limits: method === 'rss' ? { min: rss.min, max: rss.max } : { min: worst.min, max: worst.max },
      worst_case: worst,
      rss,
      variance_contribution: [...shares].map(([name, percent]) => ({ name, percent })),
      links,
      specification: { lower: lo, upper: hi },
    },
    method: 'Gap = sum(direction x dimension). Worst case: every link at the limit that widens, then narrows, the gap. '
      + 'RSS: each link centred on its band, mean = nominal + (plus - minus) / 2, half-band t = (plus + minus) / 2; '
      + 'gap half-band sqrt(sum t^2) and gap sigma sqrt(sum (t / k)^2), k = sigma_level (normal), sqrt(3) (uniform) or '
      + 'sqrt(6) (triangular). Out-of-specification fraction from a normal gap; Cp = (USL - LSL) / (6 sigma), '
      + 'Cpk = min(USL - mean, mean - LSL) / (3 sigma) (NIST/SEMATECH 6.1.6).',
    references: [...REFERENCES],
    citations: [{
      code_id: 'NIST/SEMATECH e-Handbook of Statistical Methods', publisher: 'NIST', revision: 'online edition',
      section: '6.1.6 What is Process Capability?',
      note: 'Cp and Cpk definitions as ported by digitalmodel specialized.manufacturing.tolerance_stackup (#8076).',
    }],
    assumptions: [
      'Links are independent and the stack is linear in one direction.',
      'Each link is given as its effective size tolerance: ASME Y14.5 datums and bonus tolerance are not modelled.',
      SCREENING_NOTICE,
    ],
    validity_range: [
      'One-dimensional linear chains; no angular or 2D/3D stacks.',
      'Monte Carlo is not offered by this tool; digitalmodel tolerance_stackup_1d has it with a fixed seed.',
    ],
    warnings,
  };
}

// Synthetic three-link chain chosen for hand arithmetic: gap 30.5 - 10 - 20 = 0.5; worst case 0.5 -/+ 0.5;
// RSS half-band sqrt(0.2^2 + 0.1^2 + 0.2^2) = 0.3.
const EXAMPLE = {
  dimension_chain: [
    { name: 'housing', nominal: 30.5, tol: 0.2 },
    { name: 'spacer', nominal: 10, tol: 0.1, direction: -1 },
    { name: 'shaft', nominal: 20, tol: 0.2, direction: -1 },
  ],
  method: 'rss',
  lower_spec: 0,
  upper_spec: 1,
};

module.exports = {
  name: 'tolerance_stackup_1d',
  title: 'Tolerance stack-up, one dimension (worst case and RSS)',
  description: '1D gap stack-up: worst case, RSS, out-of-spec % and Cp/Cpk. No GD&T.',
  inputSchema,
  crossCheck,
  compute,
  erfc,
  portedFrom: ['digitalmodel.specialized.manufacturing.tolerance_stackup.tolerance_stackup_1d'],
  source: 'mcp-server/tools/tolerance-stackup-1d.js',
  links: {},
  evidence: {
    checked_against: {
      check_kind: 'hand calculation only',
      comparator: 'The linear-stack closed forms of the golden review basis, worked again in this batch for the tool example: '
        + 'gap 30.5 - 10 - 20 = 0.5; worst case 0 to 1; RSS half-band sqrt(0.2^2 + 0.1^2 + 0.2^2) = 0.300, sigma 0.1, '
        + 'Cp = 1 / 0.6 = 1.667 and Cpk = 0.5 / 0.3 = 1.667, the tool values. Parity with digitalmodel '
        + 'specialized.manufacturing.tolerance_stackup.tolerance_stackup_1d: 8 cases. No published worked example is pinned.',
    },
    known_limits: [
      'One-dimensional linear chains only; angular, 2D and 3D stacks are not covered.',
      'Links are independent; correlated links make the RSS band too narrow.',
      'Each link is its effective size tolerance: ASME Y14.5 datums and bonus tolerance are not modelled.',
      'The RSS percent out of specification assumes normal links at the stated sigma level; worst case is the bound when that is not established.',
    ],
  },
  example: EXAMPLE,
  catalog: {
    label: { text: 'tolerance stack-up', intro: 'stack a dimension chain by worst case and RSS' },
    page: {
      summary: 'Gap of a one-dimensional dimension chain by worst case and root-sum-square, with the gap standard '
        + 'deviation, the percentage out of specification for a normal gap and Cp and Cpk (NIST/SEMATECH 6.1.6).',
      basis: 'Linear stack-up closed form and NIST/SEMATECH 6.1.6, as ported by digitalmodel',
      example: 'A 10 ± 0.1 mm spacer and a 20 ± 0.2 mm shaft sit inside a 30.5 ± 0.2 mm housing; the gap shall be '
        + 'between 0 and 1 mm. What are the worst-case and RSS gap limits, and what are Cp and Cpk?',
    },
  },
};
