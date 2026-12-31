'use strict';

// Monthly Cushing WTI spot price and US crude oil first purchase price, as EIA publishes them.
// Port of the worldenergydata snapshot reader worldenergydata.lower_tertiary.wti_prices
// (_load_local_snapshot_prices, get_wti_source_summary). worldenergydata has no reader for the
// first purchase file, so this tool reads that CSV directly. Both tables in ../data are copies of
// the worldenergydata files, pinned by the sha256 in oil_price_history.json. Nothing is
// downloaded at run time, and a missing or altered table raises.

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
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

function loadTables() {
  if (cached) return cached;
  const description = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'oil_price_history.json'), 'utf8'));
  const wtiEntry = description.series.wti_spot_monthly;
  const fpEntry = description.series.us_first_purchase;

  const wti = checked(wtiEntry.csv, wtiEntry);
  if (wti.header !== 'Date,Price') throw new Error('unexpected WTI header');
  const wtiMonthly = new Map();
  for (const line of wti.lines) {
    const [date, value] = line.split(',');
    // The mirror labels each monthly mean with the 15th.
    const m = /^(\d{4}-\d{2})-15$/.exec(date);
    if (!m || wtiMonthly.has(m[1])) throw new Error('invalid or repeated WTI row');
    wtiMonthly.set(m[1], price(value, wtiEntry.csv));
  }

  const fp = checked(fpEntry.csv, fpEntry);
  if (fp.header !== 'frequency,period,usd_per_bbl') throw new Error('unexpected first purchase header');
  const fpTables = { annual: new Map(), monthly: new Map() };
  for (const line of fp.lines) {
    const [frequency, period, value] = line.split(',');
    const table = fpTables[frequency];
    const pattern = frequency === 'annual' ? YEAR : MONTH;
    if (!table || !pattern.test(period) || table.has(period)) throw new Error('invalid or repeated first purchase row');
    table.set(period, price(value, fpEntry.csv));
  }

  cached = {
    wti_spot_monthly: { entry: wtiEntry, tables: { monthly: wtiMonthly } },
    us_first_purchase: { entry: fpEntry, tables: fpTables },
  };
  for (const { tables } of Object.values(cached)) {
    for (const table of Object.values(tables)) assertContiguous(table);
  }
  return cached;
}

