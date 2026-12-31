'use strict';

// Annual oil, gas and water production of a US Gulf field or lease from BSEE's
// public OGOR-A files. The table in ../data was cut from those files (one zip a
// year, each pinned by sha256 in the .json beside it). Nothing is downloaded at
// run time, and there is no synthetic fallback: a missing or altered table
// raises.
//
// The production table leaves out every lease and field whose records for a year
// total zero. A second table, cut from the same public files at a later date by
// scripts/mcp/build_bsee_zero_records.py, lists those, so that "BSEE has records and
// they are zero" is not reported as "BSEE has no record".

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { SITE, RefusedInput, websiteExample } = require('./common');

const DATA_DIR = path.join(__dirname, '..', 'data');
const CODE = /^[A-Z0-9]{4,8}$/;
const FIRST_YEAR = 2005;
const LAST_YEAR = 2026;
let cached = null;

const DATE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/;

function checkSources(sources) {
  if (!sources || Object.keys(sources).length !== LAST_YEAR - FIRST_YEAR + 1) {
    throw new Error('BSEE source years do not match the lookup range');
  }
  for (let year = FIRST_YEAR; year <= LAST_YEAR; year += 1) {
    const source = sources[year];
    const months = source?.months_covered;
    const retrieved = Date.parse(source?.retrieved_utc);
    if (!Number.isInteger(months) || months < 1 || months > 12
        || source.first_month !== `${year}01` || source.last_month !== `${year}${String(months).padStart(2, '0')}`
        || typeof source.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(source.sha256)
        || source.file !== `ogora${year === LAST_YEAR ? '' : year}delimit.zip`
        || source.source_url !== `https://www.data.bsee.gov/Production/Files/${source.file}`
        || !Number.isFinite(retrieved)
        || new Date(retrieved).toISOString().replace('.000Z', 'Z') !== source.retrieved_utc) {
      throw new Error('incomplete or inconsistent BSEE source metadata');
    }
  }
}

/** Monthly records that total zero, by code and year, for groups that are absent from the production table. */
function loadZeroRecords(sources, production) {
  const description = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'bsee_zero_production.json'), 'utf8'));
  const text = fs.readFileSync(path.join(DATA_DIR, 'bsee_zero_production.csv'), 'utf8').replace(/\r\n/g, '\n');
  if (crypto.createHash('sha256').update(text, 'utf8').digest('hex') !== description.csv_sha256) {
    throw new Error('the BSEE zero-production table does not match its recorded sha256');
  }
  for (const [year, source] of Object.entries(sources)) {
    const file = description.years[year];
    if (!file || file.file !== source.file || file.source_url !== source.source_url
        || !/^[a-f0-9]{64}$/.test(file.sha256) || !DATE.test(file.retrieved_utc)) {
      throw new Error('incomplete or inconsistent BSEE zero-production metadata');
    }
  }
  const zero = { byField: new Map(), byLease: new Map(), years: description.years };
  const add = (name, code, year, records) => {
    // Other leases of a field, or other fields of a lease, can have volumes in the same year.
    if (!code || production[name].get(code)?.has(year)) return;
    if (!zero[name].has(code)) zero[name].set(code, new Map());
    const years = zero[name].get(code);
    years.set(year, (years.get(year) || 0) + records);
  };
  const [header, ...lines] = text.trimEnd().split('\n');
  if (header !== 'lease,field,year,records' || lines.length !== description.rows) {
    throw new Error('the BSEE zero-production table header or row count does not match the dataset');
  }
  for (const line of lines) {
    const [lease, field, year, records, ...extra] = line.split(',');
    if (extra.length || (!lease && !field) || (lease && !CODE.test(lease)) || (field && !CODE.test(field))
        || !Object.hasOwn(sources, year) || !/^[1-9]\d*$/.test(records)) {
      throw new Error('invalid identifier, year or record count in the BSEE zero-production table');
    }
    if (lease.startsWith('S')) production.stateLeases.push({ lease, field, year: Number(year) });
    add('byField', field, Number(year), Number(records));
    add('byLease', lease, Number(year), Number(records));
  }
  return zero;
}

