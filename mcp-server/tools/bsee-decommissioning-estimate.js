'use strict';

// Port of worldenergydata.decommissioning.abex_lookup.lookup and mcp_tool (bsee_decommissioning_estimate, issue #919):
// BSEE's own P50, P70 and P90 decommissioning cost estimates of one US Gulf deepwater lease, or of every lease on a
// BOEM field code, by asset class and scope. These are BSEE's published estimates: nothing is computed, escalated,
// allocated or summed.
//
// ../data/bsee_decommissioning_estimate.csv.gz holds the Gulf rows of the curated BSEE table of worldenergydata, the
// columns the lookup reads, values unchanged, written by scripts/mcp/build_bsee_decommissioning_snapshot.py with the
// engine's load_abex_observations. ../data/bsee_decommissioning_estimate.json pins the packed file and the CSV text
// by sha256 and gives the archive address, its sha256 and the retrieval date. Nothing is downloaded at run time.

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { RefusedInput } = require('./common');

const DATA_DIR = path.join(__dirname, '..', 'data');
const HEADER = ['ASSET_OR_LEASE', 'FIELD', 'ASSET_CLASS', 'SCOPE', 'WATER_DEPTH_M', 'ASSET_COUNT', 'STRUCTURE_TYPE',
  'PIPELINE_KM', 'ESTIMATE_USD_MM', 'DETERMINISTIC_USD_MM', 'PERCENTILE', 'TABLE_REFERENCE'];
// The engine's lists (abex_lookup.ASSET_CLASSES, SCOPES, PERCENTILES); their order is the order of the answer.
const ASSET_CLASSES = ['platform', 'well', 'pipeline', 'floating host'];
const SCOPES = ['installed', 'proposed', 'site clearance'];
const PERCENTILES = ['P50', 'P70', 'P90'];
// ABEX.md, Monthly refresh: the table is stale more than 45 days after retrieval.
const STALE_AFTER_DAYS = 45;
const LEASE = /^ *[Gg]? ?0*([0-9]{1,5}) *$/;
const FIELD = /^ *([A-Za-z]{2}) ?([0-9]{1,4}[A-Za-z]?) *$/;
// The engine's NOTES (worldenergydata.decommissioning.abex_lookup).
const NOTES = [
  "BSEE's own P50, P70 and P90 decommissioning cost estimates per lease, asset class and scope, in USD million: "
    + 'the selected distribution column plus DTR_COST (the deterministic part), divided by one million (ABEX.md).',
  'BSEE does not disclose the price basis or year; no escalation is applied and none may be added.',
  'Deterministic-only costs repeat across the three bands.',
  'An estimate at or below USD 1 per counted item is treated as unpriced and its group is left out of the table.',
  'Water depth is BSEE\'s maximum block depth in metres, not the depth of the asset.',
  'Deepwater leases only (block depth greater than 1,000 ft, 304.8 m); shallow-water leases are not in the table.',
  'BSEE gives lease totals: a lease with several field codes is listed once per group and its amount is never '
    + 'summed or allocated across fields.',
];

const sha256 = data => crypto.createHash('sha256').update(data).digest('hex');

/** A number cell as the engine's _number reads it: empty is null, anything else a finite number. */
function number(cell, line) {
  if (cell === '') return null;
  const value = Number(cell);
  if (!/^-?\d+(\.\d+)?$/.test(cell) || !Number.isFinite(value)) throw new Error(`invalid number at row ${line} of the BSEE decommissioning snapshot`);
  return value;
}

function parseSnapshot(packed, about) {
  if (sha256(packed) !== about.gz_sha256) throw new Error('the BSEE decommissioning snapshot does not match its recorded gz sha256');
  const text = zlib.gunzipSync(packed).toString('utf8');
  if (sha256(Buffer.from(text, 'utf8')) !== about.csv_sha256) throw new Error('the BSEE decommissioning snapshot does not match its recorded csv sha256');
  const [head, ...lines] = text.trimEnd().split('\n');
  if (head !== HEADER.join(',')) throw new Error('unexpected header in the BSEE decommissioning snapshot');
  if (lines.length !== about.rows) throw new Error('the BSEE decommissioning snapshot row count does not match its description');
  const rows = lines.map((line, i) => {
    const cells = line.split(',');
    if (line.includes('"') || cells.length !== HEADER.length) throw new Error(`invalid row ${i + 2} in the BSEE decommissioning snapshot`);
    const r = Object.fromEntries(HEADER.map((name, k) => [name, cells[k]]));
    if (!ASSET_CLASSES.includes(r.ASSET_CLASS) || !SCOPES.includes(r.SCOPE) || !PERCENTILES.includes(r.PERCENTILE)) {
      throw new Error(`invalid row ${i + 2} in the BSEE decommissioning snapshot`);
    }
    for (const name of ['WATER_DEPTH_M', 'ASSET_COUNT', 'PIPELINE_KM', 'ESTIMATE_USD_MM', 'DETERMINISTIC_USD_MM']) r[name] = number(r[name], i + 2);
    r.fields = r.FIELD.split('|');
    return r;
  });
  return { about, rows };
}

