'use strict';

// After-tax cash flow, NPV, rate of return and economic life of a field, year by year.
// Port of worldenergydata.economics.field_valuation (tax_deductions, after_tax_cash_flow,
// economic_life, mid_year_npv, internal_rate_of_return), aceengineer-website #819.

const { RefusedInput } = require('./common');

const MAX_YEARS = 100;
const IRR_LOW = 0; // internal_rate_of_return(low=0.0, high=5.0)
const IRR_HIGH = 5;

// Only production_mmbbl sets minItems: compute() refuses any other series whose length differs from it.
const series = (unit, first = false) => ({
  type: 'array', ...(first ? { minItems: 1 } : {}), maxItems: MAX_YEARS, description: `[${unit}]`,
  items: { type: 'number', minimum: 0 }, // no upper bound: an overflow ends in a non-finite NPV, which compute() refuses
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
    expensed_fraction: { type: 'number', minimum: 0, maximum: 1, description: 'of capex, at once [-]' },
    amortisation_years: { type: 'integer', minimum: 1, maximum: MAX_YEARS, description: 'straight-line [yr]' },
    discount_rate_percent: { type: 'number', minimum: 0, maximum: 100, description: 'per year [%]' },
    first_year_offset_years: { type: 'number', minimum: 0, maximum: 100, description: 'to year 0, 0 if omitted [yr]' },
  },
};

const SERIES = ['production_mmbbl', 'price_usd_per_bbl', 'opex_usd_million', 'capex_usd_million', 'abandonment_usd_million'];

/** field_valuation.tax_deductions: part of capex at once, the rest straight-line from that year; open balances in the last year. */
function taxDeductions(capex, expensedFraction, years) {
  const out = capex.map(c => c * expensedFraction);
  capex.forEach((c, i) => {
    const value = c * (1 - expensedFraction);
    for (let k = 0; k < years; k += 1) out[Math.min(i + k, capex.length - 1)] += value / years;
  });
  return out;
}

/** field_valuation.mid_year_npv: flow i at first_year_offset + i + 0.5 years. */
function midYearNpv(flows, rate, offset) {
  return flows.reduce((s, c, i) => s + c / (1 + rate) ** (offset + i + 0.5), 0);
}

// Rates scanned for sign changes of the NPV on [IRR_LOW, IRR_HIGH]: steps of 0.025 % a year.
const IRR_SCAN_STEPS = 20000;

/** A root of f on [lo, hi], where f(lo) = flo and f(hi) has the other sign. Signs are compared, never multiplied. */
function bisect(f, lo, hi, flo) {
  for (let k = 0; k < 200; k += 1) {
    const mid = lo + (hi - lo) / 2;
    if (mid <= lo || mid >= hi) break;
    const fm = f(mid);
    if (fm === 0) return mid;
    if ((fm < 0) === (flo < 0)) { lo = mid; flo = fm; } else hi = mid;
  }
  return lo + (hi - lo) / 2;
}

/** Every rate on [0, 5] where the mid-year NPV changes sign or is exactly zero, ascending; [] for an all-zero stream. */
function internalRates(flows) {
  if (!flows.some(c => c !== 0)) return [];
  const f = r => midYearNpv(flows, r, 0);
  const rates = [];
  let rPrev = IRR_LOW;
  let fPrev = f(rPrev);
  if (fPrev === 0) rates.push(rPrev);
  for (let k = 1; k <= IRR_SCAN_STEPS; k += 1) {
    const r = IRR_LOW + (IRR_HIGH - IRR_LOW) * k / IRR_SCAN_STEPS;
    const fr = f(r);
    if (fr === 0) rates.push(r);
    else if (fPrev !== 0 && (fr < 0) !== (fPrev < 0)) rates.push(bisect(f, rPrev, r, fPrev));
    rPrev = r;
    fPrev = fr;
  }
  return rates;
}

/**
 * field_valuation.internal_rate_of_return, with one stated departure: the engine returns the root brentq
 * finds whenever the NPV signs at 0 % and 500 % differ, even when there are three or more; this port gives
 * a rate only when it is the single one on 0 % to 500 %, as cash_flow_value does (review of #872).
 */
function internalRate(flows) {
  const rates = internalRates(flows);
  return { rate: rates.length === 1 ? rates[0] : null, rates };
}

/** field_valuation.economic_life: leading years up to the last year with revenue above opex. */
function economicLife(revenue, opex) {
  let life = 0;
  revenue.forEach((r, i) => { if (r - opex[i] > 0) life = i + 1; });
  return life;
}

