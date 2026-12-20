'use strict';

// Port of worldenergydata.cost.scope_crosscheck_mcp.mcp_tool. Compares the quantities and quoted costs of a
// subsea or field-development scope with published figures. The rows in ../data were selected by the engine
// (scripts/mcp/build_cost_crosscheck_snapshot.py) and are pinned by the sha256 in the .json beside them.
// The price indices are those of cost_escalation_factor. Nothing is downloaded at run time.

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { RefusedInput } = require('./common');
const { parseTable } = require('./cost-escalation-factor');
const { atMost, below, exceeds } = require('../limits');
const { WATER_DEPTH } = require('../unit-check');
const { pyRound } = require('../numeric');

const DATA_DIR = path.join(__dirname, '..', 'data');
const TARGET_YEAR = 2026;
const FIRST_YEAR = 1998;
const MIN_SOURCES = 2;
const MIN_FOR_PERCENTILES = 5;
const RANGE = 'range';
const NO_RANGE = 'no reference range';
const RATE_ELEMENTS = ['surf_km', 'trees', 'manifolds', 'umbilical_km', 'risers', 'host_tonnes'];
const DEVELOPMENT_TYPES = ['subsea_tieback', 'new_host_fixed', 'new_host_fpso', 'new_host_semi', 'fixed_wellhead_tieback',
  'brownfield_redevelopment', 'compression_upgrade'];
const OPEX_SCOPES = ['lifting', 'production', 'incl_transport', 'incl_lease', 'total_opex']; // worldenergydata field_opex.COST_SCOPES
let cached = null;

function parseReference(text, about, prices) {
  if (crypto.createHash('sha256').update(text, 'utf8').digest('hex') !== about.rows_sha256) {
    throw new Error('the cost reference rows do not match their recorded sha256');
  }
  const rows = JSON.parse(text);
  for (const [name, count] of Object.entries(about.counts)) {
    if (rows[name].length !== count) throw new Error('the cost reference row count does not match');
  }
  return { ...rows, about, prices };
}

function loadReference() {
  if (!cached) {
    // Undo a CRLF checkout so the hash holds on every platform.
    const read = name => fs.readFileSync(path.join(DATA_DIR, name), 'utf8').replace(/\r\n/g, '\n');
    const about = JSON.parse(read('cost_scope_crosscheck.json'));
    cached = parseReference(read(about.rows_file), about,
      parseTable(read('cost_escalation_ppi_snapshot.csv'), JSON.parse(read('cost_escalation_ppi_snapshot.json'))));
  }
  return cached;
}

/** Growth of the two BLS producer price indices in equal weights, rounded as the engine rounds it. */
function factorFrom(prices, year) {
  const growth = component => prices.index.get(`${component}:${TARGET_YEAR}`) / prices.index.get(`${component}:${year}`);
  const factor = 0.5 * growth('index_ppi_machinery') + 0.5 * growth('index_ppi_drilling');
  if (!Number.isFinite(factor)) throw new Error('a money year lies outside the price indices');
  return pyRound(factor, 6);
}

const round4 = value => (value === null ? null : pyRound(value, 4));
const distinctYears = values => [...new Set(values.filter(y => y !== null))].sort((a, b) => a - b);

/** Python's statistics.quantiles(points, n=10, method="inclusive"), decile i. */
function decile(sorted, i) {
  const at = i * (sorted.length - 1);
  const j = Math.floor(at / 10);
  const delta = at % 10;
  return (sorted[j] * (10 - delta) + (delta ? sorted[j + 1] * delta : 0)) / 10;
}

