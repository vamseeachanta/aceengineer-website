'use strict';

// After-tax cash flow, NPV, rate of return and economic life of a field, year by year.
// Port of worldenergydata.economics.field_valuation (tax_deductions, after_tax_cash_flow,
// economic_life, mid_year_npv, internal_rate_of_return), aceengineer-website #819.

const { RefusedInput } = require('./common');
const { validate } = require('../validate');

const MAX_YEARS = 100;
const IRR_HIGH = 5; // internal_rate_of_return(low=0.0, high=5.0)

// Only production_mmbbl sets minItems: compute() refuses any other series whose length differs from it.
const series = (unit, first = false) => ({
  type: 'array', ...(first ? { minItems: 1 } : {}), maxItems: MAX_YEARS, description: `[${unit}]`,
  items: { type: 'number', minimum: 0 }, // compute() refuses non-finite cash amounts or NPV
});

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['production_mmbbl', 'price_usd_per_bbl', 'opex_usd_million', 'capex_usd_million',
    'abandonment_usd_million', 'tax_rate_percent', 'expensed_fraction', 'amortisation_years', 'discount_rate_percent'],
  properties: {
    production_mmbbl: series('MMbbl', true),
    price_usd_per_bbl: series('USD/bbl'),
    opex_usd_million: series('USD million'),
    capex_usd_million: series('USD million'),
    abandonment_usd_million: series('USD million'),
    tax_rate_percent: { type: 'number', minimum: 0, maximum: 100, description: '[%]' },
    expensed_fraction: { type: 'number', minimum: 0, maximum: 1, description: 'of capex [-]' },
    amortisation_years: { type: 'integer', minimum: 1, maximum: MAX_YEARS, description: 'straight-line [yr]' },
    discount_rate_percent: { type: 'number', minimum: 0, maximum: 100, description: 'per year [%]' },
    first_year_offset_years: { type: 'number', minimum: 0, maximum: 100, description: '0 if omitted [yr]' },
  },
};

const SERIES = ['production_mmbbl', 'price_usd_per_bbl', 'opex_usd_million', 'capex_usd_million', 'abandonment_usd_million'];

/**
 * The five validated annual series and tax terms from compute, in the decimal
 * form of each input Number. A cash amount contains at most three factors
 * (production × price × tax, or capex × fraction × tax), a percent conversion
 * and one division by the amortisation period. One common denominator covers
 * all of them, even when a straight-line share is a repeating decimal.
 */
function cashFlows(args) {
  const years = BigInt(args.amortisation_years);
  const inputs = [args.expensed_fraction, args.tax_rate_percent, ...SERIES.flatMap(k => args[k])];
  const parts = inputs.map(value => {
    const [mantissa, exponent] = value.toExponential().split('e');
    const [whole, fraction = ''] = mantissa.split('.');
    return { value, digits: BigInt(whole + fraction), places: fraction.length - Number(exponent) };
  });
  const places = 3 * Math.max(...parts.map(p => p.places)) + 2;
  const one = years * 10n ** BigInt(places);
  const scaled = new Map(parts.map(p => [p.value, p.digits * years * 10n ** BigInt(places - p.places)]));
  const units = value => scaled.get(value);
  const expense = units(args.expensed_fraction);
  const taxRate = units(args.tax_rate_percent) / 100n;
  const capex = args.capex_usd_million.map(units);
  const opex = args.opex_usd_million.map(units);
  const abandonment = args.abandonment_usd_million.map(units);
  const revenue = args.production_mmbbl.map((q, i) => units(q) * units(args.price_usd_per_bbl[i]) / one);

  // Deduct open balances in the last year, as in field_valuation.tax_deductions.
  const deductions = capex.map(c => c * expense / one);
  capex.forEach((c, i) => {
    const share = c * (one - expense) / one / years;
    for (let k = 0; k < args.amortisation_years; k++) deductions[Math.min(i + k, capex.length - 1)] += share;
  });
  const margin = revenue.map((r, i) => r - opex[i] - abandonment[i]);
  const tax = margin.map((m, i) => (m - deductions[i]) * taxRate / one);
  const net = margin.map((m, i) => m - capex[i] - tax[i]);

  // Round only for numeric output and discounting. Keep at least 18 significant
  // digits through division by up to 100 years, even for a single unit.
  const millions = v => Number(`${v * 10n ** 20n / years}e-${places + 20}`);
  return {
    coefficients: net,
    revenue_usd_million: revenue.map(millions),
    tax_deductions_usd_million: deductions.map(millions),
    tax_usd_million: tax.map(millions),
    net_cash_flow_usd_million: net.map(millions),
    total_tax_usd_million: millions(tax.reduce((a, b) => a + b)),
    total_net_cash_flow_usd_million: millions(net.reduce((a, b) => a + b)),
    economic_life_years: revenue.findLastIndex((r, i) => r > opex[i]) + 1,
  };
}

