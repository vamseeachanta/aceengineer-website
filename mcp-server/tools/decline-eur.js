'use strict';

// Arps decline fit, forecast to an economic limit and EUR.
// Port of digitalmodel.marine_ops.reservoir.modeling.ProductionForecast.arps_decline_analysis
// (exponential and harmonic fits) and
// digitalmodel.production_engineering.marginal_well_economics.monthly_rate.

const { linearFit, ulp } = require('../numeric');
const { validate } = require('../validate');
const { SITE, RefusedInput, websiteExample } = require('./common');

const DAYS_PER_YEAR = 365.25;
const DAYS_PER_MONTH = DAYS_PER_YEAR / 12.0;
const MS_PER_DAY = 86400000;

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['first_month', 'monthly_oil_rate_bopd', 'model', 'economic_limit_bopd', 'max_forecast_months'],
  properties: {
    first_month: {
      type: 'string',
      maxLength: 7,
      pattern: '^(19[5-9]\\d|20\\d\\d)-(0[1-9]|1[0-2])$',
      description: 'YYYY-MM',
    },
    monthly_oil_rate_bopd: {
      type: 'array',
      minItems: 6,
      maxItems: 480,
      items: { type: 'number', minimum: 0, maximum: 1e6 },
      description: 'Consecutive averages, 0 if shut in [bbl/day]',
    },
    model: { enum: ['exponential', 'harmonic'] },
    economic_limit_bopd: { type: 'number', exclusiveMinimum: 0, maximum: 1e5, description: '[bbl/day]' },
    max_forecast_months: { type: 'integer', minimum: 1, maximum: 600, description: '[months]' },
  },
};

function crossCheck(args) {
  const positive = args.monthly_oil_rate_bopd.filter(rate => rate > 0);
  if (positive.length < 6) return 'at least 6 months must have a rate above zero';
  if (Math.min(...positive) === Math.max(...positive)) {
    return 'the rates are constant, so there is no decline to fit';
  }
  return null;
}

function monthsFrom(firstMonth, count) {
  const [year, month] = firstMonth.split('-').map(Number);
  const start = year * 12 + month - 1;
  return Array.from({ length: count }, (_, i) => [Math.floor((start + i) / 12), ((start + i) % 12) + 1]);
}

function daysInMonth(year, month) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** Arps rate `month` months after qi; Di per year (monthly_rate). */
function monthlyRate(qi, diPerYear, b, month) {
  if (qi <= 0) return 0.0;
  if (diPerYear <= 0) return qi;
  const t = month / 12.0;
  // Combine the terms before exponentiation. The decay factor alone can
  // round to zero even when the forecast rate still exceeds the limit.
  if (b === 0) return Math.exp(Math.log(qi) - diPerYear * t);
  return qi / (1.0 + b * diPerYear * t) ** (1.0 / b);
}

// compute supplies the validated model, consecutive calendar months and matching
// finite nonnegative rates, including at least six positive, nonconstant observations.
function fit(model, months, rates) {
  const origin = Date.UTC(months[0][0], months[0][1] - 1, 1);
  const times = [];
  const values = [];
  months.forEach(([y, m], i) => {
    if (rates[i] > 0) {
      times.push((Date.UTC(y, m - 1, 1) - origin) / MS_PER_DAY);
      values.push(rates[i]);
    }
  });
  if (model === 'exponential') {
    // Fit ln(q / reference). Close rates can have identical rounded ln(q)
    // even when their relative difference is representable.
    const reference = values[0];
    const logReference = Math.log(reference);
    const near = values.map(rate => Math.abs(rate - reference) <= reference / 2);
    const logs = values.map((rate, i) => near[i]
      ? Math.log1p((rate - reference) / reference)
      : Math.log(rate) - logReference);
    // Error bounds on each transformed value, in units of EPSILON. Near the reference
    // rate - reference is exact; the division and log1p each add at most one rounding,
    // amplified at most 1/(1 + u) <= 2 for u >= -1/2, so 3|y| covers it. Otherwise
    // Math.log(rate), logReference and their difference each round once.
    const logErrors = values.map((rate, i) => Number.EPSILON * (near[i]
      ? 3 * Math.abs(logs[i])
      : Math.abs(Math.log(rate)) + Math.abs(logReference) + Math.abs(logs[i])));
    const { slope, intercept } = linearFit(times, logs, logErrors);
    const qi = Math.exp(logReference + intercept);
    return { qi, d: -slope, b: 0, rSquared: rateRSquared(times, values, qi, -slope, 0) };
  }
  // A common scale keeps reciprocal rates finite even for very small q.
  const reference = Math.min(...values);
  // Within a factor of two, reference - rate is exact. Fit reference/q - 1
  // by subtracting before division so rounding near 1 cannot swamp the trend.
  // For wider ranges keep the original scale to preserve small intercepts.
  const closeRates = Math.max(...values) <= 2 * reference;
  const reciprocals = values.map(rate => closeRates ? (reference - rate) / rate : reference / rate);
  // Each reciprocal comes from one rounded division (the subtraction is exact),
  // so its error is at most half an ulp; EPSILON * |y| bounds it.
  const reciprocalErrors = reciprocals.map(y => Number.EPSILON * Math.abs(y));
  const { slope, intercept: fittedIntercept, extrapolationError } = linearFit(times, reciprocals, reciprocalErrors);
  const intercept = closeRates ? fittedIntercept + 1 : fittedIntercept;
  // Scaled reciprocals are at most 1. Include both their rounding and the
  // slope error carried back to first_month across any leading shut-ins.
  if (intercept <= values.length * Number.EPSILON + extrapolationError) {
    throw new RefusedInput('the harmonic model does not fit monthly_oil_rate_bopd with a finite positive initial rate. Check the rates or try another model');
  }
  const qi = reference / intercept;
  const d = slope / intercept;
  return { qi, d, b: 1, rSquared: rateRSquared(times, values, qi, d, 1) };
}

