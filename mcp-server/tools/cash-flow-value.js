'use strict';

// Net present value, internal rate of return and payback of an equally spaced cash flow stream.
// Port of worldenergydata.fdas.core.financial (calculate_npv, payback_analysis) and
// worldenergydata.common.finance (internal_rates_of_return, select_internal_rate), the reference
// that worldenergydata #2523 (PRO-142) leaves for the discount basis and the payback.

const { RefusedInput } = require('./common');

const ZERO_RATE = -1e-9; // a root this close below zero breaks even (finance._ZERO_RATE)
const SAME_ROOT = 1e-7; // relative spacing below which two roots are one rate (finance._SAME_ROOT)
const SCAN_POINTS = 4000;
const DEPTH = 4; // derivatives of P used to separate its sign changes; pairs of zeros of P^(4) in one interval are not seen
const MAX_FLOWS = 600;

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['cash_flows', 'discount_rate_percent', 'period'],
  properties: {
    cash_flows: { type: 'array', minItems: 2, maxItems: MAX_FLOWS, description: 'first at time 0 [currency]', items: { type: 'number', minimum: -1e13, maximum: 1e13 } },
    discount_rate_percent: { type: 'number', minimum: -99, maximum: 1000, description: 'per year [%]' },
    period: { enum: ['monthly', 'annual'] },
  },
};

/** Sign of P(x) = sum CF[t] x^t for x > 0, evaluated without overflow (Horner on x or 1/x). */
function poly(flows, x) {
  if (x <= 1) {
    let v = 0;
    for (let t = flows.length - 1; t >= 0; t--) v = v * x + flows[t];
    return v;
  }
  // x^-n P(x) = sum CF[t] y^(n-t) with y = 1/x: same sign as P.
  const y = 1 / x;
  let v = 0;
  for (let t = 0; t < flows.length; t++) v = v * y + flows[t];
  return v;
}

// Express the supplied decimals in a common unit without assuming two currency places.
function decimalUnits(values) {
  const parts = values.map(value => {
    const [mantissa, exponent] = value.toExponential().split('e');
    const [whole, fraction = ''] = mantissa.split('.');
    return [BigInt(whole + fraction), Number(exponent) - fraction.length];
  });
  const unit = Math.min(...parts.map(([, exponent]) => exponent));
  return parts.map(([integer, exponent]) => integer * 10n ** BigInt(exponent - unit));
}

// Sign of P(x) at x = a/b using integers, multiplying through by b^degree.
function preciseSign(coefficients, x) {
  const [a, b] = decimalUnits([x, 1]);
  let value = 0n, power = 1n;
  for (let t = coefficients.length - 1; t >= 0; t--) {
    value = value * a + coefficients[t] * power;
    power *= b;
  }
  return value < 0n ? -1 : value > 0n ? 1 : 0;
}

function bisect(f, a, b, fa) {
  for (let i = 0; i < 200; i++) {
    const m = 0.5 * (a + b);
    if (m <= a || m >= b) break;
    const fm = f(m);
    if (fm === 0) return m;
    if ((fa < 0) === (fm < 0)) { a = m; fa = fm; } else b = m;
  }
  return 0.5 * (a + b);
}

// Integer polynomials, lowest power first. For x > 0, dropping zero coefficients at either end
// changes no sign and no positive root, and keeps the floating evaluation in poly from underflowing.
const trim = c => {
  let first = 0, last = c.length - 1;
  while (first <= last && c[first] === 0n) first++;
  while (last >= first && c[last] === 0n) last--;
  return c.slice(first, last + 1);
};
const derivative = c => c.slice(1).map((v, i) => BigInt(i + 1) * v);
const absBig = v => (v < 0n ? -v : v);
const gcdBig = (a, b) => { while (b) [a, b] = [b, a % b]; return absBig(a); };