/** Envelope of the published figures and bounds. Percentiles come from point values only. */
function spanOf(intervals, points) {
  const lows = intervals.map(([low]) => low).filter(v => v !== null);
  const highs = intervals.map(([, high]) => high).filter(v => v !== null);
  const sorted = [...points].sort((a, b) => a - b);
  const enough = sorted.length >= MIN_FOR_PERCENTILES;
  const [p10, p50, p90] = [1, 5, 9].map(i => (enough ? round4(decile(sorted, i)) : null));
  return {
    low: lows.length ? round4(Math.min(...lows)) : null,
    high: highs.length ? round4(Math.max(...highs)) : null,
    open_ended_rows: intervals.filter(([low, high]) => low === null || high === null).length,
    point_rows: sorted.length,
    p10,
    p50,
    p90,
    percentile_basis: enough ? `${sorted.length} point values, inclusive linear interpolation`
      : `not computed: ${sorted.length} point value(s), ${MIN_FOR_PERCENTILES} needed; ranges and one-sided bounds are never collapsed to a midpoint`,
  };
}

function positionOf(value, span, intervals) {
  const side = (low, high) => {
    if (low !== null && below(value, low)) return 'below';
    return high !== null && exceeds(value, high) ? 'above' : 'within';
  };
  const rows = { below: 0, within: 0, above: 0 };
  for (const [low, high] of intervals) rows[side(low, high)] += 1;
  const position = { unit_value: round4(value), span_position: `${side(span.low, span.high)} span`, row_positions: rows };
  if (span.p10 !== null) {
    if (below(value, span.p10)) position.percentile_position = 'below p10';
    else if (below(value, span.p50)) position.percentile_position = 'p10-p50';
    else position.percentile_position = atMost(value, span.p90) ? 'p50-p90' : 'above p90';
  }
  return position;
}

const scaled = (span, quantity, divisor) => (quantity ? {
  ...Object.fromEntries(['low', 'high', 'p10', 'p50', 'p90'].map(k => [k, span[k] === null ? null : round4(span[k] * quantity / divisor)])),
  unit: `USD_MM_${TARGET_YEAR}`,
  quantity,
} : null);

/** The quote as given, with its USD 2026 value when it can be compared. */
function quoteOf(args, key, prices) {
  const given = (args.quotes || {})[key];
  if (!given) return null;
  const quote = { ...given, position: null };
  if (given.currency !== 'USD') {
    quote.not_compared = 'quote is not in USD; no exchange rate is applied';
    return quote;
  }
  quote.escalation_factor = factorFrom(prices, given.money_year);
  quote.value_usd_mm_2026 = round4(given.value * quote.escalation_factor);
  return quote;
}

const sourceOf = row => ({
  confidence: row.confidence,
  source_title: row.source_title,
  source_url: row.source_url,
  page_reference: row.page_reference,
  retrieved: row.retrieved,
});

const withoutRange = (element, quote, reason, extra = {}) => ({
  ...element, ...(quote ? { quote } : {}), status: NO_RANGE, reason, range: null, scaled_range: null, ...extra,
});

function withRange(element, quote, { intervals, points, rows, divisor, sources }, extra = {}) {
  const span = spanOf(intervals, points);
  if (quote && quote.escalation_factor) {
    const perUnit = quote.value * quote.escalation_factor / element.quantity * divisor;
    if (!Number.isFinite(perUnit)) throw new RefusedInput('The cost per unit falls outside the numeric range of this screen');
    quote.position = positionOf(perUnit, span, intervals);
  }
  return {
    ...element,
    ...(quote ? { quote } : {}),
    status: RANGE,
    range: { ...span, unit: element.rate_unit, money_year: TARGET_YEAR, n_rows: rows.length, n_sources: sources,
      source_years: distinctYears(rows.map(r => r.source_year)), source_money_years: distinctYears(rows.map(r => r.money_year)) },
    scaled_range: scaled(span, element.quantity, divisor),
    source_rows: rows,
    ...extra,
  };
}

