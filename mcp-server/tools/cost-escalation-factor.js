'use strict';

// Port of worldenergydata.cost.escalation_mcp.mcp_tool. Restates a USD amount between
// money years with two public BLS producer price indices. The table in ../data holds only
// those two series and is pinned by the sha256 in the .json beside it. Nothing is
// downloaded at run time, and a missing or altered table raises.

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { RefusedInput } = require('./common');

const DATA_DIR = path.join(__dirname, '..', 'data');
const MACHINERY = 'index_ppi_machinery';
const DRILLING = 'index_ppi_drilling';
const FIRST_YEAR = 1998;
const LAST_YEAR = 2026;
const REFERENCE_YEAR = 2026;
let cached = null;

// One CSV record per line; quoted fields may hold commas and doubled quotes.
function cells(line) {
  return [...line.matchAll(/(?:^|,)(?:"((?:[^"]|"")*)"|([^,]*))/g)]
    .map(m => (m[1] === undefined ? m[2] : m[1].replace(/""/g, '"')));
}

function parseTable(text, description) {
  if (crypto.createHash('sha256').update(text, 'utf8').digest('hex') !== description.csv_sha256) {
    throw new Error('the price index table does not match its recorded sha256');
  }
  const [header, ...lines] = text.trimEnd().split('\n').map(cells);
  const index = new Map();
  const provisional = new Set();
  for (const line of lines) {
    const row = Object.fromEntries(header.map((name, i) => [name, line[i]]));
    const year = Number(row.YEAR);
    const value = Number(row.VALUE);
    const key = `${row.COMPONENT}:${year}`;
    if (line.length !== header.length || ![MACHINERY, DRILLING].includes(row.COMPONENT)
        || !(value > 0) || !Number.isFinite(value) || index.has(key)) {
      throw new Error('invalid or repeated row in the price index table');
    }
    index.set(key, value);
    if (row.NOTES.includes('PARTIAL YEAR')) provisional.add(year);
  }
  for (let year = FIRST_YEAR; year <= LAST_YEAR; year += 1) {
    for (const component of [MACHINERY, DRILLING]) {
      if (!index.has(`${component}:${year}`)) throw new Error('the price index table does not cover every year');
    }
  }
  if (index.size !== description.rows) throw new Error('the price index table row count does not match');
  return { index, provisional, description };
}

function loadTable() {
  if (!cached) {
    const read = name => fs.readFileSync(path.join(DATA_DIR, name), 'utf8');
    // Undo a CRLF checkout so the hash holds on every platform.
    cached = parseTable(
      read('cost_escalation_ppi_snapshot.csv').replace(/\r\n/g, '\n'),
      JSON.parse(read('cost_escalation_ppi_snapshot.json')),
    );
  }
  return cached;
}

const yearField = {
  type: 'integer',
  minimum: FIRST_YEAR,
  maximum: LAST_YEAR,
};

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['amount_usd', 'base_year', 'target_year'],
  properties: {
    amount_usd: { type: 'number', minimum: 0, maximum: 1e12, description: 'In whole US dollars, not cents, thousands or millions [USD]' },
    base_year: yearField,
    target_year: yearField,
  },
};

function crossCheck() {
  return null;
}

