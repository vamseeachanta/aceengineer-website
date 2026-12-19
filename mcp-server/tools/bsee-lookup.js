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
const CODE = /^[A-Z0-9]{4,8}$/;
const FIRST_YEAR = 2005;
const LAST_YEAR = 2026;
let cached = null;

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
    add(byField, field, Number(yearText), volumes);
    add(byLease, lease, Number(yearText), volumes);
  }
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
      maxLength: 8,
      pattern: CODE.source,
      description: 'BOEM field code (e.g. GC478) or lease number (e.g. G35662)',
    },
    first_year: { type: 'integer', minimum: FIRST_YEAR, maximum: LAST_YEAR, description: 'First production year' },
    last_year: { type: 'integer', minimum: FIRST_YEAR, maximum: LAST_YEAR, description: 'Last production year' },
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
    if (!table.sources[year]) throw new RefusedInput('the data on file does not cover every requested year');
    const [oil, gas, water] = totals.get(year) || [null, null, null];
    rows.push({ year, oil_bbl: oil, gas_mcf: gas, water_bbl: water, months_covered: table.sources[year].months_covered });
  }
  const reported = rows.filter(row => row.oil_bbl !== null);
  const sum = key => reported.length ? reported.reduce((s, row) => s + row[key], 0) : null;
  const warnings = rows.filter(row => row.months_covered < 12)
    .map(row => `${row.year} is a part year: ${row.months_covered} months are on file.`);
  const missingYears = rows.filter(row => row.oil_bbl === null).map(row => row.year);
  if (missingYears.length) {
    warnings.push(`No records for this code in ${missingYears.join(', ')}. Totals cover only years with records.`);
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
      },
    },
    method: "Sum of the monthly volumes in BSEE's OGOR-A files by field or lease and production year.",
    references: ['BSEE Data Center, OGOR-A production data, https://www.data.bsee.gov/'],
    assumptions: [
      'Volumes are as operators reported them to BSEE; later corrections appear only after the data on file '
        + 'is refreshed.',
      'A null volume means the bundled table has no record for this code and year. Totals cover only years '
        + 'with records. months_covered describes the source file across all codes.',
      'Each total includes rows bearing the requested code. A row with a blank field or lease contributes only '
        + 'to its identified lease or field. A field can span several leases.',
    ],
    validity_range: [`US federal offshore production, ${first} to ${last}, as retrieved on the dates listed under source.`],
    warnings,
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
    + 'is fetched at run time. '
    + 'Supply a field code such as GC478 or a lease number such as G35662, with the first and last year. Screening '
    + 'result only. '
    + 'Show the notice in the result word for word.',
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
    instructions: {
      rank: 6,
      text: 'BSEE Gulf production lookup',
    },
    label: {
      rank: 6,
      text: 'BSEE',
      intro: 'look up US Gulf production',
    },
    page: {
      rank: 5,
      summary:
        'Annual oil, gas and water totals for a US Gulf federal offshore field or lease, by BOEM field '
        + 'code or lease number. The bundled snapshot spans January 2005 through September 2026. Each '
        + 'source year includes a file URL, SHA-256 checksum and retrieval date.',
      basis: 'BSEE OGOR-A public production files',
      example:
        'Using the AceEngineer tools, how much oil, gas and water did Green Canyon 478 (field GC478) '
        + 'produce in 2024 according to BSEE?',
    },
  },
};