function loadTable() {
  if (cached) return cached;
  const description = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'bsee_annual_production.json'), 'utf8'));
  const sources = description.years;
  checkSources(sources);
  // Undo a CRLF checkout so the hash holds on every platform.
  const text = fs.readFileSync(path.join(DATA_DIR, 'bsee_annual_production.csv'), 'utf8').replace(/\r\n/g, '\n');
  const digest = crypto.createHash('sha256').update(text, 'utf8').digest('hex');
  if (digest !== description.csv_sha256) throw new Error('the BSEE table does not match its recorded sha256');
  const byField = new Map();
  const byLease = new Map();
  const stateLeases = [];
  const add = (index, code, year, volumes) => {
    if (!code) return;
    if (!index.has(code)) index.set(code, new Map());
    const years = index.get(code);
    const prior = years.get(year) || [0, 0, 0];
    years.set(year, [prior[0] + volumes[0], prior[1] + volumes[1], prior[2] + volumes[2]]);
  };
  const [header, ...lines] = text.trimEnd().split('\n');
  if (header !== 'lease,field,year,oil_bbl,gas_mcf,water_bbl' || lines.length !== description.rows) {
    throw new Error('the BSEE table header or row count does not match the dataset');
  }
  for (const line of lines) {
    const [lease, field, yearText, ...cells] = line.split(',');
    const volumes = cells.map(Number);
    if ((!lease && !field) || (lease && !CODE.test(lease)) || (field && !CODE.test(field))
        || !/^\d{4}$/.test(yearText) || !Object.hasOwn(description.years, yearText)
        || cells.length !== 3 || !cells.every(cell => /^-?\d+$/.test(cell))
        || !volumes.every(Number.isSafeInteger)) {
      throw new Error('invalid identifier, source year or volume in the BSEE table');
    }
    // Assumed: an S prefix marks a state lease. BSEE publishes no prefix rule; tests pin all 25 S identifiers.
    if (lease.startsWith('S')) stateLeases.push({ lease, field, year: Number(yearText) });
    add(byField, field, Number(yearText), volumes);
    add(byLease, lease, Number(yearText), volumes);
  }
  const zero = loadZeroRecords(sources, { byField, byLease, stateLeases });
  cached = { byField, byLease, stateLeases, zero, sources, publisher: description.publisher, licence: description.licence };
  return cached;
}

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['lookup_by', 'code', 'first_year', 'last_year'],
  properties: {
    lookup_by: { enum: ['field', 'lease'] },
    code: {
      type: 'string',
      maxLength: 8,
      pattern: CODE.source,
      description: 'BOEM field or lease',
    },
    first_year: { type: 'integer', minimum: FIRST_YEAR, maximum: LAST_YEAR },
    last_year: { type: 'integer', minimum: FIRST_YEAR, maximum: LAST_YEAR },
  },
};

function crossCheck(args) {
  return args.first_year > args.last_year ? 'first_year must not be after last_year' : null;
}