/** Arps rate t days from the fit origin, D per day (digitalmodel.marine_ops.arps.arps_rate). */
function arpsRate(qi, d, b, days) {
  if (d === 0) return qi;
  const dt = d * days;
  const x = b === 0 || b * dt === 0 ? dt : Math.log1p(b * dt) / b;
  return qi * Math.exp(-x);
}

/**
 * Coefficient of determination on the original rate scale:
 * R² = 1 - sum((q - q_fit)²) / sum((q - mean q)²), over the months used in the fit.
 * Same definition as ProductionForecast.arps_decline_analysis, so the value
 * is comparable between the exponential and harmonic fits.
 */
function rateRSquared(times, rates, qi, d, b) {
  const mean = rates.reduce((sum, q) => sum + q, 0) / rates.length;
  let ssRes = 0;
  let ssTot = 0;
  rates.forEach((q, i) => {
    ssRes += (q - arpsRate(qi, d, b, times[i])) ** 2;
    ssTot += (q - mean) ** 2;
  });
  return ssTot ? 1 - ssRes / ssTot : 1.0;
}

// Direct callers must meet the same JSON schema and history checks as MCP calls.
function compute(args) {
  const problem = validate(inputSchema, args) || crossCheck(args);
  if (problem) throw new RefusedInput(problem);
  const rates = args.monthly_oil_rate_bopd;
  // A sparse JavaScript array can have holes that the schema's forEach skips.
  if (rates.includes(undefined)) throw new RefusedInput('monthly_oil_rate_bopd needs a rate for every month');
  const months = monthsFrom(args.first_month, rates.length);
  const { qi, d: diPerDay, b, rSquared } = fit(args.model, months, rates);
  if (!(Number.isFinite(qi) && Number.isFinite(diPerDay) && qi > 0)) {
    throw new RefusedInput('the model does not fit these rates. Check that monthly_oil_rate_bopd holds positive rates in bbl/day, one per month in time order, or try another model');
  }
  if (diPerDay <= 0) {
    throw new RefusedInput('the rate fitted to monthly_oil_rate_bopd does not decline, so it never reaches an economic limit. Give the months after the peak, in time order, or check that the rates are not reversed');
  }

  let produced = 0;
  months.forEach(([y, m], i) => { produced += rates[i] * daysInMonth(y, m); });
  let remaining = 0.0;
  const monthly = [];
  let limitReached = false;
  // Allow for rounding in the fit and rate calculation at the economic limit.
  const cutoff = args.economic_limit_bopd + 4 * ulp(args.economic_limit_bopd);
  for (let step = 1; step <= args.max_forecast_months; step += 1) {
    // Month 0 of the fit is the first month of the history.
    const rate = monthlyRate(qi, diPerDay * DAYS_PER_YEAR, b, rates.length - 1 + step);
    if (rate <= cutoff) {
      limitReached = true;
      break;
    }
    remaining += rate * DAYS_PER_MONTH;
    monthly.push({ forecast_month: step, oil_rate_bopd: rate, cumulative_forecast_oil_bbl: remaining });
  }
  // Every twelfth month and the last one keep the answer short.
  const forecast = monthly.filter(row => row.forecast_month % 12 === 0);
  if (monthly.length && !forecast.includes(monthly[monthly.length - 1])) forecast.push(monthly[monthly.length - 1]);

  const warnings = [];
  if (!limitReached) {
    warnings.push('The forecast ends at max_forecast_months, above the economic limit. The EUR stops there and '
      + 'is not the recovery at the economic limit.');
  }
  if (rates.some(rate => rate === 0)) warnings.push('Months with a zero rate were left out of the fit.');
  return {
    result: {
      model: args.model,
      initial_rate_qi_bopd: qi,
      nominal_decline_di_per_year: diPerDay * DAYS_PER_YEAR,
      b_exponent: b,
      r_squared: rSquared,
      r_squared_basis: 'on the rates (bbl/day) of the months used in the fit, against the fitted Arps rates',
      eur_bbl: produced + remaining,
      produced_in_history_bbl: produced,
      remaining_bbl: remaining,
      economic_limit_reached: limitReached,
      months_to_economic_limit: limitReached ? monthly.length : null,
      forecast,
    },
    method: 'Straight-line least-squares fit of ln q (exponential) or 1/q (harmonic) against time; '
      + 'month-by-month Arps rates from the fit, summed while the rate exceeds the economic limit. EUR is '
      + 'the history given plus that sum.',
    references: ['Arps, J.J., Analysis of Decline Curves, Trans. AIME 160, 1945'],
    citations: [websiteExample('decline_and_eur')],
    assumptions: [
      'Each monthly rate is placed on the first day of its month; qi is the fitted rate on the first day of '
        + 'first_month.',
      'The fit uses elapsed calendar days. The forecast uses uniform 365.25/12-day steps from first_month, '
        + 'so its time points can differ from calendar month boundaries. months_to_economic_limit counts producing forecast months '
        + 'before the first monthly rate at or below the limit. No partial month is interpolated.',
      'EUR counts only the months given. Production before first_month is not included.',
      'Operating conditions stay as they were over the history, in boundary-dominated flow.',
    ],
    validity_range: [
      'Oil rates of one well or one unchanged group of wells, 6 to 480 months.',
      'Exponential (b = 0) and harmonic (b = 1) only. A hyperbolic fit is not offered.',
      'Not a reserves estimate.',
    ],
    warnings,
  };
}