function rateElement(key, args, reference) {
  const spec = reference.elements[key];
  const element = {
    element: key,
    dataset: 'unit_rates',
    quantity: args.quantities[key],
    rate_unit: `${spec.divisor === 1 ? 'USD_MM' : 'USD'}_${TARGET_YEAR}/${spec.per}`,
    basis: spec.basis,
    selection: spec.selection,
  };
  const quote = quoteOf(args, key, reference.prices);
  const mine = reference.unit_rates.filter(r => r.element === key);
  const held = mine.filter(r => !r.pending);
  const pending = mine.filter(r => r.pending).map(r => r.id);
  const extra = pending.length ? { pending_sources: pending } : {};
  const sources = new Set(held.map(r => r.source_url)).size;
  if (sources < MIN_SOURCES) {
    return withoutRange(element, quote, `${held.length} valued row(s) from ${sources} source(s); ${MIN_SOURCES} independent sources needed`,
      { candidate_rows: held.map(r => r.id), ...extra });
  }
  const rows = held.map(r => {
    const factor = factorFrom(reference.prices, r.money_year);
    const restate = v => (v === null ? null : round4(v * factor));
    return {
      id: r.id,
      source_context: r.source_context,
      region: r.region,
      value_kind: r.value_kind,
      published: { value: r.value, low: r.low, high: r.high, currency: 'USD', unit: spec.selection.unit },
      source_year: r.source_year,
      money_year: r.money_year,
      escalation_factor: factor,
      restated_usd_2026: { value: restate(r.value), low: restate(r.low), high: restate(r.high) },
      scope_note: r.scope_note,
      derivation: r.derivation,
      notes: r.notes,
      ...sourceOf(r),
    };
  });
  const intervals = rows.map(({ restated_usd_2026: v }) => (v.value === null ? [v.low, v.high] : [v.value, v.value]));
  const points = rows.filter(r => r.value_kind === 'point').map(r => r.restated_usd_2026.value);
  return withRange(element, quote, { intervals, points, rows, divisor: spec.divisor, sources }, extra);
}

const NO_TYPE = 'development_type not given; register rows are matched on it';
const registerRows = (args, reference) => reference.register.filter(r => r.development_type === args.development_type);

function capexElement(args, reference) {
  const wells = args.quantities.wells;
  const element = {
    element: 'project_capex',
    dataset: 'sanctioned_register',
    quantity: wells,
    rate_unit: `USD_MM_${TARGET_YEAR}/well`,
    basis: 'Whole-project sanctioned CAPEX divided by the register WELL_COUNT.',
    selection: {
      development_type: args.development_type ?? null,
      capex: 'stated gross, in USD, with its money year; rows whose scope or basis text contains an excluded term are left out',
      excluded_terms: reference.capex_excluded_terms,
    },
  };
  const quote = quoteOf(args, 'project_capex', reference.prices);
  if (args.development_type === undefined) return withoutRange(element, quote, NO_TYPE);
  const matched = registerRows(args, reference);
  const usable = matched.filter(r => r.capex_usable && r.quantities.well_count);
  const extra = { rows_with_capex_left_out: matched.filter(r => r.has_capex).length - usable.length };
  if (usable.length < MIN_SOURCES) {
    return withoutRange(element, quote,
      `${usable.length} register project(s) with gross USD CAPEX, money year and well count; ${MIN_SOURCES} needed`, extra);
  }
  const rows = usable.map(r => {
    const factor = factorFrom(reference.prices, r.money_year);
    return {
      id: r.id,
      region: r.region,
      value: round4(r.capex_usd_mm * factor / r.quantities.well_count),
      published: { capex_usd_mm: r.capex_usd_mm, well_count: r.quantities.well_count, capex_scope: r.capex_scope },
      source_year: r.money_year,
      money_year: r.money_year,
      fid_year: r.fid_year,
      escalation_factor: factor,
      ...sourceOf(r),
    };
  });
  const points = rows.map(r => r.value);
  return withRange(element, quote, { intervals: points.map(v => [v, v]), points, rows, divisor: 1, sources: rows.length }, extra);
}

