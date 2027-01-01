'use strict';

// Fundamental anchor, price gap and real-return range for one asset class over a horizon.
// Port of assethold.modules.asset_value (anchors.METHODS, projection.project and projection.summarise,
// assethold #56, part of assethold #44). The caller brings every market input; no market data are bundled.

const { RefusedInput } = require('./common');

const SCENARIOS = ['base', 'higher_inflation', 'policy_normalised'];

// Every rate is a decimal fraction per year (0.02 = 2 %/yr), as in the engine. The bounds are checked in compute(),
// so that the tools/list entry stays small: [minimum, maximum, minimum is exclusive, maximum is exclusive, unit].
const RATE = [-0.5, 1, false, false, '1/yr'];
const BOUNDS = {
  cape: [1, 200, false, false, '-'], cape_long_run_mean: [1, 200, false, false, '-'],
  real_bond_yield: RATE, dividend_yield: RATE, real_earnings_growth: RATE,
  nominal_yield: RATE, expected_inflation: RATE, neutral_real_rate: RATE,
  modified_duration: [0, 50, true, false, 'yr'],
  rent_to_price: [0, 1, true, false, '1/yr'], rent_to_price_long_run_mean: [0, 1, true, false, '1/yr'],
  cost_ratio: [0, 1, false, true, '-'], real_rent_growth: RATE,
  price_to_income: [0, 100, true, false, '-'], price_to_income_long_run_mean: [0, 100, true, false, '-'],
  nominal_price: [0, 1e9, true, false, 'USD'], cpi: [0, 1e6, true, false, 'index points'], cpi_base: [0, 1e6, true, false, 'index points'],
  real_price_long_run_mean: [0, 1e9, true, false, 'USD'], carry_yield: RATE, real_drift: RATE, tbill_yield: RATE,
};

// assethold anchors.METHODS: the keyword arguments of each method function, in its order.
const METHODS = {
  equity_cape: ['cape', 'cape_long_run_mean', 'real_bond_yield', 'dividend_yield', 'real_earnings_growth'],
  bond_real_yield: ['nominal_yield', 'expected_inflation', 'neutral_real_rate', 'modified_duration'],
  housing_rent: ['rent_to_price', 'rent_to_price_long_run_mean', 'cost_ratio', 'real_rent_growth', 'price_to_income', 'price_to_income_long_run_mean'],
  real_price_reversion: ['nominal_price', 'cpi', 'cpi_base', 'real_price_long_run_mean', 'carry_yield', 'real_drift'],
  cash_tbill: ['tbill_yield', 'expected_inflation', 'neutral_real_rate'],
};
const CLASS_METHOD = {
  equities: 'equity_cape', bonds: 'bond_real_yield', housing: 'housing_rent',
  gold: 'real_price_reversion', commodities: 'real_price_reversion', cash: 'cash_tbill',
};

// inputs and each scenario's overrides: rates and ratios by name, all numbers. One node, so tools/list shares it.
const NUMBERS_BY_NAME = { type: 'object', additionalProperties: { type: 'number' } };

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['asset_class', 'inputs', 'horizon_years', 'scenarios'],
  properties: {
    asset_class: { enum: Object.keys(CLASS_METHOD) },
    inputs: NUMBERS_BY_NAME,
    horizon_years: { type: 'number', minimum: 1, maximum: 50, description: '[yr]' },
    scenarios: {
      type: 'array', minItems: 3, maxItems: 3,
      items: {
        type: 'object', additionalProperties: false, required: ['name', 'basis'],
        properties: {
          name: { enum: SCENARIOS },
          basis: { type: 'string', maxLength: 300 },
          overrides: NUMBERS_BY_NAME,
        },
      },
    },
  },
};

const fisher = (nominal, inflation) => (1.0 + nominal) / (1.0 + inflation) - 1.0;

