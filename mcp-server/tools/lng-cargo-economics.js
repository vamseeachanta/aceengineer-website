'use strict';

// LNG export economics after the plant: output, operating cost, cargo value, shipping and payback.
// Port of digitalmodel.economics.lng_export_economics.run_inputs and the functions it calls
// (annual_output_mmbtu, operating_cost, cargo_mmbtu, shipping_cost_per_mmbtu, cargo_economics,
// simple_payback_years, discounted_payback_years, breakeven_fee_usd_per_mmbtu, payback). Every price,
// cost and rate is a user input; the tool holds no default data. The engine wants a source for each
// input; the tool passes the user's numbers, so the sources stay with the user.
const { RefusedInput } = require('./common');

const LIMIT_REL_TOL = 1e-9; // digitalmodel.common.limits.LIMIT_REL_TOL
const MAX_YEARS = 60;
const ROUTE_NAME = 'route'; // the engine labels each route; the tool takes one

// Fields with the same unit share one schema, so the server lists them by reference (tools/list budget);
// compute() refuses a non-finite result by name.
const u = unit => ({ type: 'number', exclusiveMinimum: 0, description: `[${unit}]` });
const PRICE = u('USD/MMBtu');
const USD = u('USD');
const FRACTION = { type: 'number', exclusiveMinimum: 0, maximum: 1, description: '[dimensionless]' };
const BELOW1 = { type: 'number', exclusiveMinimum: 0, exclusiveMaximum: 1, description: '[dimensionless]' };

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: [
    'capacity_mtpa', 'utilisation', 'mmbtu_per_t', 'capex_usd', 'fuel_share', 'om_usd_per_mmbtu',
    'contracted_share', 'term_years', 'discount_rate', 'hh_usd_per_mmbtu', 'hh_slope',
    'fee_usd_per_mmbtu', 'cargo_m3', 'fill', 'density_kg_m3', 'charter_usd_per_d',
    'boil_off_per_d', 'one_way_days', 'des_price_usd_per_mmbtu',
  ],
  properties: {
    capacity_mtpa: u('mtpa'),
    utilisation: { ...FRACTION, maximum: 1.2 },
    mmbtu_per_t: u('MMBtu/t'),
    capex_usd: USD,
    fuel_share: BELOW1,
    om_usd_per_mmbtu: PRICE,
    contracted_share: FRACTION,
    term_years: { type: 'integer', minimum: 1, maximum: MAX_YEARS, description: '[years]' },
    discount_rate: BELOW1,
    hh_usd_per_mmbtu: PRICE,
    hh_slope: u('dimensionless'),
    fee_usd_per_mmbtu: PRICE,
    cargo_m3: u('m3'),
    fill: FRACTION,
    density_kg_m3: u('kg/m3'),
    charter_usd_per_d: u('USD/d'),
    boil_off_per_d: { ...BELOW1, description: '[1/d]' },
    one_way_days: u('d'),
    port_canal_usd: USD,
    des_price_usd_per_mmbtu: PRICE,
  },
};

function crossCheck() {
  return null;
}

// digitalmodel.common.limits.within_limit. As math.isclose, an infinity is close only to itself.
function withinLimit(value, limit) {
  if (value <= limit) return true;
  if (!Number.isFinite(value) || !Number.isFinite(limit)) return false;
  return Math.abs(value - limit) <= LIMIT_REL_TOL * Math.max(Math.abs(value), Math.abs(limit));
}

function positive(name, x) {
  if (!Number.isFinite(x)) throw new RefusedInput(`${name} falls outside the numeric range of this screen`);
  if (x <= 0) throw new RefusedInput(`${name} must be positive; check the inputs`);
  return x;
}

function finite(name, x) {
  if (!Number.isFinite(x)) throw new RefusedInput(`${name} falls outside the numeric range of this screen`);
  return x;
}

function simpleInTerm(years, horizon) {
  if (!withinLimit(years, horizon)) return Infinity;
  return withinLimit(horizon, years) ? horizon : years;
}

function simplePayback(capex, cash) {
  return cash <= 0 ? Infinity : capex / cash;
}

function discountedPayback(capex, cash, rate, horizon) {
  if (cash <= 0) return Infinity;
  if (capex === 0) return 0;
  if (rate === 0) return simpleInTerm(capex / cash, horizon);
  let pv = 0;
  let step = cash;
  for (let year = 1; year <= horizon; year += 1) {
    step /= 1 + rate;
    if (step === 0) break;
    const total = pv + step;
    if (year === horizon) {
      if (!withinLimit(capex, total)) return Infinity;
      if (withinLimit(total, capex)) return horizon;
    }
    if (total >= capex) return year - 1 + (capex - pv) / step;
    pv = total;
  }
  return Infinity;
}

function breakevenFee(capex, volume, fixed, rate, years) {
  const annuity = rate === 0 ? years : -Math.expm1(-years * Math.log1p(rate)) / rate;
  return finite('breakeven_fee_usd_per_mmbtu', (capex / annuity + fixed) / volume);
}

const noInfinity = x => (Number.isFinite(x) ? x : null);