// No valued operating cost row is held, so no range can be given. The snapshot script stops when one is added.
function opexElement(args, reference) {
  const quote = { ...args.quotes.opex_per_boe, position: null };
  return withoutRange({
    element: 'opex_per_boe',
    dataset: 'field_opex',
    rate_unit: `${quote.currency}/boe (each row in its own money year)`,
    basis: 'Published field, hub or basin operating cost per boe; not restated, because no operating-cost index is held.',
    selection: { unit: 'per_boe', currency: quote.currency, cost_scope: quote.cost_scope, price_basis: 'nominal' },
  }, quote, `0 valued OPEX row(s) from 0 source(s); ${MIN_SOURCES} independent sources needed`, { pending_sources: reference.opex_pending });
}

function quantityCheck(key, args, reference) {
  const column = reference.register_quantities[key];
  const value = args.quantities[key];
  const check = {
    quantity: key, value, dataset: 'sanctioned_register', register_column: column, selection: { development_type: args.development_type ?? null },
  };
  const none = reason => ({ ...check, status: NO_RANGE, reason, range: null, position: null });
  if (args.development_type === undefined) return none(NO_TYPE);
  const held = registerRows(args, reference).filter(r => r.quantities[column] !== undefined);
  if (held.length < MIN_SOURCES) return none(`${held.length} register project(s) state ${column}; ${MIN_SOURCES} needed`);
  const points = held.map(r => r.quantities[column]);
  const intervals = points.map(v => [v, v]);
  const span = spanOf(intervals, points);
  return {
    ...check,
    status: RANGE,
    range: { ...span, n_rows: held.length, money_year: null, source_years: distinctYears(held.map(r => r.money_year)),
      rows_without_source_year: held.filter(r => r.money_year === null).length },
    position: positionOf(value, span, intervals),
    source_rows: held.map(r => ({
      id: r.id, region: r.region, value: r.quantities[column], source_year: r.money_year, money_year: null, fid_year: r.fid_year, ...sourceOf(r),
    })),
  };
}

const recordedText = what => ({
  type: 'string', maxLength: 80, pattern: '\\S',
  description: `${what}, recorded only. It does not select rows. Do not enter a project or company name`,
});
const recordedYear = what => ({ type: 'integer', minimum: 1900, maximum: 2200, description: `Year of the ${what}, recorded only` });
const count = (what, maximum) => ({ type: 'integer', minimum: 0, maximum, description: `Number of ${what} [count]` });
const size = (what, unit, maximum) => ({ type: 'number', minimum: 0, maximum, description: `${what} [${unit}]` });
const quoteSchema = (value, maximum, more = {}) => ({
  type: 'object',
  additionalProperties: false,
  required: ['value', 'currency', 'money_year', ...Object.keys(more)],
  properties: {
    value: { type: 'number', exclusiveMinimum: 0, maximum, description: value },
    currency: { type: 'string', maxLength: 3, pattern: '^[A-Z]{3}$', description: 'ISO 4217 code. Only a USD quote is compared; no exchange rate is applied' },
    money_year: {
      type: 'integer', minimum: FIRST_YEAR, maximum: TARGET_YEAR,
      description: `Money year of the quote, ${FIRST_YEAR} to ${TARGET_YEAR}, the years of the price indices`,
    },
    ...more,
  },
});
const MILLIONS = 'Quoted cost of the whole element in millions of the currency [millions of the currency], not in units or thousands. 250,000,000 USD is 250';

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: [],
  properties: {
    development_type: { enum: DEVELOPMENT_TYPES, description: 'Type of development. Project CAPEX and quantity ranges are matched on it, and are not given without it' },
    region: recordedText('Region'),
    host_type: recordedText('Host type'),
    water_depth_m: size('Water depth, recorded only. It does not select rows', 'm', 11000),
    fid_year: recordedYear('final investment decision'),
    award_year: recordedYear('contract award'),
    quantities: {
      type: 'object',
      additionalProperties: false,
      description: 'Quantities of the scope',
      properties: {
        wells: count('wells', 500),
        trees: count('subsea trees', 500),
        manifolds: count('manifolds', 100),
        risers: count('risers', 200),
        surf_km: size('SURF flowline length', 'km', 1000),
        umbilical_km: size('Control umbilical length', 'km', 1000),
        tieback_km: size('Tieback distance to the host', 'km', 1000),
        host_tonnes: size('Host hull and topsides weight in tonnes', 't', 1000000),
      },
    },
    quotes: {
      type: 'object',
      additionalProperties: false,
      description: 'Quoted costs. Each needs the matching quantity, and project_capex needs wells',
      properties: {
        ...Object.fromEntries(['project_capex', ...RATE_ELEMENTS].map(key => [key, quoteSchema(MILLIONS, 100000)])),
        opex_per_boe: quoteSchema('Quoted operating cost per barrel of oil equivalent, in units of the currency per boe [currency per boe], not in millions', 1000, {
          cost_scope: { enum: OPEX_SCOPES, description: 'What the operating cost covers' },
        }),
      },
    },
  },
};

