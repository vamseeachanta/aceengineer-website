'use strict';

// Yearly oil volumes of one field profile: linear build-up, plateau, Arps decline.
// Port of digitalmodel.field_development.production_profile.generate_production_profile for one
// WellSchedule starting at day 0 (cumulative_production, with marine_ops.arps.arps_cumulative for the tail),
// and digitalmodel.field_development.production_schedule.estimated_ultimate_recovery for the EUR.

const { RefusedInput } = require('./common');

const DAYS_PER_YEAR = 365.25; // as decline_and_eur, so its nominal_decline_di_per_year carries over unchanged

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['ramp_years', 'plateau_years', 'plateau_rate_bopd', 'nominal_decline_di_per_year', 'b_exponent',
    'economic_limit_bopd', 'years', 'recoverable_bbl'],
  properties: {
    ramp_years: { type: 'number', minimum: 0, maximum: 20, description: '[yr]' },
    plateau_years: { type: 'number', minimum: 0, maximum: 50, description: '[yr]' },
    plateau_rate_bopd: { type: 'number', exclusiveMinimum: 0, maximum: 5e6, description: '[bbl/day]' },
    nominal_decline_di_per_year: { type: 'number', minimum: 0, maximum: 10, description: 'nominal [1/yr]' },
    b_exponent: { type: 'number', minimum: 0, maximum: 1, description: '[dimensionless]' },
    economic_limit_bopd: { type: 'number', minimum: 0, maximum: 1e5, description: '[bbl/day]' },
    years: { type: 'integer', minimum: 1, maximum: 60, description: '[yr]' },
    recoverable_bbl: { type: 'number', exclusiveMinimum: 0, maximum: 1e11, description: '[bbl]' },
    netback_per_bbl: { type: 'number', minimum: 0, maximum: 1000, description: '[currency/bbl]' },
    investment: { type: 'number', minimum: 0, maximum: 1e13, description: '[currency]' },
  },
};

const plain = value => Number(value.toPrecision(6)).toLocaleString('en-US', { maximumFractionDigits: 6 });

function crossCheck(args) {
  if (args.economic_limit_bopd > 0 && args.economic_limit_bopd >= args.plateau_rate_bopd) {
    return 'economic_limit_bopd must be below plateau_rate_bopd, or 0 for no shut-in rate';
  }
  if ((args.netback_per_bbl === undefined) !== (args.investment === undefined)) {
    return 'give netback_per_bbl and investment together, or neither';
  }
  return null;
}

// marine_ops.arps._log_decline: x = log(qi / q) after `days` of decline.
function logDecline(days, decline, b) {
  if (decline === 0) return 0;
  const dt = decline * days;
  return b === 0 || b * dt === 0 ? dt : Math.log1p(b * dt) / b;
}

// marine_ops.arps.arps_cumulative: the tail volume to `days` or to the shut-in rate, whichever comes first.
function arpsCumulative(qi, decline, b, days, limit) {
  if (qi === 0) return 0;
  let x = logDecline(days, decline, b);
  if (x === 0) return qi * days;
  if (limit) {
    const atLimit = Math.log(qi / limit);
    // At exponential shut-in the final rate is known. Reconstructing it via
    // log and expm1 can push the volume just above an exact recoverable limit.
    if (b === 0 && x >= atLimit) return (qi - limit) / decline;
    x = Math.min(x, atLimit);
  }
  const integral = b === 1 ? x : -Math.expm1(-(1 - b) * x) / (1 - b);
  return qi * (integral / decline);
}

// production_profile.cumulative_production for a profile starting at day 0 (bbl to day t).
function cumulative(t, p) {
  if (t <= 0) return 0;
  if (t < p.ramp) return p.peak * t * t * 0.5 / p.ramp;
  const after = t - p.ramp;
  const plateau = p.peak * Math.min(after, p.plateau);
  const tail = arpsCumulative(p.peak, p.decline, p.b, Math.max(after - p.plateau, 0), p.limit);
  return p.peak * p.ramp * 0.5 + plateau + tail;
}

// production_schedule.estimated_ultimate_recovery without end_day; null where the tail has no finite limit.
function ultimateRecovery(p) {
  const tail = arpsCumulative(p.peak, p.decline, p.b, Infinity, p.limit);
  const eur = p.peak * (p.ramp / 2 + p.plateau) + tail;
  return Number.isFinite(eur) ? eur : null;
}