function compute(args) {
  const e = args.mmbtu_per_t;
  const annual = positive('annual_mmbtu', args.capacity_mtpa * 1e6 * e * args.utilisation);

  // operating_cost
  const f = args.fuel_share;
  const fuel = f / (1 - f) * args.hh_usd_per_mmbtu;
  const fixed = args.om_usd_per_mmbtu;
  const fixedYear = positive('fixed_usd_per_year', fixed * annual);
  const power = 0; // grid-driven plants are not offered (list budget); the engine adds p x w / 1e3 / e
  const total = positive('total_usd_per_mmbtu', fuel + fixed + power);
  const opex = {
    fuel_usd_per_mmbtu: fuel,
    fixed_usd_per_mmbtu: fixed,
    power_usd_per_mmbtu: power,
    total_usd_per_mmbtu: total,
    fixed_usd_per_year: fixedYear,
    fuel_share_of_feed: f,
  };

  // cargo_mmbtu
  const loaded = positive('cargo_mmbtu', args.cargo_m3 * args.fill * args.density_kg_m3 / 1e3 * e);

  // cargo_economics for each route
  const fob = args.hh_slope * args.hh_usd_per_mmbtu + args.fee_usd_per_mmbtu;
  const routes = [args].map(r => {
    const port = r.port_canal_usd == null ? 0 : r.port_canal_usd;
    const logRetained = r.one_way_days * Math.log1p(-args.boil_off_per_d);
    const delivered = positive('delivered_mmbtu', loaded * Math.exp(logRetained));
    const lost = -loaded * Math.expm1(logRetained);
    const charter = args.charter_usd_per_d * 2 * r.one_way_days;
    const ship = positive('shipping_cost_per_mmbtu', (charter + port + lost * fob) / delivered);
    const landed = positive('delivered_cost_usd_per_mmbtu', fob + ship);
    const price = r.des_price_usd_per_mmbtu;
    return {
      route: ROUTE_NAME,
      loaded_mmbtu: loaded,
      delivered_mmbtu: delivered,
      fob_usd_per_mmbtu: fob,
      shipping_usd_per_mmbtu: ship,
      delivered_cost_usd_per_mmbtu: landed,
      destination_price_usd_per_mmbtu: price,
      margin_usd_per_mmbtu: r.port_canal_usd == null ? null : price - landed,
      fob_value_usd: positive('fob_value_usd', fob * loaded),
      destination_value_usd: positive('destination_value_usd', price * delivered),
    };
  });

  const contracted = annual * args.contracted_share;
  const rate = args.discount_rate;
  const term = args.term_years;
  const breakeven = {
    contract_years: term,
    discount_rate: rate,
    simple_fee_usd_per_mmbtu: breakevenFee(args.capex_usd, contracted, fixedYear, 0, term),
    discounted_fee_usd_per_mmbtu: breakevenFee(args.capex_usd, contracted, fixedYear, rate, term),
  };
  const annualSales = positive('annual_sales_usd', fob * annual);
  const sales = {
    fob_usd_per_mmbtu: fob,
    annual_sales_usd: annualSales,
    capex_over_annual_sales_years: positive('capex_over_annual_sales_years', args.capex_usd / annualSales),
    cargo_fob_value_usd: positive('cargo_fob_value_usd', fob * loaded),
  };

  const fees = [args.fee_usd_per_mmbtu];
  const payback = fees.map(fee => {
    const revenue = positive('fee_revenue_usd_per_year', contracted * fee);
    const cash = revenue - fixedYear;
    const cumulative = [];
    for (let y = 0; y <= term; y += 1) cumulative.push(finite('cumulative_cash_usd_bn', (-args.capex_usd + cash * y) / 1e9));
    const simple = simpleInTerm(simplePayback(args.capex_usd, cash), term);
    return {
      fee_usd_per_mmbtu: fee,
      capex_usd: args.capex_usd,
      contracted_mmbtu_per_year: contracted,
      fee_revenue_usd_per_year: revenue,
      fixed_opex_usd_per_year: fixedYear,
      annual_cash_usd: cash,
      simple_years: noInfinity(simple),
      discounted_years: noInfinity(discountedPayback(args.capex_usd, cash, rate, term)),
      discount_rate: rate,
      cumulative_cash_usd_bn: cumulative,
    };
  });

  const warnings = [];
  if (routes[0].margin_usd_per_mmbtu === null) {
    warnings.push('Without port_canal_usd there is no margin: shipping and landed costs leave out port charges.');
  }
  if (payback[0].simple_years === null || payback[0].discounted_years === null) {
    warnings.push('A null payback means the capital is not recovered within term_years.');
  }

  return {
    result: {
      annual_mmbtu: annual,
      cargo_loaded_mmbtu: loaded,
      cargoes_per_year: positive('cargoes_per_year', annual / loaded),
      operating_cost: opex,
      contracted_mmbtu_per_year: contracted,
      sales,
      breakeven,
      route: routes[0],
      payback: payback[0],
    },
    method: 'Output E = C x 1e6 x e x u MMBtu/yr. Operating cost per MMBtu, gas excluded: fuel f/(1 - f) x HH '
      + 'and O&M o. Cargo = V x fill x rho / 1e3 x e. FOB = m x HH + fee. '
      + 'Shipping per delivered MMBtu = (R x 2T + port + boil-off loss x FOB) / delivered, with delivered = '
      + 'cargo x (1 - b)^T over the laden leg. Landed = FOB + shipping; margin = DES price - landed. Payback '
      + 'on the fixed fee: cash = fee x contracted MMBtu - O&M per year; simple = capex / cash, discounted by '
      + 'end-of-year interpolation, both within the contract term. Break-even fee = (capex / annuity + O&M) / '
      + 'contracted MMBtu.',
    references: [
      'digitalmodel economics.lng_export_economics (LNG export economics after the plant)',
    ],
    assumptions: [
      'Every price, cost, rate, ship and route figure is the user\'s; the tool has no default data.',
      'Boil-off is charged on the laden leg only and valued at the FOB price.',
      'The payback cash is the fixed fee alone: the Henry Hub-indexed part of the price is taken to pass through the gas cost.',
      'Tax, construction time and interest during construction are not included.',
    ],
    validity_range: [
      `A screening estimate with level yearly cash; term_years 1 to ${MAX_YEARS}.`,
      'The destination price should be a delivered-ex-ship price (for example JKM) so that no regasification cost is due.',
      'Not advice to invest.',
    ],
    warnings,
  };
}