/**
 * field_valuation.payback_years on the exact net flows: the first year k whose end
 * cumulative is not negative after a negative one gives k + (-C[k-1]) / net[k].
 * 0 when the cumulative is never negative; null for an all-zero stream or no recovery.
 * Also returns the first later year whose cumulative is negative again (not in the engine).
 */
function payback(flows) {
  if (!flows.some(v => v !== 0n)) return { years: null, negativeAgain: null };
  let sum = 0n;
  const cumulative = flows.map(v => (sum += v));
  const first = cumulative.findIndex(v => v < 0n);
  if (first < 0) return { years: 0, negativeAgain: null };
  const k = cumulative.findIndex((v, i) => i > first && v >= 0n);
  if (k < 0) return { years: null, negativeAgain: null };
  const again = cumulative.findIndex((v, i) => i > k && v < 0n);
  return { years: k + Number(-cumulative[k - 1]) / Number(flows[k]), negativeAgain: again < 0 ? null : again };
}

/** field_valuation.mid_year_npv: flow i at first_year_offset + i + 0.5 years. */
function midYearNpv(flows, rate, offset) {
  return flows.reduce((s, c, i) => s + c / (1 + rate) ** (offset + i + 0.5), 0);
}

// Descending integer coefficients of P(x + a), by repeated synthetic division.
function shiftPolynomial(coefficients, a) {
  const q = [...coefficients];
  for (let end = q.length; end > 1; end--) {
    for (let i = 1; i < end; i++) q[i] += a * q[i - 1];
  }
  return q;
}

/**
 * One to MAX_YEARS integer net flows in common units from cashFlows. For y = 1 + r,
 * multiplying NPV by a positive power of y gives P(y) with the flows as
 * descending coefficients. Zero years at either end do not affect its positive roots.
 * Unlike the engine's single bracket, count distinct roots before selecting an IRR.
 */
function internalRates(flows) {
  const first = flows.findIndex(v => v !== 0n);
  if (first < 0) return [];
  // Cancel the common factor so the choice of cash units cannot affect
  // whether a rational stationary root can land exactly on a split.
  const terms = flows.slice(first, flows.findLastIndex(v => v !== 0n) + 1);
  const divisor = terms.reduce((a, b) => {
    while (b !== 0n) [a, b] = [b, a % b];
    return a;
  });
  const p = terms.map(v => v / divisor);

  // Work in integer units of y. A rational root's denominator divides the
  // leading coefficient. Include that factor when it fits in 64 bits, so
  // a repeated rational root can land exactly on a split. The 56 fractional
  // bits give a step no greater than 2^-56 and bound the subdivision depth.
  const lead = p[0] < 0n ? -p[0] : p[0];
  const scale = (lead < 2n ** 64n ? lead : 1n) << 56n;
  const coeff = p.map((v, i) => v * scale ** BigInt(i));
  const value = x => coeff.reduce((sum, v) => sum * x + v);
  const rates = [];

  // Descartes' rule on the open interval (lo, hi) in scaled integer units.
  // Substitute x = lo + (hi - lo)/(1 + t) and multiply by (1 + t)^degree.
  // Positive t covers exactly this interval. Zero or one sign change gives
  // an exact count. Subdivide otherwise, even if the endpoint signs agree.
  function isolate(lo, hi) {
    const translated = shiftPolynomial(coeff, lo).reverse().map((v, i) => v * (hi - lo) ** BigInt(i));
    const signs = shiftPolynomial(translated, 1n).filter(v => v !== 0n);
    let changes = 0;
    for (let i = 1; i < signs.length; i++) {
      if ((signs[i] < 0n) !== (signs[i - 1] < 0n)) changes++;
    }
    if (changes === 0) return true;
    if (changes > 1) {
      if (hi - lo === 1n) return false; // unresolved cluster or stationary zero
      const mid = (lo + hi) / 2n;
      if (!isolate(lo, mid)) return false;
      if (value(mid) === 0n) rates.push(Number(mid - scale) / Number(scale));
      return isolate(mid, hi);
    }
    // Exactly one simple root. signs[0] gives the sign just inside lo
    // even when lo itself is another root.
    while (hi - lo > 1n) {
      const mid = (lo + hi) / 2n;
      const v = value(mid);
      if (v === 0n) { lo = mid; hi = mid; break; }
      if ((v < 0n) === (signs[0] < 0n)) lo = mid;
      else hi = mid;
    }
    rates.push(Number(lo + hi - 2n * scale) / Number(2n * scale));
    return true;
  }

  const upper = BigInt(1 + IRR_HIGH) * scale;
  if (value(scale) === 0n) rates.push(0);
  if (!isolate(scale, upper)) return null;
  if (value(upper) === 0n) rates.push(IRR_HIGH);
  return rates;
}