function compute(args) {
  const p = {
    ramp: args.ramp_years * DAYS_PER_YEAR,
    plateau: args.plateau_years * DAYS_PER_YEAR,
    peak: args.plateau_rate_bopd,
    decline: args.nominal_decline_di_per_year / DAYS_PER_YEAR,
    b: args.b_exponent,
    limit: args.economic_limit_bopd,
  };
  // generate_production_profile: each year's volume is the cumulative at its end less the one before.
  const yearly = [];
  let previous = 0;
  for (let year = 1; year <= args.years; year++) {
    const total = cumulative(year * DAYS_PER_YEAR, p);
    const oil = total - previous;
    yearly.push({ year, oil_bbl: oil, average_rate_bopd: oil / DAYS_PER_YEAR, cumulative_oil_bbl: total });
    previous = total;
  }
  const totalOil = previous;
  const recoverable = args.recoverable_bbl;
  if (totalOil > recoverable) {
    throw new RefusedInput(`the profile produces ${plain(totalOil)} bbl in ${args.years} years, more than recoverable_bbl `
      + `(${plain(recoverable)} bbl). Lower plateau_rate_bopd or plateau_years, raise nominal_decline_di_per_year, shorten years, `
      + 'or check recoverable_bbl: it is read in barrels, so a volume in million barrels must be multiplied by 1,000,000');
  }
  const eur = ultimateRecovery(p);
  const yearlyOil = yearly.map(row => row.oil_bbl);
  const withCash = args.netback_per_bbl !== undefined;
  const cashArguments = withCash
    ? { cash_flows: [-args.investment, ...yearlyOil.map(v => v * args.netback_per_bbl)], period: 'annual' }
    : null;

  const declineStart = args.ramp_years + args.plateau_years;
  const warnings = [];
  if (declineStart >= args.years) {
    warnings.push(`The decline starts after ${plain(declineStart)} years, at or after the last year given (${args.years}): no year shows the decline.`);
  }
  if (eur === null) {
    warnings.push('The profile has no finite EUR: with no decline, or harmonic decline (b = 1), and no economic limit the volume grows '
      + 'without end. The total covers the years given only.');
  } else if (eur > recoverable) {
    warnings.push(`The profile goes on producing after year ${args.years}: its EUR of ${plain(eur)} bbl exceeds recoverable_bbl `
      + `(${plain(recoverable)} bbl). Production over the requested years stays within that volume.`);
  }
  const firstYear = logDecline(DAYS_PER_YEAR, p.decline, p.b);
  const effective = p.limit && firstYear >= Math.log(p.peak / p.limit) ? 1 : -Math.expm1(-firstYear);
  return {
    result: {
      yearly,
      yearly_oil_bbl: yearlyOil,
      total_oil_bbl: totalOil,
      recoverable_bbl: recoverable,
      share_of_recoverable: totalOil / recoverable,
      eur_bbl: eur,
      remaining_after_last_year_bbl: eur === null ? null : eur - totalOil,
      cash_flow_value_arguments: cashArguments,
    },
    method: 'Time is in days and Di is the annual nominal decline divided by 365.25 (per day). '
      + 'Rate q(t) = Q t / R during the build-up R, Q on the plateau P, then Arps q = Q / (1 + b Di s)^(1/b) '
      + '(Q exp(-Di s) for b = 0) at s days into decline, until shut-in. '
      + 'Cumulative production N(t) sums the segment integrals through day t. The build-up contributes Q t^2 / (2R) '
      + 'up to t = R and the plateau contributes Q times elapsed plateau days (Q P for the full plateau). '
      + 'The decline contributes Q (1 - (q/Q)^(1-b)) / ((1 - b) Di) or Q ln(Q/q) / Di for b = 1, '
      + 'using the rate at the economic limit after shut-in. For Di = 0 the tail contributes Q s. '
      + 'Annual volume is N(t2) - N(t1) between year boundaries. EUR integrates to the economic limit or indefinitely.',
    references: [
      'Arps, J.J., Analysis of Decline Curves, Trans. AIME 160, 1945',
      'OpenStax Calculus Volume 1 (2016), sections 5.2 and 6.8 (definite integral; exponential decay)',
    ],
    assumptions: [
      `Year k runs from day ${DAYS_PER_YEAR} (k - 1) to day ${DAYS_PER_YEAR} k after first oil; the build-up starts at first oil.`,
      `nominal_decline_di_per_year is the nominal initial decline Di, as decline_and_eur returns it, not an effective decline: `
        + `the rate falls by ${(effective * 100).toPrecision(4)} % in the first year of decline.`,
      'One profile for the whole field: oil only, no water, gas, facility limit, downtime or well-by-well schedule.',
      args.economic_limit_bopd > 0
        ? `The field shuts in when the declining rate reaches ${plain(args.economic_limit_bopd)} bbl/day.`
        : 'No economic limit: the decline continues to the last year given.',
      ...(withCash ? [`cash_flow_value_arguments: -investment at time 0, then each year's oil times ${plain(args.netback_per_bbl)} `
        + 'at the end of that year. Add discount_rate_percent and call cash_flow_value.'] : []),
    ],
    validity_range: [
      'A screening profile from the build-up, plateau and decline the user states. It is not a reserves estimate or a '
        + 'reservoir forecast, and it approves no design or investment.',
      'Tool limits: build-up to 20 years, plateau to 50, plateau rate to 5,000,000 bbl/day, Di to 10 per year, 1 to 60 years.',
    ],
    warnings,
  };
}

