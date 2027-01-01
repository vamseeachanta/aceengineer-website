'use strict';

// The EIA first purchase series is a pinned worldenergydata CSV. There is no
// first purchase engine reader. EIA identifies the separate WTI series as
// Thomson Reuters material, so this snapshot excludes it.

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { validate } = require('../validate');
const { RefusedInput } = require('./common');

const DATA_DIR = path.join(__dirname, '..', 'data');
const TERMS = 'https://www.eia.gov/about/copyrights_reuse.php';
const MONTH = /^(\d{4})-(0[1-9]|1[0-2])$/;
const YEAR = /^\d{4}$/;
let cached = null;

const sha256 = text => crypto.createHash('sha256').update(text, 'utf8').digest('hex');

function checked(name, entry) {
  // Undo a CRLF checkout so the hash holds on every platform.
  const text = fs.readFileSync(path.join(DATA_DIR, name), 'utf8').replace(/\r\n/g, '\n');
  if (sha256(text) !== entry.csv_sha256) throw new Error(`${name} does not match its recorded sha256`);
  const [header, ...lines] = text.trimEnd().split('\n');
  if (lines.length !== entry.rows) throw new Error(`${name} row count does not match`);
  return { header, lines };
}

function price(text, name) {
  const value = Number(text);
  if (!(value > 0) || !Number.isFinite(value) || !/^\d+(\.\d+)?$/.test(text)) throw new Error(`invalid price in ${name}`);
  return value;
}

// No arguments. Both frequencies must match the pinned file and period bounds.
function loadTables() {
  if (cached) return cached;
  const description = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'oil_price_history.json'), 'utf8'));
  const entry = description.series.us_first_purchase;
  const { header, lines } = checked(entry.csv, entry);
  if (header !== 'frequency,period,usd_per_bbl') throw new Error('unexpected first purchase header');
  const tables = { annual: new Map(), monthly: new Map() };
  for (const line of lines) {
    const [frequency, period, value, ...extra] = line.split(',');
    const pattern = frequency === 'annual' ? YEAR : MONTH;
    if (extra.length || !Object.hasOwn(tables, frequency) || !pattern.test(period) || tables[frequency].has(period)) {
      throw new Error('invalid or repeated first purchase row');
    }
    tables[frequency].set(period, price(value, entry.csv));
  }

  for (const [frequency, table] of Object.entries(tables)) {
    const keys = [...table.keys()];
    assertContiguous(keys);
    if (!keys.length || keys[0] !== entry.first_period[frequency] || keys.at(-1) !== entry.last_period[frequency]) {
      throw new Error(`incomplete ${frequency} first purchase table`);
    }
  }
  cached = { us_first_purchase: { entry, tables } };
  return cached;
}

// Ordered keys of one table, checked as YYYY or YYYY-MM in loadTables.
function assertContiguous(keys) {
  for (let i = 1; i < keys.length; i += 1) {
    if (nextPeriod(keys[i - 1]) !== keys[i]) throw new Error(`price table has a gap after ${keys[i - 1]}`);
  }
}

function nextPeriod(period) {
  if (YEAR.test(period)) return String(Number(period) + 1);
  const [, y, m] = MONTH.exec(period);
  return Number(m) === 12 ? `${Number(y) + 1}-01` : `${y}-${String(Number(m) + 1).padStart(2, '0')}`;
}

const periodField = side => ({
  type: 'string',
  maxLength: 7,
  pattern: '^\\d{4}(-(0[1-9]|1[0-2]))?$',
  description: `${side} of the range, inclusive: YYYY-MM for a month, or YYYY. For a monthly request a year means `
    + `${side === 'Start' ? 'January' : 'December'} of that year. Annual requests take YYYY only`,
});

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['series', 'start', 'end'],
  properties: {
    series: {
      type: 'string',
      enum: ['us_first_purchase'],
      description: 'US crude oil first purchase price, annual from 1859 and monthly from 1974-01',
    },
    start: periodField('Start'),
    end: periodField('End'),
    frequency: {
      type: 'string',
      enum: ['monthly', 'annual'],
      description: 'monthly (default) or annual',
    },
  },
};

function bound(field, text, frequency) {
  if (frequency === 'annual') {
    if (!YEAR.test(text)) throw new RefusedInput(`${field}: an annual request takes a year as YYYY, got ${JSON.stringify(text)}`);
    return text;
  }
  if (YEAR.test(text)) return `${text}-${field === 'start' ? '01' : '12'}`;
  return text;
}