let cached = null;
function loadSnapshot() {
  if (!cached) {
    const about = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'bsee_decommissioning_estimate.json'), 'utf8'));
    cached = parseSnapshot(fs.readFileSync(path.join(DATA_DIR, about.csv_file)), about);
  }
  return cached;
}

function ageDays(retrieved, today = new Date()) {
  const day = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
  return Math.round((day - Date.parse(`${retrieved.slice(0, 10)}T00:00:00Z`)) / 86400000);
}

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  properties: {
    lease: {
      type: 'string', maxLength: 12, pattern: LEASE.source,
      description: 'BOEM lease number such as G02638 (G may be left out). Give lease or field, not both',
    },
    field: {
      type: 'string', maxLength: 12, pattern: FIELD.source,
      description: 'BOEM field name code such as MC194: every lease on that field. Give lease or field, not both',
    },
    asset_class: { type: 'string', enum: ASSET_CLASSES, description: 'Only this asset class' },
    scope: { type: 'string', enum: SCOPES, description: 'Only this scope' },
    percentile: { type: 'string', enum: PERCENTILES, description: 'Only this percentile; all three when left out' },
  },
};

function crossCheck() {
  return null;
}

/** The engine's lookup: estimates per lease, asset class and scope, in that order. */
function lookup(rows, { lease, field, asset_class: assetClass, scope, percentile }) {
  if ((lease === undefined) === (field === undefined)) {
    throw new RefusedInput(`lease: give either lease or field${lease !== undefined ? ', not both' : ''}`);
  }
  let code;
  let selected;
  if (lease !== undefined) {
    code = `G${String(Number(LEASE.exec(lease)[1])).padStart(5, '0')}`;
    selected = rows.filter(r => r.ASSET_OR_LEASE === code);
    if (!selected.length) {
      throw new RefusedInput(`lease: ${code} is not in the BSEE deepwater table: it holds leases with a block depth greater than `
        + '1,000 ft and a priced estimate; a shallow-water or unpriced lease is not in it');
    }
  } else {
    const m = FIELD.exec(field);
    code = (m[1] + m[2]).toUpperCase();
    selected = rows.filter(r => r.fields.includes(code));
    if (!selected.length) throw new RefusedInput(`field: no lease in the BSEE deepwater table lists field ${code}`);
  }
  const filtered = selected.filter(r => (assetClass === undefined || r.ASSET_CLASS === assetClass)
    && (scope === undefined || r.SCOPE === scope));
  if (!filtered.length) {
    const have = [...new Set(selected.map(r => `${r.ASSET_CLASS} ${r.SCOPE}`))].sort();
    throw new RefusedInput(`${scope !== undefined ? 'scope' : 'asset_class'}: no estimate for ${code} with this asset class and `
      + `scope; it has: ${have.join(', ')}`);
  }
  const groups = new Map();
  for (const r of filtered) {
    const key = `${r.ASSET_OR_LEASE}|${ASSET_CLASSES.indexOf(r.ASSET_CLASS)}|${SCOPES.indexOf(r.SCOPE)}`;
    if (!groups.has(key)) {
      groups.set(key, {
        lease: r.ASSET_OR_LEASE,
        asset_class: r.ASSET_CLASS,
        scope: r.SCOPE,
        usd_mm: {},
        deterministic_usd_mm: r.DETERMINISTIC_USD_MM,
        asset_count: r.ASSET_COUNT,
        block_water_depth_m: r.WATER_DEPTH_M,
        structure_type: r.STRUCTURE_TYPE || null,
        pipeline_km: r.PIPELINE_KM,
        field_codes: r.fields.filter(Boolean),
        bsee_columns: {},
      });
    }
    const g = groups.get(key);
    if (percentile === undefined || r.PERCENTILE === percentile) {
      g.usd_mm[r.PERCENTILE] = r.ESTIMATE_USD_MM;
      g.bsee_columns[r.PERCENTILE] = r.TABLE_REFERENCE;
    }
  }
  // Python sorts the (lease, class index, scope index) tuples; the indices are single digits, so string order agrees.
  const ordered = [...groups.keys()].sort().map(k => groups.get(k));
  for (const g of ordered) {
    g.usd_mm = Object.fromEntries(PERCENTILES.filter(p => p in g.usd_mm).map(p => [p, g.usd_mm[p]]));
    g.bsee_columns = Object.fromEntries(PERCENTILES.filter(p => p in g.bsee_columns).map(p => [p, g.bsee_columns[p]]));
  }
  return { leases: [...new Set(ordered.map(g => g.lease))].sort(), groups: ordered };
}