const bitLength = v => absBig(v).toString(2).length;
// Floating copies for poly, all divided by one power of two 2^shift so that none overflows. Each is
// rounded from its own top 53 bits, so a small coefficient keeps its value instead of being cut to 0.
function toFloats(c) {
  const shift = Math.max(0, Math.max(...c.map(bitLength)) - 900);
  return c.map(v => {
    const k = Math.max(0, bitLength(v) - 53);
    return Number(v >> BigInt(k)) * 2 ** (k - shift);
  });
}

// Monic gcd(P, P') modulo a prime p < 2^26, so that products of residues are exact in floats.
function gcdModPrime(c, p) {
  const P = BigInt(p);
  const mod = q => {
    const r = q.map(v => Number(((v % P) + P) % P));
    while (r.length && r[r.length - 1] === 0) r.pop();
    return r;
  };
  const inverse = v => { // v^(p - 2) mod p
    let result = 1, base = v, e = p - 2;
    while (e > 0) { if (e % 2) result = (result * base) % p; base = (base * base) % p; e = Math.floor(e / 2); }
    return result;
  };
  let a = mod(c), b = mod(derivative(c));
  while (b.length) {
    const inv = inverse(b[b.length - 1]), shift = b.length - 1;
    for (let i = a.length - 1; i >= shift; i--) {
      const q = (a[i] * inv) % p;
      if (q) for (let j = 0; j < b.length; j++) a[i - shift + j] = (a[i - shift + j] + p - (q * b[j]) % p) % p;
    }
    while (a.length && a[a.length - 1] === 0) a.pop();
    [a, b] = [b, a];
  }
  const inv = inverse(a[a.length - 1]);
  return a.map(v => (v * inv) % p);
}

// True when the integer polynomial d (primitive) divides c. By Gauss's lemma the quotient then has
// integer coefficients, so every step of the long division must divide exactly.
function divides(d, c) {
  const r = c.slice(), lead = d[d.length - 1], shift = d.length - 1;
  for (let i = r.length - 1; i >= shift; i--) {
    if (r[i] % lead !== 0n) return false;
    const q = r[i] / lead;
    for (let j = 0; j < d.length; j++) r[i - shift + j] -= q * d[j];
  }
  return r.every(v => v === 0n);
}

function* primesBelow(n) {
  for (let p = n - 1; p > 2; p -= 2) {
    let prime = p % 2 === 1;
    for (let f = 3; prime && f * f <= p; f += 2) if (p % f === 0) prime = false;
    if (prime) yield p;
  }
}

// G = gcd(P, P') over the integers; its roots are the repeated roots of P, and G = 1 when there are none.
// The images of G modulo primes that do not divide the leading coefficient L of P are combined by the
// Chinese remainder theorem, scaled by L so that the coefficients are integers. A prime whose image has
// higher degree is unlucky and is skipped. The result is returned only once it divides P and P' exactly:
// it then divides G, and its degree is not below that of G, so it is G. Degree 0 modulo one such prime
// proves G = 1 at once.
function repeatedPart(c) {
  const lead = c[c.length - 1], dc = derivative(c);
  let degree = Infinity, combined = null, modulus = 1n;
  for (const p of primesBelow(2 ** 26)) {
    const P = BigInt(p);
    if (lead % P === 0n) continue;
    const g = gcdModPrime(c, p);
    if (g.length === 1) return [1n];
    if (g.length - 1 > degree) continue;
    if (g.length - 1 < degree) { degree = g.length - 1; combined = null; modulus = 1n; }
    const l = Number(((lead % P) + P) % P);
    const image = g.map(v => BigInt((v * l) % p));
    if (!combined) combined = image;
    else {
      const m = modulus % P;
      let inv = 1n; // modulus^(p - 2) mod p
      for (let base = m, e = P - 2n; e > 0n; e >>= 1n, base = (base * base) % P) if (e & 1n) inv = (inv * base) % P;
      combined = combined.map((v, i) => v + modulus * ((((image[i] - v) % P + P) * inv) % P));
    }
    modulus *= P;
    const half = modulus / 2n;
    const symmetric = combined.map(v => (v > half ? v - modulus : v));
    const content = symmetric.reduce(gcdBig, 0n);
    const candidate = symmetric.map(v => v / content);
    if (divides(candidate, c) && divides(candidate, dc)) return candidate;
  }
  throw new Error('no prime left for gcd(P, P\')');
}

