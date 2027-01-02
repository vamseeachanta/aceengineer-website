'use strict';

// Port of worldenergydata.bsee.fieldreserves_loader.mcp_tool (field_reserves, issue #918): BOEM's yearly estimates of
// original, cumulative and remaining oil, gas and BOE of one US Gulf field, looked up by its BOEM field name code.
//
// ../data/bsee_field_reserves.csv.gz holds every row of the BOEM reserve history workbook (one per field and year),
// values unchanged, written by scripts/mcp/build_bsee_field_reserves_snapshot.py with the engine's load_history and
// write_field_reserves_snapshot. ../data/bsee_field_reserves.json pins the packed file and the CSV text by sha256 and
// gives the archive address, its sha256 and the retrieval time. Nothing is downloaded at run time; an altered file raises.

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { same } = require('../limits');
const { validate } = require('../validate');
const { RefusedInput } = require('./common');

const DATA_DIR = path.join(__dirname, '..', 'data');
const HEADER = ['FIELD_NAME_CODE', 'YEAR', 'DISCOVERY_YEAR', 'ORIGINAL_OIL_RESERVES', 'ORIGINAL_GAS_RESERVES', 'ORIGINAL_BOE',
  'CUMULATIVE_OIL', 'CUMULATIVE_GAS', 'CUMULATIVE_BOE', 'REMAINING_OIL_RESERVES', 'REMAINING_GAS_RESERVES', 'REMAINING_BOE',
  'FIELD_CLASS'];
const QUANTITIES = HEADER.slice(3, 12);
// Exact unit definitions: 1 MMbbl = 1e6 bbl, 1 Bcf = 1e6 Mcf.
const PER_MILLION = 1000000;
const MAX_CANDIDATES = 50;
const CODE = /^[A-Z]{2}[0-9]{0,4}[A-Z]?$/;
// The engine's FIELD_NOTES with the coverage of the pinned vintage made explicit.
const NOTES = [
  'BOEM reports estimates as of December 31 of each available year. The 2024 vintage omits 2020 through 2022. as_of_year is the latest year listed for the field.',
  "Source units: oil and BOE in bbl, gas in Mcf (from the workbook's formatted sheet). MMbbl and Bcf values are those divided by 1,000,000.",
  'The reserve history gives no text field name or water depth; field_name is the BOEM field name code.',
];

const sha256 = data => crypto.createHash('sha256').update(data).digest('hex');

/** A number cell as the engine's _num reads it: empty is null, anything else must be a finite number. */
function number(cell, line) {
  if (cell === '') return null;
  const value = Number(cell);
  if (!/^-?\d+(\.\d+)?$/.test(cell) || !Number.isFinite(value)) throw new Error(`invalid number at row ${line} of the BOEM reserve snapshot`);
  return value;
}

function parseSnapshot(packed, about) {
  if (sha256(packed) !== about.gz_sha256) throw new Error('the BOEM reserve snapshot does not match its recorded gz sha256');
  const text = zlib.gunzipSync(packed).toString('utf8');
  if (sha256(Buffer.from(text, 'utf8')) !== about.csv_sha256) throw new Error('the BOEM reserve snapshot does not match its recorded csv sha256');
  const [head, ...lines] = text.trimEnd().split('\n');
  if (head !== HEADER.join(',')) throw new Error('unexpected header in the BOEM reserve snapshot');
  if (lines.length !== about.rows) throw new Error('the BOEM reserve snapshot row count does not match its description');
  const fields = new Map();
  let previous = null;
  lines.forEach((line, i) => {
    const cells = line.split(',');
    if (line.includes('"') || cells.length !== HEADER.length) throw new Error(`invalid row ${i + 2} in the BOEM reserve snapshot`);
    const row = Object.fromEntries(HEADER.map((name, k) => [name, cells[k]]));
    const code = row.FIELD_NAME_CODE;
    const year = number(row.YEAR, i + 2);
    if (!CODE.test(code.toUpperCase()) || !Number.isInteger(year) || !row.FIELD_CLASS) throw new Error(`invalid row ${i + 2} in the BOEM reserve snapshot`);
    // write_field_reserves_snapshot sorts by field and year; one estimate per field and year is required (field_reserves).
    if (previous && (code < previous.code || (code === previous.code && year <= previous.year))) {
      throw new Error(`the BOEM reserve snapshot is not in field and year order at row ${i + 2}`);
    }
    previous = { code, year };
    const record = { code, year, discovery: number(row.DISCOVERY_YEAR, i + 2), field_class: row.FIELD_CLASS };
    for (const name of QUANTITIES) record[name] = number(row[name], i + 2);
    if (!fields.has(code.toUpperCase())) fields.set(code.toUpperCase(), []);
    fields.get(code.toUpperCase()).push(record);
  });
  return { about, fields, codes: [...fields.keys()].sort() };
}

