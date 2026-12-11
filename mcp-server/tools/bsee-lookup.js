'use strict';

// Annual oil, gas and water production of a US Gulf field or lease from BSEE's
// public OGOR-A files. The table in ../data was cut from those files (one zip a
// year, each pinned by sha256 in the .json beside it). Nothing is downloaded at
// run time, and there is no synthetic fallback: a missing or altered table
// raises.

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { SITE, RefusedInput } = require('./common');

const DATA_DIR = path.join(__dirname, '..', 'data');
let cached = null;

function loadTable() {
  if (cached) return cached;
  const description = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'bsee_annual_production.json'), 'utf8'));
  // Undo a CRLF checkout so the hash holds on every platform.
  const text = fs.readFileSync(path.join(DATA_DIR, 'bsee_annual_production.csv'), 'utf8').replace(/\r\n/g, '\n');
  const digest = crypto.createHash('sha256').update(text, 'utf8').digest('hex');
  if (digest !== description.csv_sha256) throw new Error('the BSEE table does not match its recorded sha256');
  const byField = new Map();
  const byLease = new Map();
  const add = (index, code, year, volumes) => {
    if (!code) return;
    if (!index.has(code)) index.set(code, new Map());
    const years = index.get(code);
    const prior = years.get(year) || [0, 0, 0];
    years.set(year, [prior[0] + volumes[0], prior[1] + volumes[1], prior[2] + volumes[2]]);
  };
  const lines = text.split('\n');
  const header = lines[0].split(',');
  const col = name => header.indexOf(name);
  const [iLease, iField, iYear, iOil, iGas, iWater] = ['lease', 'field', 'year', 'oil_bbl', 'gas_mcf', 'water_bbl'].map(col);
  for (let n = 1; n < lines.length; n += 1) {
    if (!lines[n]) continue;
    const cells = lines[n].split(',');
    const year = Number(cells[iYear]);
    const volumes = [Number(cells[iOil]), Number(cells[iGas]), Number(cells[iWater])];
    add(byField, cells[iField], year, volumes);
    add(byLease, cells[iLease], year, volumes);
  }
  const sources = {};
  for (const [year, source] of Object.entries(description.years)) sources[Number(year)] = source;
  cached = { byField, byLease, sources, publisher: description.publisher, licence: description.licence };
  return cached;
}

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['lookup_by', 'code', 'first_year', 'last_year'],
  properties: {
    lookup_by: { enum: ['field', 'lease'], description: 'Kind of code given' },
    code: {
      type: 'string',
      pattern: '^[A-Z0-9]{4,8}$',
      description: 'BOEM field code (e.g. GC478) or lease number (e.g. G35662)',
    },
    first_year: { type: 'integer', minimum: 1947, maximum: 2100, description: 'First production year' },
    last_year: { type: 'integer', minimum: 1947, maximum: 2100, description: 'Last production year' },
  },
};

function crossCheck(args) {
  return args.first_year > args.last_year ? 'first_year must not be after last_year' : null;
}

function compute(args) {
  const table = loadTable();
  const years = Object.keys(table.sources).map(Number);
  const first = Math.min(...years);
  const last = Math.max(...years);
  if (args.first_year < first || args.last_year > last) {
    throw new RefusedInput(`the data on file covers ${first} to ${last}`);
  }
  const totals = (args.lookup_by === 'field' ? table.byField : table.byLease).get(args.code);
  if (!totals) {
    throw new RefusedInput(
      `no production is on file for this ${args.lookup_by} code from ${first} to ${last}; check the code and lookup_by`,
    );
  }
  const rows = [];
  for (let year = args.first_year; year <= args.last_year; year += 1) {
    const [oil, gas, water] = totals.get(year) || [0, 0, 0];
    rows.push({ year, oil_bbl: oil, gas_mcf: gas, water_bbl: water, months_covered: table.sources[year].months_covered });
  }
  const sum = key => rows.reduce((s, row) => s + row[key], 0);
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
      },
    },
    method: "Sum of the monthly volumes in BSEE's OGOR-A files by field or lease and production year.",
    references: ['BSEE Data Center, OGOR-A production data, https://www.data.bsee.gov/'],
    assumptions: [
      'Volumes are as operators reported them to BSEE; later corrections appear only after the data on file '
        + 'is refreshed.',
      'A year with zero volumes means that no production was reported for the code in that year.',
      'A lease total covers only that lease; a field can span several leases.',
    ],
    validity_range: [`US federal offshore production, ${first} to ${last}, as retrieved on the dates listed under source.`],
    warnings: rows.filter(row => row.months_covered < 12)
      .map(row => `${row.year} is a part year: ${row.months_covered} months are on file.`),
  };
}

module.exports = {
  name: 'bsee_production_lookup',
  title: 'BSEE production lookup (US Gulf)',
  description:
    'Look up annual oil (bbl), gas (Mcf) and water (bbl) production of a US Gulf of America (Gulf of Mexico) '
    + 'federal offshore field or lease, by BOEM field code or lease number and year, summed from the BSEE '
    + 'OGOR-A public production files for 2005 onward (the latest year is a part year). Returns the totals '
    + 'with each source file, its sha256 and retrieval date. Reads a table shipped with the server; nothing '
    + 'is fetched at run time. Show the notice in the result word for word.',
  inputSchema,
  crossCheck,
  compute,
  loadTable,
  portedFrom: [],
  source: 'mcp-server/tools/bsee-lookup.js',
  links: { standards_page: `${SITE}/standards/bsee-gom-production-data.html` },
  example: { lookup_by: 'field', code: 'GC478', first_year: 2024, last_year: 2024 },
};