/** Distinct roots x > 0 of the integer polynomial c, in ascending order. */
function positiveRoots(c) {
  const exact = trim(c);
  if (!(exact.some(v => v > 0n) && exact.some(v => v < 0n))) return [];
  // Level k holds P^(k): its integer coefficients, floats and magnitudes.
  const levels = [];
  for (let q = exact, k = 0; k <= DEPTH && q.length > 1; k++, q = derivative(q)) {
    const e = trim(q), f = toFloats(e);
    levels.push({ exact: e, f, abs: f.map(Math.abs) });
  }
  // Sign of P^(k)(x), from the integers where the floats cancel. Near a repeated root, cancellation
  // can reverse the sign of a derivative and put a stationary point in the wrong interval.
  const S = (k, x) => {
    const { f, exact: e, abs } = levels[k];
    const v = poly(f, x);
    return Math.abs(v) <= 1e-12 * poly(abs, x) ? preciseSign(e, x) : v;
  };
  // Zeros of P^(k) strictly inside (a, b) where P^(k) changes sign. Between consecutive such zeros
  // of P^(k+1), P^(k) is monotone and so changes sign at most once. At the last level only a sign
  // change between a and b is seen. A zero without a sign change is a repeated root, found below.
  // Where P^(k)(x) = 0 exactly, its sign just to the right (side 1) or left (side -1) of x is that
  // of side^j P^(k+j)(x) for the lowest j whose derivative does not vanish there, found exactly.
  const near = (k, x, side) => {
    for (let q = derivative(levels[k].exact), j = 1; q.length; q = derivative(q), j++) {
      const s = preciseSign(q, x);
      if (s) return j % 2 && side < 0 ? -s : s;
    }
    throw new Error('constant polynomial has no zero');
  };
  function zerosInside(k, a, b) {
    const knots = k + 1 < levels.length ? zerosInside(k + 1, a, b) : [];
    const zeros = [];
    let x0 = a, s0 = S(k, a);
    if (s0 === 0) s0 = near(k, a, 1);
    for (const x1 of [...knots, b]) {
      let s1 = S(k, x1);
      const zero = s1 === 0;
      if (zero) s1 = near(k, x1, -1);
      if ((s0 < 0) !== (s1 < 0)) zeros.push(bisect(x => S(k, x), x0, x1, s0));
      if (zero && x1 !== b) zeros.push(x1);
      x0 = x1;
      s0 = zero ? near(k, x1, 1) : s1;
    }
    return zeros;
  }
  // Sign changes on a log grid of x = 1 / (1 + rate), refined by bisection.
  const lo = Math.log(1e-6), hi = Math.log(1e6);
  const grid = [];
  for (let i = 0; i <= SCAN_POINTS; i++) grid.push(i === 0 ? 1e-6 : i === SCAN_POINTS ? 1e6 : Math.exp(lo + (hi - lo) * i / SCAN_POINTS));
  const roots = [];
  grid.forEach((x, i) => {
    if (S(0, x) === 0) roots.push(x);
    if (i > 0) roots.push(...zerosInside(0, grid[i - 1], x));
  });
  // A root where P touches zero is a root of gcd(P, P'), which has lower degree: search it the same way.
  if (exact.length > 2) {
    const g = repeatedPart(exact);
    if (g.length > 1) roots.push(...positiveRoots(g));
  }
  const distinct = [];
  for (const root of roots.sort((p, q) => p - q)) {
    const group = distinct[distinct.length - 1];
    if (group && root - group[group.length - 1] <= SAME_ROOT * root) group.push(root);
    else distinct.push([root]);
  }
  return distinct.map(g => g.reduce((s, r) => s + r, 0) / g.length);
}

/** Return the IRRs found, in ascending order, from decimalUnits(cash flows). */
function internalRates(amounts) {
  return positiveRoots(amounts).map(x => 1 / x - 1).sort((p, q) => p - q);
}