let cached = null;
function loadSnapshot() {
  if (!cached) {
    const about = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'bsee_field_reserves.json'), 'utf8'));
    cached = parseSnapshot(fs.readFileSync(path.join(DATA_DIR, about.csv_file)), about);
  }
  return cached;
}

function ageDays(retrieved, today = new Date()) {
  const day = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
  return Math.round((day - Date.parse(`${retrieved.slice(0, 10)}T00:00:00Z`)) / 86400000);
}

const scaled = value => (value === null ? null : value / PER_MILLION);

function historyRow(r) {
  return {
    year: r.year,
    field_class: r.field_class,
    original_oil_bbl: r.ORIGINAL_OIL_RESERVES,
    original_gas_mcf: r.ORIGINAL_GAS_RESERVES,
    original_boe_bbl: r.ORIGINAL_BOE,
    cumulative_oil_bbl: r.CUMULATIVE_OIL,
    cumulative_gas_mcf: r.CUMULATIVE_GAS,
    cumulative_boe_bbl: r.CUMULATIVE_BOE,
    remaining_oil_bbl: r.REMAINING_OIL_RESERVES,
    remaining_gas_mcf: r.REMAINING_GAS_RESERVES,
    remaining_boe_bbl: r.REMAINING_BOE,
  };
}

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['field'],
  properties: {
    field: {
      type: 'string', maxLength: 12, pattern: '^ *[A-Za-z]{2} ?[0-9]{0,4}[A-Za-z]? *$',
      description: 'BOEM field name code such as MC807; case and spaces ignored. A partial code lists the matching fields',
    },
  },
};

function crossCheck() {
  return null;
}

/** One field code string matching inputSchema. Only parseSnapshot supplies the internal snapshot. */
function compute(args, snapshot = loadSnapshot()) {
  const invalid = validate(inputSchema, args);
  if (invalid) throw new RefusedInput(invalid);
  const { about, fields, codes } = snapshot;
  const code = args.field.replace(/\s+/g, '').toUpperCase();
  const records = fields.get(code);
  if (!records) {
    const matches = codes.filter(c => c.startsWith(code));
    if (!matches.length) {
      throw new RefusedInput(`No field ${code} in the BOEM reserve history (${codes.length} fields, as of December 31, 2024). `
        + 'Check the code: it is usually the area code and block of the discovery, such as MC807');
    }
    const shown = matches.slice(0, MAX_CANDIDATES);
    throw new RefusedInput(`${code} is not one field code; ${matches.length} fields match: ${shown.join(', ')}`
      + `${matches.length > shown.length ? ` (the first ${shown.length})` : ''}. Give one of them as field`);
  }
  const latest = records[records.length - 1];
  const warnings = [];
  // Check each product independently in source units, before scaling the headline.
  for (const r of records) {
    for (const [product, unit, original, cumulative, remaining] of [
      ['oil', 'bbl', r.ORIGINAL_OIL_RESERVES, r.CUMULATIVE_OIL, r.REMAINING_OIL_RESERVES],
      ['gas', 'Mcf', r.ORIGINAL_GAS_RESERVES, r.CUMULATIVE_GAS, r.REMAINING_GAS_RESERVES],
    ]) {
      if (![original, cumulative, remaining].every(Number.isFinite)) continue;
      const balance = original - cumulative;
      if (!same(balance, remaining)) {
        warnings.push(`${r.code} (${r.year}) ${product} reserves do not balance. Original minus cumulative is `
          + `${balance.toLocaleString('en-US')} ${unit}. BOEM reports ${remaining.toLocaleString('en-US')} ${unit} remaining.`);
      }
    }
  }
  const discovery = [...new Set(records.map(r => r.discovery).filter(v => v !== null))].sort((a, b) => a - b);
  const { source } = about;
  const result = {
    query: { field: args.field },
    field_code: latest.code,
    field_name: latest.code,
    discovery_year: discovery.length === 1 ? discovery[0] : discovery,
    field_class: latest.field_class,
    as_of_year: latest.year,
    original_oil_mmbbl: scaled(latest.ORIGINAL_OIL_RESERVES),
    original_gas_bcf: scaled(latest.ORIGINAL_GAS_RESERVES),
    remaining_oil_mmbbl: scaled(latest.REMAINING_OIL_RESERVES),
    remaining_gas_bcf: scaled(latest.REMAINING_GAS_RESERVES),
    history: records.map(historyRow),
    notes: NOTES,
    source,
  };
  // The age is given in validity_range, not in result, so that a result stays the same from day to day.
  const age = ageDays(source.retrieved_utc);
  return {
    result,
    method: 'The rows of this BOEM field name code are read from the pinned snapshot of the BOEM reserve history, in year order. '
      + 'The latest year gives as_of_year and the headline values, which are the source values in bbl and Mcf divided by 1,000,000 '
      + '(MMbbl and Bcf). history gives every available year in source units, with oil, gas and BOE together. '
      + 'For oil and gas, a warning flags any complete row where original minus cumulative differs from remaining. '
      + 'All published values are preserved.',
    references: [
      `BOEM, ${source.dataset}, ${source.address}, member "${source.member}", sheet ${source.sheet} (file dated `
        + `${source.member_modified.slice(0, 10)}, retrieved ${source.retrieved_utc.slice(0, 10)}); terms ${source.terms_url}`,
    ],
    assumptions: [
      'BOEM published these historical estimates in the 2024 vintage. They may differ from earlier publications for the same year.',
      'BOE is as BOEM gives it; the gas-to-oil conversion behind it is BOEM\'s and is not recomputed.',
    ],
    validity_range: [
      `US Gulf (Gulf of America OCS Region) fields in the BOEM reserve history as of December 31, 2024, retrieved `
        + `${source.retrieved_utc.slice(0, 10)}; the snapshot is ${age} days old on the day of this call. Later discoveries and revisions are not on file.`,
      'Fields are named only by the BOEM field name code: the history gives no text name, operator or water depth.',
      'Not a reserves report or an audit for any company; not for navigational use.',
    ],
    warnings,
  };
}