function crossCheck({ quantities = {}, quotes = {} }) {
  if (!Object.keys(quantities).length && !Object.keys(quotes).length) return 'quantities and quotes: at least one quantity or quote is required. Give a quantity, for example quantities.surf_km, or a quote';
  for (const key of Object.keys(quotes)) {
    const needed = key === 'project_capex' ? 'wells' : key;
    if (key !== 'opex_per_boe' && !quantities[needed]) return `quotes.${key} needs quantities.${needed} above 0`;
  }
  return null;
}

function compute(args) {
  const reference = loadReference();
  const { quantities = {}, quotes = {} } = args;
  const elements = RATE_ELEMENTS.filter(key => quantities[key]).map(key => rateElement(key, args, reference));
  if (quantities.wells !== undefined) elements.push(capexElement(args, reference));
  if (quotes.opex_per_boe) elements.push(opexElement(args, reference));
  const checks = Object.keys(reference.register_quantities).filter(key => quantities[key] !== undefined)
    .map(key => quantityCheck(key, args, reference));

  const names = (list, key, status) => list.filter(x => x.status === status).map(x => x[key]);
  const { about, prices } = reference;
  const restated = elements.some(e => e.status === RANGE || (e.quote && e.quote.escalation_factor));
  const warnings = [
    ...elements.filter(e => e.status === NO_RANGE).map(e => `No reference range for ${e.element}: ${e.reason}. No value is estimated.`),
    ...checks.filter(c => c.status === NO_RANGE).map(c => `No reference range for the quantity ${c.quantity}: ${c.reason}. No value is estimated.`),
    ...elements.filter(e => e.quote && e.quote.not_compared).map(e => `The ${e.element} quote is not compared: ${e.quote.not_compared}.`),
    ...(restated ? [`The ${TARGET_YEAR} index values are part-year means and provisional. They affect every figure restated to ${TARGET_YEAR}.`] : []),
  ];
  return {
    result: {
      money_basis: {
        currency: 'USD',
        money_year: TARGET_YEAR,
        index_path: `0.5*index_ppi_machinery[money_year:${TARGET_YEAR}]+0.5*index_ppi_drilling[money_year:${TARGET_YEAR}]`,
      },
      summary: {
        with_range: names(elements, 'element', RANGE),
        no_reference_range: names(elements, 'element', NO_RANGE),
        quantities_with_range: names(checks, 'quantity', RANGE),
        quantities_without_range: names(checks, 'quantity', NO_RANGE),
      },
      elements,
      quantity_checks: checks,
      source: {
        worldenergydata_commit: about.worldenergydata_commit,
        tables: about.tables.map(({ table, files, licence, licence_note }) => (
          { table, addresses: files.map(f => f.address), licence, licence_note })),
        price_indices: prices.description.series.map(({ series_id, title, publisher, url, retrieval_dates }) => (
          { series_id, title, publisher, url, retrieval_dates })),
      },
    },
    method: 'Each published figure is restated from its own money year to USD 2026 with two BLS producer price indices in equal weights. The range runs '
      + 'from the lowest to the highest published value or bound. It needs rows from at least two independent sources: two source pages for a unit rate, '
      + 'two projects for the register. P10, P50 and P90 are given only for five or more point values, by inclusive linear interpolation. '
      + 'A quote is restated the same way, divided by the quantity and placed against the range. The position is a comparison, not an acceptance.',
    references: [
      'worldenergydata cost reference tables: unit rates, sanctioned-project register 2016-2026 and field OPEX. The title, address, year and money year of each figure are in its source row',
      ...prices.description.series.map(s => `${s.publisher}, ${s.title}, ${s.url}`),
    ],
    citations: [{
      code_id: 'worldenergydata', publisher: 'worldenergydata', revision: about.worldenergydata_commit,
      section: 'cost.scope_crosscheck.cross_check',
      note: 'Comparison with published figures. No cost standard or estimate class is claimed.',
    }],
    assumptions: [
      'Project CAPEX and quantity ranges use every register project with the same development_type. Region, water depth, host type and years are recorded and select nothing.',
      'The element ranges overlap and must not be added: a SURF rate per km carries risers and umbilicals, and a tree rate carries manifolds and controls.',
      'source_year is the year a figure refers to. In the register it is the year of the cost statement, and null where the source states no cost. A count or a length has no money year.',
      'The equal weights of the two price indices are a method assumption, not measured cost shares.',
    ],
    validity_range: [
      'Order-of-magnitude comparison with a small set of published awards and sanctioned projects. It is not a cost estimate or a check of a bid.',
      'A published range or one-sided bound is kept as such and never reduced to a midpoint. A missing range is stated, never estimated.',
      `USD only, money years ${FIRST_YEAR} to ${TARGET_YEAR}. No exchange rate and no regional adjustment.`,
      'The reuse terms of the cited sources are not recorded. Each row gives the figure and its address, not the source text.',
    ],
    warnings,
  };
}