/** finance.select_internal_rate: the single rate, or the only one at or above zero; otherwise none. */
function selectRate(rates) {
  if (!rates.length) return { rate: null, reason: 'no rate gives a net present value of zero' };
  const chosen = rates.length === 1 ? rates : rates.filter(r => r >= ZERO_RATE);
  if (chosen.length !== 1) return { rate: null, reason: `not unique; rates per period: ${rates.map(r => Number(r.toPrecision(6))).join(', ')}` };
  return { rate: chosen[0], reason: null };
}

/** financial.payback_analysis. */
function payback(flows, perYear) {
  const cumulative = [];
  let balance = 0n;
  let magnitude = 0n;
  for (const flow of flows) {
    balance += flow;
    magnitude += flow < 0n ? -flow : flow;
    // Allow Number.EPSILON times the absolute flows for rounded inputs such as 1000 / 12.
    // Keep the exact balance for subsequent periods.
    cumulative.push(balance < 0n && -balance * (1n << 52n) <= magnitude ? 0n : balance);
  }
  const firstNegative = cumulative.findIndex(c => c < 0);
  if (firstNegative < 0) {
    return { status: 'not_applicable', periods: null, years: null, falls_below_zero_again_at: null,
      note: 'not applicable: the cumulative cash flow is never below zero (no investment to recover)' };
  }
  const offset = cumulative.slice(firstNegative).findIndex(c => c >= 0);
  if (offset < 0) {
    return { status: 'not_reached', periods: null, years: null, falls_below_zero_again_at: null,
      note: `not reached within ${flows.length} periods` };
  }
  const periods = firstNegative + offset;
  const years = periods / perYear;
  const again = cumulative.slice(periods).findIndex(c => c < 0);
  const fmt = v => String(Number(v.toPrecision(6)));
  if (again >= 0) {
    return { status: 'reached', periods, years, falls_below_zero_again_at: periods + again,
      note: `first payback at period ${periods} (${fmt(years)} years); the cumulative cash flow falls below zero again at period ${periods + again}` };
  }
  return { status: 'reached', periods, years, falls_below_zero_again_at: null, note: `payback at period ${periods} (${fmt(years)} years)` };
}

function compute(args) {
  const flows = args.cash_flows;
  const annual = args.discount_rate_percent / 100;
  const monthly = args.period === 'monthly';
  const perYear = monthly ? 12 : 1;
  // financial.calculate_npv: a monthly period compounds the annual rate, (1 + r)^(1/12) - 1.
  const periodRate = monthly ? (1 + annual) ** (1 / 12) - 1 : annual;
  let npv = 0;
  flows.forEach((cf, t) => { npv += cf / (1 + periodRate) ** t; });
  if (!Number.isFinite(npv)) throw new RefusedInput('the net present value falls outside the numeric range of this screen');
  const amounts = decimalUnits(flows);
  const rates = internalRates(amounts);
  const { rate, reason } = flows.every(v => v === 0)
    ? { rate: null, reason: 'indeterminate IRR because NPV is zero at every rate above -100 % per period' }
    : selectRate(rates);
  const irrAnnual = rate === null ? null : (monthly ? (1 + rate) ** 12 - 1 : rate);
  const pb = payback(amounts, perYear);
  const warnings = [];
  if (rate === null) warnings.push(`No rate of return is given: ${reason}.`);
  if (pb.falls_below_zero_again_at !== null) warnings.push(`The cumulative cash flow falls below zero again at period ${pb.falls_below_zero_again_at}.`);
  return {
    result: {
      npv,
      discount_rate_per_period: periodRate,
      period: args.period,
      irr_per_period: rate,
      irr_annual: irrAnnual,
      irr_note: reason,
      rates_per_period: rates,
      payback_status: pb.status,
      payback_periods: pb.periods,
      payback_years: pb.years,
      payback_falls_below_zero_again_at: pb.falls_below_zero_again_at,
      payback_note: pb.note,
    },
    method: 'NPV = sum CF[t] / (1 + i)^t, t = 0 for the first flow, i = the period rate: the annual rate, or (1 + r)^(1/12) - 1 '
      + 'for monthly flows. IRR: every rate with NPV = 0 (real positive roots of sum CF[t] x^t, x = 1/(1 + i)); one is given only '
      + 'when it is the only rate, or the only one at or above zero. Payback: first period at which the cumulative flow, having '
      + 'been below zero, is back at zero or above.',
    references: ['NumPy Financial 1.0.0 (2019), npv and irr (first cash flow at time zero; rate per cash-flow interval)'],
    assumptions: [
      `Equally spaced ${monthly ? 'monthly' : 'annual'} flows; the first at time 0 (undiscounted), each later one at the end of its period.`,
      `The rate is ${args.discount_rate_percent} % per year${monthly ? `, applied as ${(periodRate * 100).toPrecision(6)} % per month` : ''}.`,
      'Arithmetic on the numbers given, in their own currency; no tax, inflation or financing is added.',
    ],
    validity_range: [
      'This is arithmetic on the user\'s numbers, not investment advice; it approves no investment or design.',
      'Rates of return are searched between -99.9999 % and +99,999,900 % per period; at most 600 flows.',
    ],
    warnings,
  };
}