/** anchors.<method>: income yield, real growth, price gap, whether it reverts, diagnostics. */
function anchor(method, x) {
  switch (method) {
    case 'equity_cape': {
      const earnings = 1.0 / x.cape;
      return { income_yield: x.dividend_yield, real_growth: x.real_earnings_growth, valuation_gap: x.cape / x.cape_long_run_mean - 1.0,
        reverts: true, diagnostics: { earnings_yield: earnings, excess_earnings_yield: earnings - x.real_bond_yield } };
    }
    case 'bond_real_yield': {
      const real = fisher(x.nominal_yield, x.expected_inflation);
      const gap = real - x.neutral_real_rate;
      return { income_yield: real, real_growth: 0.0, valuation_gap: -x.modified_duration * gap, reverts: false,
        diagnostics: { real_yield: real, real_yield_gap: gap } };
    }
    case 'housing_rent':
      return { income_yield: x.rent_to_price * (1.0 - x.cost_ratio), real_growth: x.real_rent_growth,
        valuation_gap: x.rent_to_price_long_run_mean / x.rent_to_price - 1.0, reverts: true,
        diagnostics: { price_to_income_gap: x.price_to_income / x.price_to_income_long_run_mean - 1.0 } };
    case 'real_price_reversion': {
      const now = x.nominal_price * x.cpi_base / x.cpi;
      return { income_yield: x.carry_yield, real_growth: x.real_drift, valuation_gap: now / x.real_price_long_run_mean - 1.0,
        reverts: true, diagnostics: { real_price: now } };
    }
    default: {
      const real = fisher(x.tbill_yield, x.expected_inflation);
      return { income_yield: real, real_growth: 0.0, valuation_gap: null, reverts: false,
        diagnostics: { real_yield: real, real_yield_gap: real - x.neutral_real_rate } };
    }
  }
}

/** projection.building_block_real_return. */
function realReturn(a, horizon) {
  const base = (1.0 + a.income_yield) * (1.0 + a.real_growth);
  if (!a.reverts) return base - 1.0;
  // As the engine (_finite on valuation_gap): an overflowed gap is refused, not turned into -100 %/yr.
  if (!Number.isFinite(a.valuation_gap)) throw new RefusedInput('the price gap must be finite; check the scale of the inputs');
  if (a.valuation_gap <= -1.0) throw new RefusedInput('the price gap must be above -100 %');
  return base * (1.0 + a.valuation_gap) ** (-1.0 / horizon) - 1.0;
}

// What the anchor compares, per method: [quantity, input of today, input of the anchor].
const ANCHOR_TERMS = {
  equity_cape: ['CAPE', 'cape', 'cape_long_run_mean'],
  housing_rent: ['rent-to-price [1/yr]', 'rent_to_price', 'rent_to_price_long_run_mean'],
  real_price_reversion: ['real price in base-period money [USD]', null, 'real_price_long_run_mean'],
  bond_real_yield: ['real yield [1/yr]', null, 'neutral_real_rate'],
  cash_tbill: ['real yield [1/yr]', null, 'neutral_real_rate'],
};

function checkFields(method, given, where) {
  const allowed = METHODS[method];
  const unknown = Object.keys(given).filter(k => !allowed.includes(k));
  if (unknown.length) {
    throw new RefusedInput(`${where}: ${unknown.join(', ')} ${unknown.length === 1 ? 'is not an input' : 'are not inputs'} of method ${method}; its inputs are ${allowed.join(', ')}`);
  }
  for (const [key, value] of Object.entries(given)) {
    const [lo, hi, loOpen, hiOpen, unit] = BOUNDS[key];
    if (typeof value !== 'number' || !Number.isFinite(value)) throw new RefusedInput(`${where}.${key}: must be a number [${unit}]`);
    if (loOpen ? value <= lo : value < lo) throw new RefusedInput(`${where}.${key}: must be ${loOpen ? 'above' : 'at least'} ${lo} ${unit}, received ${value}`);
    if (hiOpen ? value >= hi : value > hi) throw new RefusedInput(`${where}.${key}: must be ${hiOpen ? 'below' : 'at most'} ${hi} ${unit}, received ${value}`);
  }
}