// Unit checks. The quantities and quotes are nested, so each check reads its own value.
const usd = (args, key) => {
  const quote = (args.quotes || {})[key];
  return quote && quote.currency === 'USD' ? quote.value : undefined;
};
const quantityRange = (key, rest) => ({ field: `quantities.${key}`, value: args => (args.quantities || {})[key], ...rest });
const quoteRange = (key, rest) => ({ field: `quotes.${key}.value`, value: args => usd(args, key), ...rest });
const LENGTH = {
  unit: 'km', low: 0.1, high: 300,
  basis: 'the longest SURF length or tieback in the register is 150 km',
  hint: 'A length in m must be divided by 1000.',
};
const MILLION_HINT = 'An amount in USD must be divided by 1,000,000 and in thousands by 1000. An amount in billions must be multiplied by 1000.';
const FAR = 20;

/** A quote far outside every published figure per unit is more often a slip of 1000 than a price. */
const farFromPublished = key => ({
  relation: args => {
    if (usd(args, key) === undefined) return null;
    const { range, quote } = compute(args).result.elements.find(e => e.element === key);
    if (!range) return null;
    const value = quote.position.unit_value;
    const under = range.low !== null && below(value * FAR, range.low);
    if (!under && !(range.high !== null && exceeds(value, range.high * FAR))) return null;
    return `Check the unit of quotes.${key}.value and of its quantity. Read in USD million, the quote is ${value} ${range.unit}, more than ${FAR} times `
      + `${under ? 'below' : 'above'} the published figures of ${range.low} to ${range.high}. That is outside the ordinary range. ${MILLION_HINT}`;
  },
});