const EXAMPLE = {
  capacity_mtpa: 10,
  utilisation: 1,
  mmbtu_per_t: 50,
  capex_usd: 12e9,
  fuel_share: 0.2,
  om_usd_per_mmbtu: 0.6,
  contracted_share: 0.9,
  term_years: 20,
  discount_rate: 0.08,
  hh_usd_per_mmbtu: 4,
  hh_slope: 1.15,
  fee_usd_per_mmbtu: 3.5,
  cargo_m3: 100000,
  fill: 1,
  density_kg_m3: 500,
  charter_usd_per_d: 60000,
  boil_off_per_d: 0.001,
  one_way_days: 20,
  port_canal_usd: 300000,
  des_price_usd_per_mmbtu: 10,
};

module.exports = {
  name: 'lng_cargo_economics',
  title: 'LNG export plant output, operating cost, shipping and payback',
  description: 'LNG plant opex, FOB, shipping, landed cost, DES margin, fixed-fee payback. User prices only.',
  inputSchema,
  crossCheck,
  compute,
  portedFrom: ['digitalmodel.economics.lng_export_economics.run_inputs'],
  source: 'mcp-server/tools/lng-cargo-economics.js',
  links: {},
  example: EXAMPLE,
  evidence: {
    checked_against: {
      check_kind: 'hand calculation only',
      comparator: 'Hand check of the tool example: E = 10 x 1e6 x 50 = 500e6 MMBtu; fuel 0.2/0.8 x 4 = 1.0 and '
        + 'opex 1.6 USD/MMBtu; cargo 100000 x 500 / 1e3 x 50 = 2.5e6 MMBtu (200 cargoes); FOB 1.15 x 4 + 3.5 = 8.1 '
        + 'USD/MMBtu; cash 0.9 x 500e6 x 3.5 - 3e8 = 1.275e9 USD/yr, simple payback 12e9 / 1.275e9 = 9.412 years. '
        + 'The other values are digitalmodel run_inputs. No published worked example is pinned.',
    },
    known_limits: [
      'The payback uses the fixed fee only, with level cash, no tax and no construction period.',
      'Boil-off on the ballast leg, heel and the ship\'s fuel are not modelled.',
      'One route and one fixed fee per call; grid-driven plants are not offered (the engine takes several routes, fee cases and grid power).',
      'The sources of the inputs stay with the user; the digitalmodel cited input file is not bundled.',
    ],
  },
  catalog: {
    label: { text: 'LNG cargo economics', intro: 'screen an LNG export plant\'s cargo value, shipping and payback' },
    page: {
      summary: 'Annual output, operating cost per MMBtu (fuel and O&M), cargo energy and FOB value, '
        + 'shipping and delivered-ex-ship cost and margin for one route, simple and discounted payback on the fixed '
        + 'fee, and the break-even fee over the contract. Every price, cost and rate is an input.',
      basis: 'closed-form screening arithmetic, as implemented by digitalmodel',
      example: 'Using the AceEngineer LNG cargo economics tool: a plant of 10 mtpa at utilisation 1, 50 MMBtu/t, '
        + 'capex 12000000000 USD, fuel share 0.2, O&M 0.6 USD/MMBtu, contracted share 0.9 over 20 years at a discount '
        + 'rate of 0.08; Henry Hub 4 USD/MMBtu, slope 1.15, fixed fee 3.5 USD/MMBtu; a ship of 100000 cubic metres, '
        + 'fill 1, 500 kg per cubic metre, 60000 USD/d, boil-off 0.001 per day; a voyage of 20 days one way, port and '
        + 'canal 300000 USD, DES price 10 USD/MMBtu. What are the landed cost, margin and payback?',
    },
  },
};