function compute(args, snapshot = loadSnapshot()) {
  const { about, rows } = snapshot;
  const found = lookup(rows, args);
  const { source } = about;
  const result = {
    query: { ...args },
    ...found,
    units: { usd_mm: 'USD million, price basis undisclosed', block_water_depth_m: 'm', pipeline_km: 'km' },
    notes: NOTES,
    source: {
      dataset: source.dataset,
      address: source.address,
      archive_sha256: source.archive_sha256,
      query_rules: source.query_rules,
      terms_url: source.terms_url,
      licence: source.licence,
      retrieved: source.retrieved,
      table: source.table,
      table_sha256: source.table_sha256,
    },
  };
  // The age is given in validity_range, not in result, so that a result stays the same from day to day.
  const age = ageDays(source.retrieved);
  return {
    result,
    method: 'The rows of this lease, or of every lease that lists this BOEM field code, are read from the pinned snapshot of '
      + 'the BSEE decommissioning cost estimates and grouped by lease, asset class and scope. Each value is BSEE\'s '
      + 'distribution column at the percentile plus DTR_COST, divided by one million, as the curated table holds it. '
      + 'Nothing is computed, escalated, allocated or summed.',
    references: [
      `BSEE, ${source.dataset}, ${source.address} (archive sha256 ${source.archive_sha256.slice(0, 12)}, retrieved `
        + `${source.retrieved}); query rules ${source.query_rules}; terms ${source.terms_url}`,
    ],
    assumptions: [
      'Values are BSEE estimates as BSEE publishes them, in USD million with an undisclosed price basis and year.',
      'A lease total is not split between the field codes that the lease lists.',
    ],
    validity_range: [
      `US Gulf deepwater leases (block depth greater than 1,000 ft) in the BSEE decommissioning cost estimates retrieved `
        + `${source.retrieved}; the snapshot is ${age} days old on the day of this call`
        + `${age > STALE_AFTER_DAYS ? `, older than the ${STALE_AFTER_DAYS}-day refresh limit of the source table` : ''}.`,
      'Block depth, not asset depth. Not an abandonment liability or a bid estimate for any company.',
    ],
    warnings: [],
  };
}

module.exports = {
  name: 'bsee_decommissioning_estimate',
  title: 'BSEE decommissioning cost estimate of a US Gulf lease',
  description: 'BSEE\'s own P50, P70 and P90 decommissioning cost estimates (USD million) of one US Gulf deepwater lease, '
    + 'or of every lease on a BOEM field code, by asset class and scope.',
  inputSchema,
  crossCheck,
  compute,
  lookup,
  loadSnapshot,
  parseSnapshot,
  ageDays,
  portedFrom: ['worldenergydata.decommissioning.abex_lookup.mcp_tool', 'worldenergydata.decommissioning.abex_lookup.lookup'],
  portedPackage: 'worldenergydata',
  source: 'mcp-server/tools/bsee-decommissioning-estimate.js',
  links: {},
  evidence: {
    checked_against: {
      check_kind: 'independent code',
      comparator: 'worldenergydata.decommissioning.abex_lookup.mcp_tool on the same rows (every lease of the table, every value '
        + 'exact), and the rows of issue #919: lease G02638, field MC194, platform installed 47.114903 USD million at P50, P70 '
        + 'and P90 (deterministic only), block depth 411 m; platform site clearance 0.559178, 0.61988, 0.722721; wells '
        + 'installed 12.465262.',
    },
    known_limits: [
      'BSEE estimates with an undisclosed price basis; no escalation.',
      'Deepwater leases only; block depth, not asset depth.',
      'The snapshot ends at its retrieval date.',
    ],
  },
  example: { lease: 'G02638' },
  catalog: {
    label: { text: 'US Gulf decommissioning cost', intro: 'look up BSEE\'s decommissioning cost estimate of a US Gulf lease' },
    page: {
      summary: 'BSEE\'s P50, P70 and P90 decommissioning cost estimates of a US Gulf deepwater lease, by asset class and scope, '
        + 'by lease number or BOEM field code.',
      basis: 'BSEE Decommissioning Cost Estimates, pinned snapshot',
      example: 'What does BSEE estimate it costs to decommission the platform on US Gulf lease G02638?',
    },
  },
};