module.exports = {
  name: 'bsee_field_reserves',
  title: 'BOEM original and remaining reserves of a US Gulf field',
  description: 'BOEM historical estimates of original, cumulative and remaining oil (MMbbl), gas (Bcf) and BOE of one US Gulf field, '
    + 'by BOEM field name code, from the 2024 reserve history.',
  inputSchema,
  crossCheck,
  compute,
  loadSnapshot,
  parseSnapshot,
  ageDays,
  portedFrom: ['worldenergydata.bsee.fieldreserves_loader.mcp_tool', 'worldenergydata.bsee.fieldreserves_loader.field_reserves'],
  portedPackage: 'worldenergydata',
  source: 'mcp-server/tools/bsee-field-reserves.js',
  links: {},
  evidence: {
    checked_against: {
      check_kind: 'independent code',
      comparator: 'worldenergydata.bsee.fieldreserves_loader.mcp_tool on the same rows (parity, every value exact), its synthetic '
        + 'fixture (ZZ001 as of 2023: original oil 0.00012 MMbbl, remaining oil 0.0001 MMbbl, remaining gas 0.000448 Bcf), and the '
        + 'BOEM 2024 row of MC807 read from the workbook: original oil 2,102,900,219 bbl, cumulative 1,799,275,551 bbl, remaining '
        + '303,624,668 bbl (original less cumulative).',
    },
    known_limits: [
      'Historical estimates in the 2024 vintage may differ from earlier publications. The snapshot omits 2020 through 2022.',
      'Field name codes only: no text name, operator or water depth.',
      'Oil and gas balance warnings leave the published values unchanged. This is not a company reserves report.',
    ],
  },
  example: { field: 'MC807' },
  catalog: {
    label: { text: 'US Gulf field reserves', intro: 'look up the original and remaining reserves of a US Gulf field' },
    page: {
      summary: 'Original, cumulative and remaining oil, gas and BOE of a US Gulf field by year, from the BOEM reserve history, '
        + 'by BOEM field name code.',
      basis: 'BOEM reserve history for fields, 2024 vintage, pinned snapshot',
      example: 'What are the original and remaining oil and gas reserves of US Gulf field MC807 according to BOEM?',
    },
  },
};