function compute(args) {
  const table = loadTable();
  const first = FIRST_YEAR;
  const last = LAST_YEAR;
  if (args.first_year < first || args.last_year > last) {
    throw new RefusedInput(`first_year and last_year: the data on file covers ${first} to ${last}. Give years in that range`);
  }
  const index = args.lookup_by === 'field' ? 'byField' : 'byLease';
  const totals = table[index].get(args.code) || new Map();
  const zeros = table.zero[index].get(args.code) || new Map();
  if (!totals.size && !zeros.size) {
    throw new RefusedInput(
      `no BSEE record, with or without production, is on file for this ${args.lookup_by} code from ${first} to ${last}; check the code and lookup_by`,
    );
  }
  const rows = [];
  for (let year = args.first_year; year <= args.last_year; year += 1) {
    if (!table.sources[year]) throw new RefusedInput('the data on file does not cover every requested year');
    const status = totals.has(year) ? 'volumes_reported' : zeros.has(year) ? 'zero_reported' : 'no_record';
    const [oil, gas, water] = totals.get(year) || (zeros.has(year) ? [0, 0, 0] : [null, null, null]);
    rows.push({
      year, oil_bbl: oil, gas_mcf: gas, water_bbl: water, record_status: status, months_covered: table.sources[year].months_covered,
    });
  }
  const reported = rows.filter(row => row.oil_bbl !== null);
  const sum = key => reported.length ? reported.reduce((s, row) => s + row[key], 0) : null;
  const warnings = rows.filter(row => row.months_covered < 12)
    .map(row => `${row.year} is a part year: ${row.months_covered} months are on file.`);
  const states = table.stateLeases.filter(row => row[args.lookup_by] === args.code && row.year >= args.first_year && row.year <= args.last_year);
  if (states.length) {
    warnings.push('OGOR-A records include leases numbered with an S prefix, taken as state leases (assumed; BSEE publishes no prefix rule): '
      + `${[...new Set(states.map(row => row.lease))].sort().join(', ')}. Totals include their reported volumes.`);
  }
  if (args.lookup_by === 'field' && args.code === 'WILD') {
    warnings.push('WILD aggregates records from multiple locations. Use lookup_by="lease" with a lease number for individual production.');
  }
  const retrieved = (sources, year) => sources[year].retrieved_utc.slice(0, 10);
  const zeroYears = rows.filter(row => row.record_status === 'zero_reported').map(row => row.year);
  for (const year of zeroYears) {
    const count = zeros.get(year);
    warnings.push(`BSEE has ${count} monthly ${count === 1 ? 'record' : 'records'} for this code in ${year}, all with zero oil, gas and water `
      + `(file retrieved ${retrieved(table.zero.years, year)}). This is reported zero production, not missing data.`);
  }
  const missingYears = rows.filter(row => row.record_status === 'no_record').map(row => row.year);
  if (missingYears.length) {
    const dates = [...new Set(missingYears.flatMap(year => [retrieved(table.sources, year), retrieved(table.zero.years, year)]))].sort();
    warnings.push(`No record for this code in ${missingYears.join(', ')} in the BSEE files retrieved ${dates.join(' and ')}. `
      + 'Null means no record, not zero production. Totals cover only years with records.');
  }
  return {
    result: {
      lookup_by: args.lookup_by,
      code: args.code,
      annual_production: rows,
      total: { oil_bbl: sum('oil_bbl'), gas_mcf: sum('gas_mcf'), water_bbl: sum('water_bbl') },
      source: {
        publisher: table.publisher,
        licence: table.licence,
        files: rows.map(({ year }) => ({
          year,
          source_url: table.sources[year].source_url,
          retrieved_utc: table.sources[year].retrieved_utc,
          sha256: table.sources[year].sha256,
        })),
        ...(zeroYears.length ? {
          zero_record_files: zeroYears.map(year => ({
            year,
            source_url: table.zero.years[year].source_url,
            retrieved_utc: table.zero.years[year].retrieved_utc,
            sha256: table.zero.years[year].sha256,
          })),
        } : {}),
      },
    },
    method: "Sum of the monthly volumes in BSEE's OGOR-A files by field or lease and production year.",
    references: ['BSEE Data Center, OGOR-A production data, https://www.data.bsee.gov/'],
    citations: [websiteExample('bsee_production_lookup')],
    assumptions: [
      'Volumes are as operators reported them to BSEE; later corrections appear only after the data on file '
        + 'is refreshed.',
      'record_status is volumes_reported, zero_reported (BSEE has records and they total zero) or no_record '
        + '(null volumes). Totals cover only years with records. months_covered describes the source file across all codes.',
      'Each total includes rows bearing the requested code. A row with a blank field or lease contributes only '
        + 'to its identified lease or field. A field can span several leases.',
      'A lease number with an S prefix is taken as a state lease. This is assumed: BSEE defines the lease number only as '
        + 'the number assigned by the agency with jurisdiction and publishes no prefix rule.',
    ],
    validity_range: [`US Gulf production reported in BSEE OGOR-A, ${first} to ${last}, as retrieved on the dates listed under source.`],
    warnings,
  };
}

module.exports = {
  name: 'bsee_production_lookup',
  listTitle: 'BSEE output',
  title: 'BSEE production lookup (US Gulf)',
  description: 'BSEE OGOR-A US Gulf annual oil/water (bbl), gas (Mcf). Last year partial. Distinguish zero from no record.',
  inputSchema,
  crossCheck,
  compute,
  loadTable,
  portedFrom: [],
  source: 'mcp-server/tools/bsee-lookup.js',
  links: { standards_page: `${SITE}/standards/bsee-gom-production-data.html` },
  example: { lookup_by: 'field', code: 'GC478', first_year: 2024, last_year: 2024 },
  // Text for the generated tool lists (see mcp-server/catalog.js).
  catalog: {
    order: 5,
    label: {
      rank: 6,
      text: 'BSEE',
      intro: 'look up US Gulf production',
    },
    page: {
      rank: 5,
      summary:
        'Annual US Gulf oil, gas and water volumes reported in BSEE OGOR-A, including state leases, by field '
        + 'code or lease number. The bundled snapshot spans January 2005 through September 2026. Each '
        + 'source year includes a file URL, SHA-256 checksum and retrieval date.',
      basis: 'BSEE OGOR-A public production files',
      example:
        'Using the AceEngineer tools, how much oil, gas and water did Green Canyon 478 (field GC478) '
        + 'produce in 2024 according to BSEE?',
    },
  },
};
