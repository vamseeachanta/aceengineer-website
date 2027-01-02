'use strict';

// Net present value of a field against the carbon price, and the carbon price at which it is zero.
// Port of worldenergydata.economics.carbon (carbon_npv_curve, breakeven_carbon_price) on the schedule of
// worldenergydata.economics.dcf (calculate_npv: CF[t] / (1 + r)^t, the first flow at t = 0).

const { RefusedInput } = require('./common');

const MAX_YEARS = 100;
const MAX_PRICES = 50;
const ENGINE_SEARCH_UPPER = 2000; // breakeven_carbon_price(search_upper=2000.0)

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['net_cash_flows', 'emissions_tco2', 'discount_rate_percent', 'carbon_prices'],
  properties: {
    net_cash_flows: { type: 'array', minItems: 2, maxItems: MAX_YEARS, description: 'yearly before carbon cost; first at t = 0 [currency]', items: { type: 'number', minimum: -1e13, maximum: 1e13 } },
    emissions_tco2: { type: 'array', minItems: 2, maxItems: MAX_YEARS, description: 'yearly, one per cash flow [t CO2]', items: { type: 'number', minimum: 0, maximum: 1e10 } },
    discount_rate_percent: { type: 'number', minimum: -99, maximum: 1000, description: 'per year [%]' },
    carbon_prices: { type: 'array', minItems: 1, maxItems: MAX_PRICES, description: 'NPV given at each [currency/t CO2]', items: { type: 'number', minimum: 0, maximum: 1e6 } },
    search_upper_carbon_price: { type: 'number', exclusiveMinimum: 0, maximum: 1e6, default: ENGINE_SEARCH_UPPER, description: 'break-even search limit, 2000 if omitted [currency/t CO2]' },
  },
};

// An NPV whose size is within this fraction of the summed discounted flow sizes is rounding, and is taken as zero.
// Floating-point addition of n terms errs by at most about n x 2.2e-16 of the summed sizes, 2.2e-14 at 100 years.
// The sizes are |CF[t]| + E[t] p, not |CF[t] - E[t] p|: the subtraction within a year errs by a fraction of
// |CF[t]| + E[t] p, and when every year cancels |CF[t] - E[t] p| is that rounding error itself.
const ZERO_FRACTION = 1e-12;

/**
 * dcf.calculate_npv on the schedule that carbon._schedule_at_price builds at one carbon price. Returns 0 when the
 * sum is within rounding of zero (|NPV| <= 1e-12 x sum (|CF[t]| + E[t] p) / (1 + r)^t); the engine compares the raw sum.
 */
function npvAt(flows, emissions, rate, price) {
  let npv = 0;
  let size = 0;
  flows.forEach((cf, t) => {
    const discount = (1 + rate) ** t;
    npv += (cf - emissions[t] * price) / discount;
    size += (Math.abs(cf) + emissions[t] * price) / discount;
  });
  return Math.abs(npv) <= ZERO_FRACTION * size ? 0 : npv;
}