const unitChecks = [
  {
    field: 'nominal_decline_di_per_year', unit: '1/yr', low: 0.01, high: 2,
    basis: 'a nominal decline of 2 per year already cuts an exponential rate to 14 % in one year',
    hint: 'A decline given in percent, such as 15, is 0.15. An effective decline d per year is a nominal Di = -ln(1 - d) for b = 0.',
  },
];

// Invented field: one-year build-up, two years at 10,000 bbl/day, then the rate halves every year (Di = ln 2).
const EXAMPLE = {
  ramp_years: 1,
  plateau_years: 2,
  plateau_rate_bopd: 10000,
  nominal_decline_di_per_year: 0.6931471805599453,
  b_exponent: 0,
  economic_limit_bopd: 0,
  years: 6,
  recoverable_bbl: 15000000,
  netback_per_bbl: 30,
  investment: 250000000,
};

module.exports = {
  name: 'production_profile',
  title: 'Field production profile: build-up, plateau and decline',
  description: 'Yearly oil (bbl): build-up, plateau, Arps decline; share of recoverable, refused above. Feeds cash_flow_value.',
  inputSchema,
  crossCheck,
  compute,
  unitChecks,
  evidence: {
    checked_against: {
      check_kind: 'hand calculation only',
      comparator: 'The hand check of the first golden case, worked again in this batch (Y = 365.25 days): year 1 = 10000 Y / 2 = '
        + '1,826,250 bbl; years 2 and 3 = 3,652,500 bbl each; year 4 = 10000 Y (1 - 1/2) / ln 2 = 2,634,721.8 bbl; EUR = '
        + '9,131,250 + 10000 Y / ln 2 = 14,400,693.6 bbl. The second case scales a digitalmodel test to years: tail 10000 x 365.25 / 0.1 '
        + '= 36,525,000 bbl, EUR 51,135,000 bbl. The other golden values are digitalmodel field_development.production_profile '
        + '(review basis of the golden case). Inputs are invented; no published field profile is pinned.',
    },
    known_limits: [
      'One oil profile for the whole field: water, gas, facility limits, downtime and the well-by-well schedule are not modelled.',
      'Di is the nominal initial decline, not the effective yearly decline; an effective rate entered as Di gives a slower fall than intended.',
      'A screening profile from the stated build-up, plateau and decline: not a reserves estimate or a reservoir forecast.',
    ],
  },
  portedFrom: [
    'digitalmodel.field_development.production_profile.generate_production_profile',
    'digitalmodel.field_development.production_profile.cumulative_production',
    'digitalmodel.field_development.production_schedule.estimated_ultimate_recovery',
  ],
  source: 'mcp-server/tools/production-profile.js',
  links: {},
  example: EXAMPLE,
  // Text for the generated tool lists (see mcp-server/catalog.js).
  catalog: {
    label: { text: 'production profile', intro: 'build a yearly field production profile' },
    page: {
      summary: 'Yearly oil volumes of a field from a linear build-up, a plateau and an Arps decline to an economic limit, with the '
        + 'total, its share of the stated recoverable volume and the EUR. A profile that produces more than that volume is refused. '
        + 'With a netback and an investment it returns the arguments of cash_flow_value. Screening only; not a reserves estimate.',
      basis: 'Arps, Trans. AIME 160 (1945), integrated in closed form as implemented by digitalmodel',
      example: 'An invented field builds up over one year to 10,000 bbl/day, holds that for two years and then halves each year. '
        + 'Its recoverable volume is 15 million barrels. Give the oil produced in each of the first six years and the share recovered.',
    },
  },
};