// The server and direct callers accept only the strings in inputSchema:
// us_first_purchase, inclusive YYYY or YYYY-MM bounds, and optional monthly
// or annual frequency. Annual bounds must be years. Never clip a range.
function compute(args) {
  const problem = validate(inputSchema, args);
  if (problem) throw new RefusedInput(problem);
  const { entry, tables } = loadTables()[args.series];
  const frequency = args.frequency ?? 'monthly';
  const table = tables[frequency];
  const keys = [...table.keys()];
  const first = keys[0];
  const last = keys[keys.length - 1];
  const start = bound('start', args.start, frequency);
  const end = bound('end', args.end, frequency);
  const covered = `${args.series} ${frequency} covers ${first} to ${last}`;
  if (end < start) throw new RefusedInput(`end: ${args.end} is before start ${args.start}. ${covered}. Give an end at or after the start`);
  if (start < first) {
    const hint = frequency === 'monthly' ? ' (monthly values begin in 1974-01; use frequency annual for earlier years)' : '';
    throw new RefusedInput(`start: ${args.start} is outside the file: ${covered}${hint}`);
  }
  if (end > last) throw new RefusedInput(`end: ${args.end} is outside the file: ${covered}`);

  const rows = keys.filter(k => k >= start && k <= end).map(date => ({ date, usd_per_bbl: table.get(date) }));
  const values = rows.map(r => r.usd_per_bbl);
  const mean = values.reduce((s, v) => s + v, 0) / values.length;
  const min = rows.reduce((a, b) => (b.usd_per_bbl < a.usd_per_bbl ? b : a));
  const max = rows.reduce((a, b) => (b.usd_per_bbl > a.usd_per_bbl ? b : a));

  const warnings = [];
  if (end === last) {
    warnings.push(`The range ends at the last period on file (${last}), retrieved ${entry.retrieved}. EIA may have published later `
      + 'periods or revised recent ones since then.');
  }
  return {
    result: {
      series: args.series,
      frequency,
      unit: 'USD per barrel, nominal',
      start,
      end,
      prices: rows,
      n_periods: rows.length,
      mean_usd_per_bbl: mean,
      lowest: min,
      highest: max,
      source: {
        publisher: entry.publisher,
        title: entry.title,
        url: entry.url,
        terms: TERMS,
        licence: entry.licence,
        retrieved: entry.retrieved,
        last_period: last,
        csv_sha256: entry.csv_sha256,
      },
    },
    method: 'Rows are read from the pinned EIA snapshot without change and filtered to the inclusive range. '
      + 'The mean is the simple mean of the rows. Lowest and highest are the rows with the least and greatest price, the earliest on a tie.',
    references: ['U.S. Energy Information Administration, bulk file PET.zip, series PET.F000000__3.A and '
      + `PET.F000000__3.M (U.S. crude oil first purchase price), ${entry.url}`],
    assumptions: [
      'Prices are nominal US dollars per barrel as EIA published them. No inflation adjustment.',
      'First purchase prices are the average price paid at the first sale of domestic crude oil, as EIA publishes them.',
      'The mean gives each period equal weight.',
    ],
    validity_range: [
      `${covered}, retrieved ${entry.retrieved}. No extrapolation or forecast.`,
      'EIA may revise recent periods after the retrieval date.',
    ],
    warnings,
  };
}

function crossCheck() {
  return null;
}

module.exports = {
  name: 'oil_price_history',
  title: 'Oil price history (EIA US first purchase price)',
  description: 'Nominal USD/bbl as EIA publishes it, with the mean, lowest and highest over the range. No forecast, no inflation adjustment.',
  inputSchema,
  crossCheck,
  compute,
  loadTables,
  portedFrom: [],
  source: 'mcp-server/tools/oil-price-history.js',
  links: {},
  evidence: {
    checked_against: {
      check_kind: 'independent code',
      comparator: 'scripts/mcp/build_oil_price_history_golden.py reads the worldenergydata first purchase CSV independently. '
        + 'The 1859 price is 16.00 USD/bbl. The January to June 1974 mean is 41.08 / 6, or 6.85 USD/bbl to the nearest cent.',
    },
    known_limits: [
      'Nominal dollars. No inflation adjustment or forecast.',
      'Only US crude oil first purchase prices are available.',
      'EIA can revise prices or publish later periods after the retrieval date.',
      'Each period has equal weight in the mean.',
    ],
  },
  example: { series: 'us_first_purchase', start: '1974-01', end: '1974-06' },
  catalog: {
    order: 20,
    label: {
      rank: 20,
      text: 'oil price history',
      intro: 'look up US crude oil first purchase prices over a period',
    },
    page: {
      rank: 20,
      summary:
        'US crude oil first purchase prices (annual from 1859, monthly from 1974), '
        + 'as EIA publishes them, with the mean, lowest and highest value over the range. Nominal dollars, no forecast.',
      basis: 'US Energy Information Administration price series, pinned snapshot',
      example: 'What was the average US crude oil first purchase price from January to June 1974?',
    },
  },
};