function compute(args) {
  const flows = args.net_cash_flows;
  const emissions = args.emissions_tco2;
  if (emissions.length !== flows.length) {
    throw new RefusedInput(`emissions_tco2: give one value per year, ${flows.length} as in net_cash_flows`);
  }
  const rate = args.discount_rate_percent / 100;
  const upper = args.search_upper_carbon_price ?? ENGINE_SEARCH_UPPER;
  const npv0 = npvAt(flows, emissions, rate, 0);
  const npvUpper = npvAt(flows, emissions, rate, upper);
  const npv_by_carbon_price = args.carbon_prices.map(p => ({ carbon_price: p, npv: npvAt(flows, emissions, rate, p) }));
  if (![npv0, npvUpper, ...npv_by_carbon_price.map(c => c.npv)].every(Number.isFinite)) {
    throw new RefusedInput('the net present value falls outside the numeric range of this screen');
  }
  // breakeven_carbon_price: none when NPV(0) and NPV(upper) have the same sign, else the root on [0, upper].
  // The NPV is linear in the price, so the root is NPV(0) / PV(emissions); the engine finds it by Brent's method.
  let breakeven = null;
  let note;
  const pvEmissions = emissions.reduce((s, e, t) => s + e / (1 + rate) ** t, 0);
  // With no (discounted) emissions the carbon cost is zero at every price, so the NPV does not depend on it.
  const flat = 'with no emissions the NPV does not depend on the carbon price';
  // Compare signs, not the product, which underflows to 0 for very small flows.
  if (Math.sign(npv0) * Math.sign(npvUpper) > 0) {
    if (pvEmissions === 0) note = `none: ${flat}, and it is ${npv0 < 0 ? 'below' : 'above'} zero at every price`;
    else if (npv0 < 0) note = 'none: the NPV is below zero with no carbon price, and a carbon price only lowers it';
    else note = `none: the break-even lies above ${upper} per t CO2, the upper limit of the search`;
  } else if (pvEmissions === 0) {
    // NPV(0) = 0: the engine's Brent search returns its lower bound, 0.
    breakeven = 0;
    note = `${flat} and it is zero, so every carbon price breaks even; 0 is given`;
  } else if (npv0 === 0) {
    breakeven = 0;
    note = 'the NPV is zero with no carbon price';
  } else {
    breakeven = npv0 / pvEmissions;
    note = `the NPV is zero at a carbon price of ${Number(breakeven.toPrecision(6))} per t CO2`;
  }
  const warnings = [];
  if (breakeven === null) warnings.push(`No carbon price between 0 and ${upper} per t CO2 makes the NPV zero: ${note.slice(6)}.`);
  else if (pvEmissions === 0) warnings.push('With no emissions the NPV is zero at every carbon price; 0 is given as the break-even.');
  return {
    result: {
      npv_at_zero_carbon_price: npv0,
      npv_by_carbon_price,
      breakeven_carbon_price: breakeven,
      breakeven_note: note,
      search_upper_carbon_price: upper,
    },
    method: 'NPV(p) = sum (CF[t] - E[t] p) / (1 + r)^t, t = 0 for the first year: the carbon cost of each year is its '
      + 'emissions times the carbon price p, taken from the cash flow before carbon. The break-even price is the p in '
      + '[0, upper] with NPV(p) = 0, given only when NPV(0) and NPV(upper) differ in sign or one of them is zero; NPV is '
      + 'linear in p, so it is NPV(0) / sum E[t] / (1 + r)^t. An NPV within 1e-12 of sum (|CF[t]| + E[t] p) / (1 + r)^t '
      + 'is rounding and is given as 0, so a field whose return equals the discount rate breaks even at 0, and one whose '
      + 'flows cancel in every year at the search limit breaks even there; the engine '
      + 'compares the raw floating-point sum and can give none there. With no emissions the NPV does not depend on p: '
      + 'no break-even is given unless the NPV is zero, when every p breaks even and 0 is given.',
    references: ['worldenergydata.economics.carbon: carbon_npv_curve and breakeven_carbon_price (NPV discounted from t = 0)'],
    assumptions: [
      'Annual flows, the first at time 0 (undiscounted) and each later one at the end of its year.',
      'One carbon price for every year, applied to every tonne entered; no free allowance, escalation or tax relief on the carbon cost.',
      'The cash flows already hold every other cost and tax; the carbon cost is subtracted from them as given.',
    ],
    validity_range: [
      'This is arithmetic on the user\'s numbers, not investment advice; it approves no investment or design.',
      `The break-even is searched between 0 and ${upper} per t CO2; at most ${MAX_YEARS} years and ${MAX_PRICES} prices.`,
    ],
    warnings,
  };
}

const EXAMPLE = {
  net_cash_flows: [-1000000, 400000, 400000, 400000, 400000],
  emissions_tco2: [0, 2000, 2000, 2000, 2000],
  discount_rate_percent: 10,
  carbon_prices: [0, 25, 50, 100],
};

module.exports = {
  name: 'carbon_breakeven_price',
  title: 'Carbon break-even price of a field',
  description: 'NPV of yearly cash flows over a range of carbon prices, and the carbon price where the NPV is zero. Arithmetic, not investment advice.',
  inputSchema,
  crossCheck: () => null,
  compute,
  unitChecks: [],
  portedFrom: [
    'worldenergydata.economics.carbon.carbon_npv_curve',
    'worldenergydata.economics.carbon.breakeven_carbon_price',
  ],
  portedPackage: 'worldenergydata',
  source: 'mcp-server/tools/carbon-breakeven-price.js',
  links: {},
  evidence: {
    checked_against: {
      check_kind: 'hand calculation only',
      comparator: 'Closed form of the tool example: with a4 = sum 1/1.1^t for t = 1 to 4 = 3.169865, NPV(p) = -1 000 000 '
        + '+ (400 000 - 2000 p) a4, so NPV(0) = 267 946.18 and the break-even price is 200 - 500 / a4 = 42.2646 per t CO2. '
        + 'Parity with worldenergydata.economics.carbon. No published worked example is pinned.',
    },
    known_limits: [
      'One flat carbon price for all years; a price path, free allowances or tax relief on the carbon cost are not modelled.',
      'Annual flows, the first at time 0 and the rest at year end; a mid-year convention gives a different NPV.',
      'The break-even is searched between 0 and the upper limit only; none is given when the NPV is below zero with no carbon price.',
    ],
  },
  example: EXAMPLE,
  catalog: {
    label: { text: 'carbon break-even price', intro: 'value a field against the carbon price' },
    page: {
      summary: 'Net present value of a field\'s yearly cash flows over a range of carbon prices, and the carbon price '
        + 'at which the NPV is zero, from the user\'s own cash flows and emissions.',
      basis: 'worldenergydata carbon sensitivity: carbon cost = emissions x price, NPV from t = 0',
      example: 'An invented field costs one million now, then earns 400 000 a year for four years and emits 2000 t CO2 a year. '
        + 'At 10 %, what is its NPV at carbon prices of 0, 25, 50 and 100 a tonne, and at what price is the NPV zero?',
    },
  },
};