// Each table runs without a gap from its first to its last period.
function assertContiguous(table) {
  const keys = [...table.keys()];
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
    + `${side === 'Start' ? 'January' : 'December'} of that year; an annual request takes YYYY only`,
});

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['series', 'start', 'end'],
  properties: {
    series: {
      type: 'string',
      enum: ['wti_spot_monthly', 'us_first_purchase'],
      description: 'wti_spot_monthly: Cushing WTI spot price, monthly mean of daily closes, 1986-01 onward. '
        + 'us_first_purchase: US crude oil first purchase price, annual from 1859 and monthly from 1974-01',
    },
    start: periodField('Start'),
    end: periodField('End'),
    frequency: {
      type: 'string',
      enum: ['monthly', 'annual'],
      description: 'monthly (default) or annual. annual is offered for us_first_purchase only, as EIA publishes it',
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

function compute(args) {
  const series = loadTables()[args.series];
  const frequency = args.frequency || 'monthly';
  const table = series.tables[frequency];
  if (!table) {
    throw new RefusedInput('frequency: wti_spot_monthly is held as monthly values only. EIA\'s annual WTI average is '
      + 'a mean of daily closes, not of months, so it is not derived here. Use frequency monthly');
  }
  const keys = [...table.keys()];
  const first = keys[0];
  const last = keys[keys.length - 1];
  const start = bound('start', args.start, frequency);
  const end = bound('end', args.end, frequency);
  const covered = `${args.series} ${frequency} covers ${first} to ${last}`;
  if (end < start) throw new RefusedInput(`end: ${args.end} is before start ${args.start}. Give an end at or after the start`);
  if (start < first) {
    const hint = args.series === 'us_first_purchase' && frequency === 'monthly' ? ' (monthly values begin in 1974-01; use frequency annual for earlier years)' : '';
    throw new RefusedInput(`start: ${args.start} is outside the file: ${covered}${hint}`);
  }
  if (end > last) throw new RefusedInput(`end: ${args.end} is outside the file: ${covered}`);

  const rows = keys.filter(k => k >= start && k <= end).map(date => ({ date, usd_per_bbl: table.get(date) }));
  const values = rows.map(r => r.usd_per_bbl);
  const mean = values.reduce((s, v) => s + v, 0) / values.length;
  const min = rows.reduce((a, b) => (b.usd_per_bbl < a.usd_per_bbl ? b : a));
  const max = rows.reduce((a, b) => (b.usd_per_bbl > a.usd_per_bbl ? b : a));
  const { entry } = series;
  const lastPeriod = typeof entry.last_period === 'string' ? entry.last_period : entry.last_period[frequency];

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
        licence: 'US Government work, public domain',
        retrieved: entry.retrieved,
        last_period: lastPeriod,
        csv_sha256: entry.csv_sha256,
      },
    },
    method: 'Rows are read from the pinned EIA snapshot without change and filtered to the inclusive range. '
      + 'The mean is the simple mean of the rows; lowest and highest are the rows with the least and greatest price, the earliest on a tie.',
    references: args.series === 'wti_spot_monthly'
      ? [`U.S. Energy Information Administration, Spot Prices for Crude Oil and Petroleum Products (Cushing, OK WTI, monthly), ${entry.url}`,
        'datasets/oil-prices mirror, data/wti-monthly.csv, https://github.com/datasets/oil-prices']
      : [`U.S. Energy Information Administration, bulk file PET.zip, series PET.F000000__3.A and PET.F000000__3.M (U.S. crude oil first purchase price), ${entry.url}`],
    assumptions: [
      'Prices are nominal US dollars per barrel as EIA published them; no inflation adjustment.',
      args.series === 'wti_spot_monthly'
        ? 'A monthly WTI value is EIA\'s unweighted mean of the daily closing spot prices in that month; the mirror\'s day 15 is only a label.'
        : 'First purchase prices are the average price paid at the first sale of domestic crude oil, as EIA publishes them.',
      'The mean is a simple mean of periods, not weighted by volume or by trading days.',
    ],
    validity_range: [
      `${covered}, retrieved ${entry.retrieved}. Ranges outside the file are refused; nothing is extrapolated or forecast.`,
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
  title: 'Oil price history (EIA WTI spot and US first purchase price)',
  description: 'Nominal USD/bbl as EIA publishes it: Cushing WTI monthly from 1986-01, US first purchase annual from 1859 '
    + 'and monthly from 1974-01. Mean, min and max over the range. No forecast, no inflation adjustment.',
  inputSchema,
  crossCheck,
  compute,
  loadTables,
  portedFrom: ['worldenergydata.lower_tertiary.wti_prices._load_local_snapshot_prices'],
  portedPackage: 'worldenergydata',
  source: 'mcp-server/tools/oil-price-history.js',
  links: {},
  evidence: {
    checked_against: {
      check_kind: 'independent code',
      comparator: 'scripts/mcp/build_oil_price_history_golden.py, which reads with Python csv the worldenergydata files data/wti-monthly.csv and data/modules/oil_price/us_crude_oil_first_purchase_price.csv '
        + '(issue 922 golden cases): WTI 2020-03 = 29.21 USD/bbl; WTI mean 2015-01 to 2020-12 = 50.644 USD/bbl over 72 months; '
        + 'first purchase 1859 = 16.00 USD/bbl. The WTI file was checked against the EIA bulk series PET.RWTC.M retrieved 2026-12-18.',
    },
    known_limits: [
      'Nominal dollars; no inflation adjustment and no forecast.',
      'WTI is held monthly only; EIA\'s annual WTI average (a mean of daily closes) is not derived from months, so annual WTI is refused.',
      'The snapshot ends at the last period retrieved; later EIA periods and revisions are not on file.',
      'Simple mean of periods, not volume-weighted.',
    ],
  },
  example: { series: 'wti_spot_monthly', start: '2015-01', end: '2020-12' },
  catalog: {
    order: 20,
    label: {
      rank: 20,
      text: 'oil price history',
      intro: 'look up the WTI or US first purchase oil price over a period',
    },
    page: {
      rank: 20,
      summary:
        'Monthly Cushing WTI spot price from 1986 and the US crude oil first purchase price (annual from 1859, monthly from 1974), '
        + 'as EIA publishes them, with the mean, lowest and highest value over the range. Nominal dollars, no forecast.',
      basis: 'US Energy Information Administration price series, pinned snapshot',
      example: 'What was the average monthly WTI spot price from January 2015 to December 2020?',
    },
  },
};