function compute(args) {
  const method = CLASS_METHOD[args.asset_class];
  checkFields(method, args.inputs, 'inputs');
  const missing = METHODS[method].filter(k => !(k in args.inputs));
  if (missing.length) throw new RefusedInput(`inputs: method ${method} (${args.asset_class}) needs ${missing.join(', ')}`);
  const byName = Object.fromEntries(args.scenarios.map(s => [s.name, s]));
  const absent = SCENARIOS.filter(s => !(s in byName));
  if (absent.length) throw new RefusedInput(`scenarios: give each of ${SCENARIOS.join(', ')} once; ${absent.join(', ')} not given`);
  for (const s of SCENARIOS) {
    if (!byName[s].basis.trim()) throw new RefusedInput(`scenarios.${s}.basis: state the basis of the scenario`);
    checkFields(method, byName[s].overrides || {}, `scenarios.${s}.overrides`);
  }

  const horizon = args.horizon_years;
  const period = `${horizon} ${horizon === 1 ? 'year' : 'years'}`;
  const warnings = [];
  const inputsFor = s => ({ ...args.inputs, ...byName[s].overrides });
  const rows = SCENARIOS.map(s => {
    const a = anchor(method, inputsFor(s));
    const ret = realReturn(a, horizon);
    if (method === 'bond_real_yield' && a.valuation_gap <= -1) {
      a.valuation_gap = null;
      warnings.push(`In ${s}, the duration approximation implies a nonpositive price. The price gap is withheld. The return uses the real yield.`);
    }
    return {
      scenario: s,
      basis: byName[s].basis,
      real_return_pct_per_yr: ret * 100.0,
      income_yield_pct_per_yr: a.income_yield * 100.0,
      real_growth_pct_per_yr: a.real_growth * 100.0,
      price_vs_anchor_pct: a.valuation_gap === null ? null : a.valuation_gap * 100.0,
      diagnostics: a.diagnostics,
      reverts: a.reverts,
    };
  });
  const base = rows[0];
  const baseInputs = inputsFor('base');
  const values = rows.map(r => r.real_return_pct_per_yr);
  const [quantity, todayKey, anchorKey] = ANCHOR_TERMS[method];
  const today = todayKey ? baseInputs[todayKey]
    : method === 'real_price_reversion' ? base.diagnostics.real_price : base.diagnostics.real_yield;

  // Only a reverting class has a reversion term in its return; the bond gap is a duration estimate, reported only.
  if (base.price_vs_anchor_pct !== null && Math.abs(base.price_vs_anchor_pct) > 50) {
    const side = base.price_vs_anchor_pct > 0 ? 'above' : 'below';
    warnings.push(base.reverts
      ? `The base price is ${plain(Math.abs(base.price_vs_anchor_pct))} % ${side} its anchor. The calculation assumes the gap closes over ${period}.`
      : `The duration estimate puts the base price more than 50 % ${side} its anchor; this gap is reported only and is not part of the return.`);
  }
  if (base.reverts && base.price_vs_anchor_pct !== 0 && horizon < 5) {
    warnings.push('For horizons under 5 years, closing the same price gap has a larger annual effect than over 5 years.');
  }

  return {
    result: {
      asset_class: args.asset_class,
      method,
      horizon_years: horizon,
      anchor: { compares: quantity, today, anchor: baseInputs[anchorKey] },
      price_reverts_to_anchor: base.reverts,
      scenarios: rows.map(({ reverts, ...r }) => r),
      base_pct_per_yr: base.real_return_pct_per_yr,
      low_pct_per_yr: Math.min(...values),
      high_pct_per_yr: Math.max(...values),
      price_vs_anchor_pct: base.price_vs_anchor_pct,
    },
    method: 'Real annual return over horizon H: (1 + income yield) (1 + real growth) (1 + price gap)^(-1/H) - 1; the last factor '
      + 'closes the gap to the anchor over H and is left out for bonds held to maturity and for cash. Price gap: equities CAPE / '
      + 'mean CAPE - 1; housing mean rent-to-price / rent-to-price - 1; gold and commodities real price / mean real price - 1; bonds '
      + '-D (real yield - neutral real rate), reported only. Real yields by the exact Fisher relation (1 + nominal) / (1 + inflation) - 1.',
    references: [
      'assethold docs/asset_value_method.md (method keys equity_cape, bond_real_yield, housing_rent, real_price_reversion, cash_tbill)',
      'Fisher (1930), The Theory of Interest: exact real-rate relation',
      'Campbell and Shiller (1998): CAPE',
      'Holston, Laubach and Williams (2017): neutral real rate',
      'Himmelberg, Mayer and Sinai (2005): rent-to-price',
      'Erb and Harvey (2013): gold real price',
      'Cashin, McDermott and Scott (2002): commodity real prices',
      'Grinold and Kroner (2002): building-block return',
      'Page and equation locators of these references are not established in the engine; the method note lists the works only.',
    ],
    assumptions: [
      ...(base.reverts ? [`Full reversion of the price to its anchor within ${period} is an assumption, not a finding.`] : []),
      'Every market input and every scenario basis is the caller\'s; the tool bundles no market data.',
      'Rates are decimal fractions per year; returns are given in % per year, real (after inflation).',
    ],
    validity_range: [
      'General education on the arithmetic of a valuation anchor, not advice on any security, fund or holding.',
      'A range under three caller-stated scenarios, not a forecast; rates are taken between -50 % and +100 % per year.',
    ],
    warnings,
  };
}

const plain = value => String(Number(value.toPrecision(7)));