module.exports = {
  name: 'decline_and_eur',
  listTitle: 'Decline and EUR',
  title: 'Decline fit and EUR (Arps)',
  description: 'Arps (1945) least squares on ln q or 1/q. EUR (bbl) includes history and forecast to limit or cap. ≥6 positive months. No reserves estimate.',
  inputSchema,
  crossCheck,
  compute,
  portedFrom: [
    'digitalmodel.marine_ops.reservoir.modeling.ProductionForecast.arps_decline_analysis',
    'digitalmodel.production_engineering.marginal_well_economics.monthly_rate',
  ],
  source: 'mcp-server/tools/decline-eur.js',
  links: {
    calculator: `${SITE}/calculators/decline-curve.html`,
    standards_page: `${SITE}/standards/arps-decline-curve.html`,
  },
  example: {
    first_month: '2020-01',
    monthly_oil_rate_bopd: [1000, 970, 941, 913, 885, 859, 833, 808, 784, 760, 737, 715],
    model: 'exponential',
    economic_limit_bopd: 50,
    max_forecast_months: 600,
  },
  evidence: {
    checked_against: {
      check_kind: 'independent code',
      comparator: 'digitalmodel marine_ops.reservoir.modeling.ProductionForecast.arps_decline_analysis at 141aa9fa (4 parity cases on qi, Di, b and '
        + 'r_squared, tolerance 1e-9); the golden review basis takes r_squared from the same function at 40e5cb92. Hand check of the golden '
        + 'reference case (24 months from 1000 bbl/day at 3 % per month from January 2020): Di = -12 ln 0.97 = 0.365510 /yr against the fitted '
        + '0.365519 /yr (calendar-day spacing), and the history volume, the sum of rate x days in each month, is 526,332.687 bbl, equal to '
        + 'produced_in_history_bbl. The EUR forecast sum is not in the parity outputs.',
    },
    known_limits: [
      'No published decline case or field history is compared; the reference rates are constructed.',
      'Exponential (b = 0) and harmonic (b = 1) only; a hyperbolic fit with 0 < b < 1 is not offered, so for a well on hyperbolic decline the exponential fit tends to understate the EUR and the harmonic fit to overstate it.',
      'The fit is a straight line in ln q or 1/q, not a least-squares fit on the rates, so it weights relative error; qi and Di can differ from a nonlinear rate fit on noisy data.',
      'The forecast stops at the first month at or below the economic limit and does not interpolate a partial month, so the remaining volume can be short by up to one month at about the limit rate.',
      'One well or one unchanged group of wells in boundary-dominated flow; transient flow, workovers, interference and changed operating conditions are not modelled. Not a reserves estimate.',
    ],
  },
  // Text for the generated tool lists (see mcp-server/catalog.js).
  catalog: {
    order: 4,
    label: {
      rank: 5,
      text: 'decline',
      intro: 'fit a production decline',
    },
    page: {
      rank: 4,
      summary:
        'Fits exponential or harmonic decline to monthly average oil rates in bbl/day. Estimated '
        + 'ultimate recovery (EUR) includes production in the supplied history and forecast production '
        + 'up to the economic limit or forecast horizon. This is a screening forecast.',
      basis: 'Arps, Trans. AIME 160 (1945)',
      example:
        'Fit an exponential decline to these monthly average oil rates (bbl/day) starting in January '
        + '2020. Estimate EUR to an economic limit of 50 bbl/day with a 600-month forecast cap. The '
        + 'rates are 1000, 970, 941, 913, 885, 859, 833, 808, 784, 760, 737 and 715.',
    },
  },
};