function compute(args) {
  const { index, provisional, description } = loadTable();
  const { base_year: base, target_year: target } = args;
  const at = (component, year) => index.get(`${component}:${year}`);
  const growth = (component, year) => at(component, REFERENCE_YEAR) / at(component, year);
  const toReference = year => 0.5 * growth(MACHINERY, year) + 0.5 * growth(DRILLING, year);
  const factor = base === target ? 1 : toReference(base) / toReference(target);
  const amount = args.amount_usd * factor;
  if (!Number.isFinite(factor) || !Number.isFinite(amount)) {
    throw new RefusedInput(`base_year and target_year: the price indices on file cover ${FIRST_YEAR} to ${LAST_YEAR}. Give years in that range`);
  }
  const years = [...new Set([base, target, REFERENCE_YEAR])].sort((a, b) => a - b);
  const provisionalYears = years.filter(year => provisional.has(year));
  const leg = year => `(0.5*${MACHINERY}[${year}:${REFERENCE_YEAR}]+0.5*${DRILLING}[${year}:${REFERENCE_YEAR}])`;
  return {
    result: {
      factor,
      amount_usd: amount,
      amount_money_year: target,
      reference_year: REFERENCE_YEAR,
      index_path: base === target ? 'identity (base_year == target_year)' : `${leg(base)} / ${leg(target)}`,
      index_points: [DRILLING, MACHINERY].flatMap(component => (
        years.map(year => ({ component, year, value: at(component, year) })))),
      provisional_years: provisionalYears,
      source: {
        licence: description.licence,
        csv_sha256: description.csv_sha256,
        series: description.series.map(({ component, series_id, title, publisher, url, retrieval_dates }) => (
          { component, series_id, title, publisher, url, retrieval_dates })),
      },
    },
    method: `Factor = F(base year) / F(target year), where F is the price growth from that year to ${REFERENCE_YEAR}: half the growth of `
      + 'the oil and gas field machinery index plus half the growth of the drilling index. Restated amount = amount × factor. '
      + `Both years are measured against ${REFERENCE_YEAR}, so the factor from A to B is the reciprocal of the factor from B to A.`,
    references: description.series.map(s => `${s.publisher}, ${s.title}, ${s.url}`),
    assumptions: [
      'The equal weights of the two indices are a method assumption, not measured cost shares.',
      'Each index value is the mean of the monthly values published for that year.',
    ],
    validity_range: [
      `US producer prices, money years ${FIRST_YEAR} to ${LAST_YEAR}. No value is extrapolated.`,
      'USD only. No currency conversion, and no regional, contract or project-specific escalation.',
      'Tool limits are 0 to 1e12 USD.',
    ],
    warnings: base === target ? [] : provisionalYears.map(year => (
      `The ${year} index values are part-year means and provisional. They affect the factor between any two different years.`)),
  };
}

// A cost has no ordinary size, so this tool words its own line for unit-check.js.
const comparison = args => 'Compare this value with the source: amount_usd read as '
  + `${args.amount_usd.toLocaleString('en-US', { maximumFractionDigits: 2 })} whole US dollars. A cost has no physical limit, `
  + 'so the tool cannot detect an amount entered in cents, thousands or millions.';

module.exports = {
  comparison,
  name: 'cost_escalation_factor',
  title: 'Cost escalation factor (BLS oil and gas producer prices)',
  description: 'USD, equal BLS oilfield machinery and drilling PPIs. 2026 partial and provisional. No unit detection.',
  inputSchema,
  crossCheck,
  compute,
  parseTable,
  portedFrom: ['worldenergydata.cost.escalation_mcp.mcp_tool'],
  portedPackage: 'worldenergydata',
  source: 'mcp-server/tools/cost-escalation-factor.js',
  links: {},
  evidence: {
    checked_against: {
      check_kind: 'hand calculation only',
      comparator: 'The first golden case worked by hand in its review basis and again in this batch from the BLS index values on file (FRED PCU333132333132 and PCU213111213111): '
        + 'F(2010) = 0.5 x 336.447 / 247.05 + 0.5 x 400.1825 / 325.9333 = 1.29483, F(2020) = 0.5 x 336.447 / 269.5417 + 0.5 x 400.1825 / 313.95 = 1.26144, '
        + 'factor 1.29483 / 1.26144 = 1.02647. The same case equals the worldenergydata MCP fixture of this tool (2ab4d36e). '
        + 'No published escalation example is pinned.',
    },
    known_limits: [
      'Two US producer price indices, equally weighted (oil and gas field machinery, drilling oil and gas wells); the cost mix of a real scope can move differently.',
      'Annual means of monthly values; a year marked partial is provisional and can change when BLS publishes the rest of the year.',
      'US dollars and US prices only: no exchange rate, no regional factor and no labour or steel index.',
      'Years 1998 to 2026 only; other years are refused.',
    ],
  },
  example: { amount_usd: 1000000, base_year: 2010, target_year: 2020 },
  // Text for the generated tool lists (see mcp-server/catalog.js).
  catalog: {
    order: 19,
    label: {
      rank: 19,
      text: 'cost escalation',
      intro: 'restate a cost in the money of another year',
    },
    page: {
      rank: 19,
      summary:
        'USD amount restated from one money year to another, 1998 to 2026, with the factor and every '
        + 'index value used. The 2026 index values are part-year and provisional. No currency conversion.',
      basis: 'US Bureau of Labor Statistics producer price indices, oil and gas machinery and drilling',
      example:
        'What is 1,000,000 USD of 2010 worth in 2020 money, using the public oil and gas producer '
        + 'price indices?',
    },
  },
};
