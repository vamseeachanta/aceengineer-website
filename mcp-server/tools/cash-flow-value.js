'use strict';

// Net present value, internal rate of return and payback of an equally spaced cash flow stream.
// Port of worldenergydata.fdas.core.financial (calculate_npv, payback_analysis) and
// worldenergydata.common.finance (internal_rates_of_return, select_internal_rate), the reference
// that worldenergydata #2523 (PRO-142) leaves for the discount basis and the payback.

const { RefusedInput } = require('./common');

const ZERO_RATE = -1e-9; // a root this close below zero breaks even (finance._ZERO_RATE)
const SAME_ROOT = 1e-7; // relative spacing below which two roots are one rate (finance._SAME_ROOT)
const SCAN_POINTS = 4000;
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

/** P scaled as in poly() but with |CF|: the size of the terms that cancel at a root. */
function polyAbs(flows, x) {
  return poly(flows.map(Math.abs), x);
}

/** Sign of P'(x) for x > 0, scaled as in poly() (x^-(n-1) P'(x) when x > 1). */
function dpoly(flows, x) {
  return poly(flows.slice(1).map((v, i) => (i + 1) * v), x);
}

function bisect(f, a, b) {
  let fa = f(a);
  for (let i = 0; i < 200; i++) {
    const m = 0.5 * (a + b);
    if (m <= a || m >= b) break;
    const fm = f(m);
    if (fm === 0) return m;
    if ((fa < 0) === (fm < 0)) { a = m; fa = fm; } else b = m;
  }
  return 0.5 * (a + b);
}

// A root of even multiplicity touches zero without a sign change. It is taken where P' changes
// sign and |P| there is below this share of the cancelling terms; np.roots in the reference keeps
// such a double root as one real rate (review of #468).
const TOUCH = 1e-12;

/** Every rate above -100 % per period at which the NPV is zero, ascending (finance.internal_rates_of_return). */
function internalRates(cashFlows) {
  if (!(cashFlows.some(v => v > 0) && cashFlows.some(v => v < 0))) return [];
  // Zero flows at either end give roots x = 0 or none, which are not rates (np.roots strips them);
  // left in, P underflows to zero far from any root (review of #468).
  let first = 0, last = cashFlows.length - 1;
  while (cashFlows[first] === 0) first++;
  while (cashFlows[last] === 0) last--;
  const flows = cashFlows.slice(first, last + 1);
  const P = x => poly(flows, x);
  const dP = x => dpoly(flows, x);
  // Roots x = 1 / (1 + rate) of P on (0, inf): sign changes on a log grid, refined by bisection.
  const roots = [];
  const lo = Math.log(1e-6), hi = Math.log(1e6);
  let xPrev = Math.exp(lo), fPrev = P(xPrev), dPrev = dP(xPrev);
  for (let i = 1; i <= SCAN_POINTS; i++) {
    const x = Math.exp(lo + (hi - lo) * i / SCAN_POINTS);
    const f = P(x);
    const d = dP(x);
    if (f === 0) roots.push(x);
    else if (fPrev !== 0 && (f < 0) !== (fPrev < 0)) roots.push(bisect(P, xPrev, x));
    else if (d !== 0 && dPrev !== 0 && (d < 0) !== (dPrev < 0)) {
      const xt = bisect(dP, xPrev, x);
      if (Math.abs(P(xt)) <= TOUCH * polyAbs(flows, xt)) roots.push(xt);
    }
    xPrev = x; fPrev = f; dPrev = d;
  }
  const distinct = [];
  for (const root of roots.sort((p, q) => p - q)) {
    const group = distinct[distinct.length - 1];
    if (group && root - group[group.length - 1] <= SAME_ROOT * root) group.push(root);
    else distinct.push([root]);
  }
  return distinct.map(g => 1 / (g.reduce((s, r) => s + r, 0) / g.length) - 1).sort((p, q) => p - q);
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
  flows.reduce((s, v, i) => (cumulative[i] = s + v), 0);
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
  const rates = internalRates(flows);
  const { rate, reason } = selectRate(rates);
  const irrAnnual = rate === null ? null : (monthly ? (1 + rate) ** 12 - 1 : rate);
  const pb = payback(flows, perYear);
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
  description: 'NPV, IRR and payback of equally spaced cash flows; no IRR if none or several. Arithmetic, not investment advice.',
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
        + 'Parity with worldenergydata fdas.core.financial and common.finance: 9 cases. No published worked example is pinned.',
    },
    known_limits: [
      'Flows are equally spaced and end-of-period after the first; mid-period or irregular timing shifts the NPV, upward for flows that arrive earlier.',
      'A monthly rate is the annual rate compounded to the month, (1 + r)^(1/12) - 1; a nominal rate r / 12 is higher and gives a lower NPV for a cost followed by returns.',
      'No IRR is given when the flows have no rate or several; the NPV still holds, and payback ignores the time value of money.',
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
        + 'with the rate, its period and the timing stated. No rate is given when none or several exist.',
      basis: 'NumPy Financial 1.0.0 npv and irr conventions',
      example: 'An invented project costs one thousand now and returns 300, 400, 500 and 200 over the next four years. What are its NPV at '
        + '10 % a year, its rate of return and its payback?',
    },
  },
};