// Direct calls take the finite numbers in inputSchema after any server text
// conversion. All five nonnegative annual series cover the same 1 to 100 years.
// Rates are percentages in [0, 100], expensed fraction in [0, 1], amortisation
// in whole years [1, 100] and optional first-year offset in [0, 100].
function compute(args) {
  const invalid = validate(inputSchema, args);
  if (invalid) throw new RefusedInput(invalid);
  const n = args.production_mmbbl.length;
  // The schema walks arrays with forEach, which skips holes in direct JS calls.
  const wrong = SERIES.filter(k => args[k].length !== n || args[k].includes(undefined));
  if (wrong.length) {
    throw new RefusedInput(`${wrong.join(', ')}: give one value per year, ${n} as in production_mmbbl`);
  }
  const offset = args.first_year_offset_years ?? 0;
  const rate = args.discount_rate_percent / 100;
  const { coefficients, ...cash } = cashFlows(args);
  const npv = midYearNpv(cash.net_cash_flow_usd_million, rate, offset);
  if (!Number.isFinite(npv) || !Object.values(cash).flat().every(Number.isFinite)) {
    throw new RefusedInput('the cash flow or net present value falls outside the numeric range of this screen');
  }
  const rates = internalRates(coefficients);
  const irr = rates?.length === 1 ? rates[0] : null;
  const life = cash.economic_life_years;
  const pay = payback(coefficients);
  const warnings = [
    'Losses lower tax in the year they arise (negative tax): this assumes other taxable income in the same country. '
      + 'Loss carry-forward is not offered, because the engine has none.',
    'Break-even price is not given: the engine has none.',
  ];
  if (pay.years === null && coefficients.some(c => c !== 0n)) {
    warnings.push('Payback is not given: the undiscounted net cash flow does not recover the spend by the last year.');
  }
  if (pay.negativeAgain !== null) {
    warnings.push(`Payback is the first recovery only: the cumulative net cash flow falls below zero again in year ${pay.negativeAgain} `
      + '(years counted from 0).');
  }
  if (rates === null) {
    warnings.push('No rate of return is given. The calculation cannot establish a unique rate between 0 % and 500 % '
      + 'because closely spaced rates or a stationary zero may lie in an unresolved interval.');
  } else if (rates.length > 1) {
    warnings.push(`No rate of return is given: the NPV is zero at ${rates.length} rates between 0 % and 500 % a year `
      + `(${rates.map(v => Number((v * 100).toPrecision(6))).join(', ')} %), so no single rate is the field's.`);
  } else if (!coefficients.some(c => c !== 0n)) {
    warnings.push('No rate of return is given: the net cash flow is zero in every year, so the NPV is zero at every rate.');
  } else if (irr === null) {
    warnings.push('No rate of return is given. The NPV has no zero between 0 % and 500 % a year, including both endpoints.');
  }
  if (life < n) warnings.push(`Revenue is at or below opex after year ${life}; the flows of the later years are still counted.`);
  return {
    result: {
      ...cash,
      npv_usd_million: npv,
      irr_percent: irr === null ? null : irr * 100,
      payback_years: pay.years,
    },
    method: 'Revenue = production x price. Taxable = revenue - opex - abandonment - deductions, where the deductions take '
      + 'the expensed share of each year\'s capex at once and the rest straight-line over the amortisation years from that '
      + 'year (balances still open in the last year are deducted there). Tax = rate x taxable. Net = revenue - opex - capex '
      + '- abandonment - tax. NPV discounts flow i from mid-year, at offset + i + 0.5 years. IRR: the single rate on 0 % to 500 % '
      + 'with NPV = 0. Descartes’ rule of signs and bisection isolate distinct roots using exact cash flows from the decimal inputs. '
      + 'The engine can select one of several rates. This tool withholds the IRR unless it can establish uniqueness. '
      + 'Economic life ends at the last year with revenue above opex. Payback: undiscounted years from the start of year 0 '
      + 'to the first recovery of the cumulative net cash flow, each year\'s flow spread evenly over that year.',
    references: ['worldenergydata.economics.field_valuation (after_tax_cash_flow, mid_year_npv, internal_rate_of_return, economic_life, payback_years)'],
    assumptions: [
      'All money in USD million of the owner\'s net share, as entered; no royalty, inflation or financing is added.',
      `Flows are annual and taken at mid-year; the first year starts ${offset} years after the valuation date.`,
      `Tax ${args.tax_rate_percent} % on one income tax; ${args.expensed_fraction * 100} % of capex deducted at once, `
        + `the rest over ${args.amortisation_years} years.`,
    ],
    validity_range: [
      'A screening estimate on the user\'s own numbers (class 5 to 4); it is not investment advice and approves no investment.',
      `At most ${MAX_YEARS} years.`,
    ],
    warnings,
  };
}