function compute(args) {
  const n = args.production_mmbbl.length;
  const wrong = SERIES.filter(k => args[k].length !== n);
  if (wrong.length) {
    throw new RefusedInput(`${wrong.join(', ')}: give one value per year, ${n} as in production_mmbbl`);
  }
  const offset = args.first_year_offset_years ?? 0;
  const rate = args.discount_rate_percent / 100;
  const taxRate = args.tax_rate_percent / 100;
  const opex = args.opex_usd_million;
  const capex = args.capex_usd_million;
  const abandonment = args.abandonment_usd_million;
  // USD/bbl x MMbbl = USD million.
  const revenue = args.production_mmbbl.map((q, i) => q * args.price_usd_per_bbl[i]);
  const deductions = taxDeductions(capex, args.expensed_fraction, args.amortisation_years);
  const tax = revenue.map((r, i) => taxRate * (r - opex[i] - abandonment[i] - deductions[i]));
  const net = revenue.map((r, i) => r - opex[i] - capex[i] - abandonment[i] - tax[i]);
  const npv = midYearNpv(net, rate, offset);
  if (!Number.isFinite(npv)) throw new RefusedInput('the net present value falls outside the numeric range of this screen');
  const { rate: irr, rates } = internalRate(net);
  const life = economicLife(revenue, opex);
  const warnings = [
    'Losses lower tax in the year they arise (negative tax): this assumes other taxable income in the same country. '
      + 'Loss carry-forward is not offered, because the engine has none.',
    'Payback and break-even price are not given: the engine has neither.',
  ];
  if (rates.length > 1) {
    warnings.push(`No rate of return is given: the NPV is zero at ${rates.length} rates between 0 % and 500 % a year `
      + `(${rates.map(v => Number((v * 100).toPrecision(6))).join(', ')} %), so no single rate is the field's.`);
  } else if (!net.some(c => c !== 0)) {
    warnings.push('No rate of return is given: the net cash flow is zero in every year, so the NPV is zero at every rate.');
  } else if (irr === null) {
    warnings.push('No rate of return is given: a scan of 0 % to 500 % a year in steps of 0.025 % finds no rate where the NPV '
      + 'changes sign. Equal NPV signs at the two ends prove nothing: two rates closer together than 0.025 %, or where the NPV '
      + 'only touches zero, are not found.');
  }
  if (life < n) warnings.push(`Revenue is at or below opex after year ${life}; the flows of the later years are still counted.`);
  return {
    result: {
      revenue_usd_million: revenue,
      tax_deductions_usd_million: deductions,
      tax_usd_million: tax,
      net_cash_flow_usd_million: net,
      total_tax_usd_million: tax.reduce((s, v) => s + v, 0),
      total_net_cash_flow_usd_million: net.reduce((s, v) => s + v, 0),
      npv_usd_million: npv,
      irr_percent: irr === null ? null : irr * 100,
      economic_life_years: life,
    },
    method: 'Revenue = production x price. Taxable = revenue - opex - abandonment - deductions, where the deductions take '
      + 'the expensed share of each year\'s capex at once and the rest straight-line over the amortisation years from that '
      + 'year (balances still open in the last year are deducted there). Tax = rate x taxable. Net = revenue - opex - capex '
      + '- abandonment - tax. NPV discounts flow i from mid-year, at offset + i + 0.5 years. IRR: the single rate on 0 % to 500 % '
      + 'with NPV = 0, found by a scan in steps of 0.025 % and bisection; none when there are several. Economic life: years up to the last one with revenue above opex.',
    references: ['worldenergydata.economics.field_valuation (after_tax_cash_flow, mid_year_npv, internal_rate_of_return, economic_life)'],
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
  description: 'After-tax cash flow by year, NPV, IRR, economic life. Not investment advice.',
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
  ],
  portedPackage: 'worldenergydata',
  source: 'mcp-server/tools/after-tax-field-value.js',
  links: {},
  evidence: {
    checked_against: {
      check_kind: 'hand calculation only',
      comparator: 'Hand check of the tool example: deductions 132, 4.5, 4.5, 4.5, 4.5; tax -27.72, 24.255, 17.325, 10.395, '
        + '1.365; net -122.28, 95.745, 69.675, 43.605, 9.635; NPV at 10 % from mid-year 58.815, IRR 40.04 % by bisection. '
        + 'At a zero tax rate the NPV equals cash_flow_value divided by 1.1^0.5 (offset 0), and the IRR is the same, '
        + 'as it is whenever there is a single rate between 0 % and 500 %. No published worked example is pinned.',
    },
    known_limits: [
      'Losses lower tax in the year they arise; there is no loss carry-forward, ring fence, royalty or production sharing.',
      'Payback and break-even price are not given.',
      'Annual flows at mid-year; the IRR is searched on 0 % to 500 % a year only, and given only when it is the single rate there.',
      'Where the engine returns one of three or more rates, this tool gives none: a stated departure from internal_rate_of_return.',
      'A rate where the NPV only touches zero without changing sign, or two rates closer together than the 0.025 % scan step, are not found.',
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