const EXAMPLE = { cash_flows: [-1000, 300, 400, 500, 200], discount_rate_percent: 10, period: 'annual' };

module.exports = {
  name: 'cash_flow_value',
  title: 'Cash flow value, rate of return and payback',
  description: 'NPV, IRR (unique or sole nonnegative) and payback of equally spaced flows. Arithmetic, not investment advice.',
  inputSchema,
  crossCheck: () => null,
  compute,
  unitChecks: [],
  portedFrom: [
    'worldenergydata.fdas.core.financial.calculate_npv',
    'worldenergydata.fdas.core.financial.payback_analysis',
    'worldenergydata.common.finance.internal_rates_of_return',
  ],
  portedPackage: 'worldenergydata',
  source: 'mcp-server/tools/cash-flow-value.js',
  links: {},
  evidence: {
    checked_against: {
      check_kind: 'hand calculation only',
      comparator: 'The hand check of the golden review basis, worked again in this batch for the tool example: '
        + 'NPV = -1000 + 300 / 1.1 + 400 / 1.1^2 + 500 / 1.1^3 + 200 / 1.1^4 = 115.566; IRR 15.322 % per period by bisection on '
        + 'the same flows; the cumulative flow -1000, -700, -300, 200 is back above zero at period 3, the tool values. '
        + 'Parity with the field economics functions of worldenergydata: 9 cases. No published worked example is pinned.',
    },
    known_limits: [
      'Flows are equally spaced and end-of-period after the first; mid-period or irregular timing shifts the NPV, upward for flows that arrive earlier.',
      'A monthly rate is the annual rate compounded to the month, (1 + r)^(1/12) - 1; a nominal rate r / 12 is higher and gives a lower NPV for a cost followed by returns.',
      'The scan can miss closely spaced roots. Of the rates found, the tool selects a unique rate or the sole nonnegative rate. Payback ignores the time value of money.',
      'Arithmetic on the numbers given: no tax, inflation, financing or risk is added, and it is not investment advice.',
    ],
  },
  example: EXAMPLE,
  catalog: {
    order: 42,
    label: { rank: 42, text: 'cash flow value and payback', intro: 'value a cash flow and its payback' },
    page: {
      rank: 42,
      summary: 'Net present value, internal rate of return and payback period of equally spaced annual or monthly cash flows, '
        + 'with the rate, its period and the timing stated. The tool selects a rate only if it is unique or is the sole nonnegative rate.',
      basis: 'NumPy Financial 1.0.0 npv and irr conventions',
      example: 'An invented project costs one thousand now and returns 300, 400, 500 and 200 over the next four years. What are its NPV at '
        + '10 % a year, its rate of return and its payback?',
    },
  },
};