/** The numbers given, with their units, for the reader to compare with the source (replaces the schema walk of unit-check.js). */
function comparison(args) {
  const unit = key => (BOUNDS[key][4] === '-' ? '' : ` ${BOUNDS[key][4]}`);
  const listed = (given, path, tag = '') => Object.entries(given).filter(([k, v]) => k in BOUNDS && typeof v === 'number')
    .map(([k, v]) => `${path}.${k} read as ${plain(v)}${unit(k)}${tag}`);
  const parts = [...listed(args.inputs || {}, 'inputs'), `horizon_years read as ${plain(args.horizon_years)} yr`];
  for (const s of args.scenarios || []) parts.push(...listed(s.overrides || {}, 'scenarios.overrides', ` (${s.name})`));
  return `Compare these values with the source: ${parts.join('; ')}. A wrong unit that still gives an ordinary size is not detected.`;
}

const EXAMPLE = {
  asset_class: 'equities',
  inputs: { cape: 30, cape_long_run_mean: 17, real_bond_yield: 0.02, dividend_yield: 0.015, real_earnings_growth: 0.015 },
  horizon_years: 10,
  scenarios: [
    { name: 'base', basis: 'invented inputs for a worked example' },
    { name: 'higher_inflation', basis: 'invented: higher inflation', overrides: { real_bond_yield: 0.03 } },
    { name: 'policy_normalised', basis: 'invented: policy normalised', overrides: { cape: 25 } },
  ],
};

module.exports = {
  name: 'asset_class_value_anchor',
  title: 'Asset class value anchor',
  description: 'Price gap to value anchor, real-return range. Education, not advice. Rates 1/yr. '
    + 'inputs: equities cape, cape_long_run_mean, real_bond_yield, dividend_yield, real_earnings_growth; bonds nominal_yield, '
    + 'expected_inflation, neutral_real_rate, modified_duration [yr]; housing rent_to_price, rent_to_price_long_run_mean, cost_ratio, '
    + 'real_rent_growth, price_to_income, price_to_income_long_run_mean; gold, commodities nominal_price and '
    + 'real_price_long_run_mean [USD], cpi, cpi_base, carry_yield, real_drift; cash tbill_yield, expected_inflation, neutral_real_rate.',
  inputSchema,
  crossCheck: () => null,
  compute,
  unitChecks: [],
  comparison,
  evidence: {
    checked_against: {
      check_kind: 'hand calculation only',
      comparator: 'Closed forms written by hand in the tool test, worked again in this batch on the tool example (invented '
        + 'inputs): CAPE 30 against a long-run mean of 17 gives a price gap of (30/17 - 1) = 76.471 %; base real return '
        + '1.015 x 1.015 x (30/17)^(-1/10) - 1 = -2.666 %/yr; with CAPE 25 in the policy scenario -0.875 %/yr. Bonds: the '
        + 'Fisher real yield 1.045/1.025 - 1 = 1.951 %/yr. The engine is assethold asset_value (anchors and projection), '
        + 'checked for parity against assethold main, which is the ported code, not an independent check. '
        + 'No published worked example is pinned.',
    },
    known_limits: [
      'Full reversion of the price to its anchor within the horizon is an assumption; if the gap persists, the equity return is '
        + 'higher than stated when the price is above the anchor, and lower when below.',
      'Every market input and scenario is the caller\'s; the result is only as current as those inputs.',
      'General education on valuation arithmetic, not a forecast or advice on any holding.',
    ],
  },
  portedFrom: [
    'assethold.modules.asset_value.anchors.METHODS',
    'assethold.modules.asset_value.projection.project',
    'assethold.modules.asset_value.projection.summarise',
  ],
  portedPackage: 'assethold',
  source: 'mcp-server/tools/asset-class-value-anchor.js',
  links: {},
  example: EXAMPLE,
  catalog: {
    order: 60,
    label: { rank: 60, text: 'asset class value anchor', intro: 'compare an asset class with its fundamental anchor' },
    page: {
      rank: 60,
      summary: 'Price gap to a fundamental anchor and the real annual return under three stated scenarios, for equities, bonds, '
        + 'housing, gold, commodities or cash, from market inputs the user supplies.',
      basis: 'assethold building-block method (Fisher, Campbell and Shiller, Grinold and Kroner)',
      example: 'Invented inputs: equities at a CAPE of 30 against a long-run mean of 17, a 1.5 % dividend yield and 1.5 % real earnings '
        + 'growth. What real return a year over 10 years follows if the CAPE returns to its mean?',
    },
  },
};