const EXAMPLE = {
  production_mmbbl: [0, 2, 1.5, 1, 0.5],
  price_usd_per_bbl: [70, 70, 70, 70, 70],
  opex_usd_million: [0, 20, 18, 16, 14],
  capex_usd_million: [150, 0, 0, 0, 0],
  abandonment_usd_million: [0, 0, 0, 0, 10],
  tax_rate_percent: 21,
  expensed_fraction: 0.85,
  amortisation_years: 5,
  discount_rate_percent: 10,
};

module.exports = {
  name: 'after_tax_field_value',
  title: 'After-tax field value',
  description: 'After-tax cash flow by year, NPV, IRR, payback, economic life. Not investment advice.',
  listDescription: 'After-tax cash flow by year, NPV, IRR, life. Not investment advice.',
  inputSchema,
  crossCheck: () => null,
  compute,
  unitChecks: [],
  portedFrom: [
    'worldenergydata.economics.field_valuation.tax_deductions',
    'worldenergydata.economics.field_valuation.after_tax_cash_flow',
    'worldenergydata.economics.field_valuation.economic_life',
    'worldenergydata.economics.field_valuation.mid_year_npv',
    'worldenergydata.economics.field_valuation.internal_rate_of_return',
    'worldenergydata.economics.field_valuation.payback_years',
  ],
  portedPackage: 'worldenergydata',
  source: 'mcp-server/tools/after-tax-field-value.js',
  links: {},
  evidence: {
    checked_against: {
      check_kind: 'hand calculation only',
      comparator: 'Hand check of the tool example: deductions 132, 4.5, 4.5, 4.5, 4.5; tax -27.72, 24.255, 17.325, 10.395, '
        + '1.365; net -122.28, 95.745, 69.675, 43.605, 9.635; NPV at 10 % from mid-year 58.815, IRR 40.04 % by bisection; '
        + 'payback 2 + 26.535 / 69.675 = 2.381 years. '
        + 'At zero tax, divide annual cash_flow_value NPV by (1 + r)^(first_year_offset_years + 0.5). '
        + 'For IRR agreement, cash_flow_value must find only one nonnegative rate across its full search range '
        + 'and that rate must be the unique rate here (0 % to 500 %). If it finds another rate above 500 %, cash_flow_value '
        + 'withholds the IRR while this tool ignores that rate. No published worked example is pinned.',
    },
    known_limits: [
      'Losses lower tax in the year they arise; there is no loss carry-forward, ring fence, royalty or production sharing.',
      'Break-even price is not given. Payback is undiscounted and is the first recovery only.',
      'Annual flows at mid-year. Only distinct rates from 0 % to 500 % a year count, including both endpoints.',
      'The engine can select one of several rates. This tool withholds the IRR for multiple rates or if it cannot '
        + 'resolve a stationary zero or separate close roots of the cash flows before rounding for display.',
    ],
  },
  example: EXAMPLE,
  catalog: {
    label: { text: 'after-tax field value', intro: 'value a field after tax' },
    page: {
      summary: 'After-tax cash flow by year, net present value, rate of return and economic life of a field, '
        + 'from production, price, costs and tax terms the user enters.',
      basis: 'worldenergydata field valuation: one income tax, capex expensed in part and amortised straight-line, mid-year discounting',
      example: 'An invented field costs 150 million dollars, then produces 2, 1.5, 1 and 0.5 million barrels at 70 dollars. '
        + 'With 21 % tax, 85 % expensed and 5-year amortisation, what is its after-tax NPV at 10 % and its rate of return?',
    },
  },
};