const unitChecks = [
  { field: 'water_depth_m', ...WATER_DEPTH },
  ...['surf_km', 'umbilical_km', 'tieback_km'].map(key => quantityRange(key, LENGTH)),
  quantityRange('host_tonnes', {
    unit: 't', low: 200, high: 700000,
    basis: 'a small unmanned topsides weighs some hundred tonnes and the largest floating hosts displace about 600,000 t',
    hint: 'A weight in thousands of tonnes must be multiplied by 1000.',
  }),
  quoteRange('project_capex', {
    unit: 'USD million', low: 5, high: 50000,
    basis: 'sanctioned projects in the register run from 35 to 18,000 USD million', hint: MILLION_HINT,
  }),
  ...RATE_ELEMENTS.map(key => quoteRange(key, {
    unit: 'USD million', low: 0.1, high: 20000,
    basis: 'the largest whole project in the register is 18,000 USD million', hint: MILLION_HINT,
  })),
  quoteRange('opex_per_boe', {
    unit: 'USD/boe', low: 0.5, high: 200,
    basis: 'an operating cost above 200 USD/boe is more than any oil price on record', hint: 'An amount in cents must be divided by 100.',
  }),
  ...['project_capex', ...RATE_ELEMENTS].map(farFromPublished),
  { ordinary: `a USD quote per unit of quantity within ${FAR} times the published figures` },
];

module.exports = {
  name: 'cost_scope_crosscheck',
  title: 'Cost cross-check of a subsea or field-development scope',
  description:
    'Compare the quantities and quoted costs of a subsea or field-development scope with published unit rates and sanctioned projects. '
    + 'Returns the low and high of each range in USD of 2026, with P10, P50 and P90 only where five or more point values exist, every source row with '
    + 'its address, year and money year, and where a quote sits. A range needs two independent sources; otherwise the reply says that there is no '
    + 'reference range and why, never a number. Supply at least one quantity (wells, trees, manifolds and risers as counts, SURF, umbilical and tieback '
    + 'lengths in km, host weight in t), any quotes in millions with their currency and money year, and the development type for the project ranges. '
    + 'Do not add the ranges. Reads tables shipped with the server; nothing is fetched at run time. Do not enter client, project or company names. '
    + 'Screening result only. '
    + 'Show the notice in the result word for word.',
  inputSchema,
  crossCheck,
  compute,
  unitChecks,
  parseReference,
  portedFrom: ['worldenergydata.cost.scope_crosscheck_mcp.mcp_tool', 'worldenergydata.cost.scope_crosscheck.cross_check'],
  portedPackage: 'worldenergydata',
  source: 'mcp-server/tools/cost-scope-crosscheck.js',
  links: {},
  example: {
    development_type: 'subsea_tieback',
    water_depth_m: 1200,
    quantities: { wells: 4, trees: 4, manifolds: 1, surf_km: 30, umbilical_km: 32, tieback_km: 30 },
    quotes: {
      project_capex: { value: 900, currency: 'USD', money_year: 2026 },
      surf_km: { value: 250, currency: 'USD', money_year: 2026 },
      trees: { value: 80, currency: 'USD', money_year: 2025 },
    },
  },
  // Text for the generated tool lists (see mcp-server/catalog.js).
  catalog: {
    instructions: {
      text: 'cost cross-check of a subsea or field-development scope against published figures with their sources',
    },
    label: {
      text: 'cost cross-checks',
      intro: 'compare the quoted costs of a subsea scope with published figures',
    },
    page: {
      summary:
        'Published range of each cost element of a subsea or field-development scope in USD of 2026, with every source row, its year and '
        + 'its money year, and where a quote sits. Elements without two independent sources return no reference range and the reason.',
      basis: 'Published awards and sanctioned projects held by worldenergydata, restated with US Bureau of Labor Statistics producer price indices',
      example:
        'Compare a subsea tieback with 4 wells, 4 trees and 30 km of SURF with published figures. The quotes are 900 million USD for the project and '
        + '250 million USD for the SURF, both in 2026 money. Show the sources.',
    },
  },
};
