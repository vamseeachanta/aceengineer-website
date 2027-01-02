'use strict';

// Port of worldenergydata.marine_safety.incident_query_mcp.mcp_tool (issue #920): reported marine occurrences per year
// and incident type for one investigating authority, with up to 50 records, from a held live snapshot.
//
// ../data/marine_incident_snapshot.csv.gz is an unchanged, gzipped copy of the worldenergydata snapshot
// data/modules/marine_safety/mcp/marine_incident_snapshot.csv (built by its scripts/mcp/build_marine_incident_snapshot.py
// from the MAIB occurrence files). ../data/marine_incident_query.json pins the packed file by sha256 and holds the
// engine's sidecar unchanged, whose csv_sha256 pins the unpacked text. The load checks are those of the engine's
// load_snapshot. Nothing is downloaded at run time, and a missing or altered snapshot raises.

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { validate } = require('../validate');
const { RefusedInput } = require('./common');

const DATA_DIR = path.join(__dirname, '..', 'data');
const DESCRIPTION = 'marine_incident_query.json';
const MAX_RECORDS = 50;
const COVERAGE = 'Reported marine occurrences (casualties and incidents) are counted together. The snapshot lacks severity, '
  + 'so collision counts include near misses and contact with objects.';
const PRECISION = 'MAIB rounds each occurrence date down to the first day of the month. The event day and order within a month are unknown.';
const ORDER = 'newest month first, then source ID descending';
const HEADER = 'source,incident_id,date,year,incident_type,vessel_type,region';
const SOURCES = ['maib', 'ntsb', 'uscg', 'tsb'];
const INCIDENT_TYPES = ['collision', 'grounding', 'fire', 'flooding', 'capsizing', 'man_overboard', 'personnel_injury',
  'machinery_failure', 'structural', 'explosion', 'other'];
const VESSEL_TYPES = ['tanker', 'fishing', 'passenger', 'bulk_carrier', 'general_cargo', 'container', 'offshore', 'tug', 'other'];
const REGIONS = ['north_sea', 'atlantic', 'mediterranean', 'pacific', 'indian_ocean', 'gulf_of_mexico', 'arctic', 'other'];
const FILTERS = { vessel_type: VESSEL_TYPES, incident_type: INCIDENT_TYPES, region: REGIONS };
// Publisher, licence and attribution of each source, as the engine's SOURCE_LICENCES holds them.
const LICENCES = {
  maib: { publisher: 'UK Marine Accident Investigation Branch (MAIB)', licence: 'Open Government Licence v3.0',
    attribution: 'Contains public sector information licensed under the Open Government Licence v3.0.' },
  tsb: { publisher: 'Transportation Safety Board of Canada (TSB)', licence: 'Open Government Licence - Canada',
    attribution: 'Contains information licensed under the Open Government Licence - Canada.' },
  ntsb: { publisher: 'US National Transportation Safety Board (NTSB)', licence: 'US Government work, public domain',
    attribution: 'Source: US National Transportation Safety Board.' },
  uscg: { publisher: 'US Coast Guard (USCG)', licence: 'US Government work, public domain', attribution: 'Source: US Coast Guard.' },
};
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const sha256 = data => crypto.createHash('sha256').update(data).digest('hex');

function isoDate(text) {
  return typeof text === 'string' && DATE.test(text) && new Date(`${text}T00:00:00Z`).toISOString().slice(0, 10) === text;
}

/** Accept a gzip buffer and its pinned description with a live sidecar. MAIB dates encode months as YYYY-MM-01. */
function parseSnapshot(packed, description) {
  if (sha256(packed) !== description.gz_sha256) throw new Error('the marine incident snapshot does not match its recorded gz sha256');
  const meta = description.sidecar;
  const text = zlib.gunzipSync(packed).toString('utf8');
  if (meta.data_kind !== 'live') throw new Error('the marine incident sidecar does not record live data');
  if (sha256(Buffer.from(text, 'utf8')) !== meta.csv_sha256) throw new Error('the marine incident snapshot does not match its sidecar csv sha256');
  const [head, ...lines] = text.trimEnd().split('\n');
  if (head !== HEADER) throw new Error('unexpected header in the marine incident snapshot');
  const names = HEADER.split(',');
  const seen = new Set();
  const years = {};
  const rows = lines.map(line => {
    const values = line.split(',');
    if (values.length !== names.length) throw new Error('invalid row in the marine incident snapshot');
    const row = Object.fromEntries(names.map((n, i) => [n, values[i]]));
    if (!(row.source in meta.sources)) throw new Error(`snapshot row of source ${row.source} has no sidecar entry`);
    const key = `${row.source}:${row.incident_id}`;
    if (seen.has(key)) throw new Error(`snapshot repeats ${row.source} record ${row.incident_id}`);
    seen.add(key);
    if (!isoDate(row.date) || row.year !== row.date.slice(0, 4)) throw new Error(`invalid date or year in snapshot record ${row.incident_id}`);
    if (row.source === 'maib' && !row.date.endsWith('-01')) {
      throw new Error(`MAIB record ${row.incident_id} must use the first day of the month`);
    }
    row.year = Number(row.year);
    (years[row.source] = years[row.source] || []).push(row.year);
    return row;
  });
  for (const [source, entry] of Object.entries(meta.sources)) {
    const licence = LICENCES[source];
    if (!licence || ['publisher', 'licence', 'attribution'].some(f => entry[f] !== licence[f])) {
      throw new Error(`invalid snapshot source ${source}`);
    }
    if (!entry.address || !isoDate(entry.retrieval_date)) throw new Error(`missing snapshot address or retrieval date for ${source}`);
    const held = years[source] || [];
    if (!held.length || held.length !== entry.records_held) throw new Error(`snapshot holds ${held.length} ${source} rows, its sidecar ${entry.records_held}`);
    if (entry.first_year !== Math.min(...held) || entry.last_year !== Math.max(...held)) {
      throw new Error(`snapshot years do not match the ${source} records`);
    }
  }
  return { description, meta, rows };
}

let cached = null;
function loadSnapshot() {
  if (!cached) {
    const description = JSON.parse(fs.readFileSync(path.join(DATA_DIR, DESCRIPTION), 'utf8'));
    cached = parseSnapshot(fs.readFileSync(path.join(DATA_DIR, description.snapshot_file)), description);
  }
  return cached;
}

const yearField = text => ({ type: 'integer', minimum: 1900, maximum: 2100, description: text });

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['source', 'start_year', 'end_year'],
  properties: {
    source: {
      type: 'string',
      enum: SOURCES,
      description: 'Only maib is held',
    },
    start_year: yearField('Inclusive'),
    end_year: yearField('Inclusive'),
    vessel_type: { type: 'string', enum: VESSEL_TYPES, description: 'Optional' },
    incident_type: { type: 'string', enum: INCIDENT_TYPES, description: 'maib refuses man_overboard' },
    region: { type: 'string', enum: REGIONS, description: 'Refused for maib' },
  },
};

/** Schema-validated query and loaded sidecar. Accept only held years and filters the source classifies. */
function checkQuery(args, meta) {
  const { source } = args;
  const held = meta.sources[source];
  if (!held) {
    throw new RefusedInput(`source: ${source} is not held in the snapshot (held: ${Object.keys(meta.sources).sort().join(', ')}); refused`);
  }
  for (const field of ['start_year', 'end_year']) {
    if (args[field] < held.first_year || args[field] > held.last_year) {
      throw new RefusedInput(`${field}: ${args[field]} is outside the ${source} years held in the snapshot, `
        + `${held.first_year}-${held.last_year}; refused, not clipped`);
    }
  }
  if (args.start_year > args.end_year) throw new RefusedInput('end_year: must not be before start_year');
  if ('vessel_type' in args && !held.vessel_types_classified) {
    throw new RefusedInput(`vessel_type: ${source} vessel types are not classified in the snapshot (no linked vessel file); `
      + 'refused rather than report zero counts');
  }
  if (source === 'maib' && args.incident_type === 'man_overboard') {
    throw new RefusedInput('incident_type: man_overboard is unavailable because the MAIB snapshot does not identify people overboard separately');
  }
  if ('region' in args && !held.regions_classified) {
    throw new RefusedInput(`region: ${source} gives a coastal state, not a sea region; refused rather than count all UK waters as one sea`);
  }
  const query = { source, start_year: args.start_year, end_year: args.end_year };
  for (const field of Object.keys(FILTERS)) if (field in args) query[field] = args[field];
  return query;
}

const compareText = (a, b) => (a < b ? -1 : Number(a > b));

function ageDays(retrieved, today = new Date()) {
  const start = Date.parse(`${retrieved}T00:00:00Z`);
  const day = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
  return Math.round((day - start) / 86400000);
}

// Direct callers supply JSON codes and integer years. The server reads numeric text before validation.
function compute(args) {
  const invalid = validate(inputSchema, args);
  if (invalid) throw new RefusedInput(invalid.replace(/^Input refused\. /, ''));
  const { description, meta, rows } = loadSnapshot();
  const query = checkQuery(args, meta);
  const { source } = query;
  const held = meta.sources[source];
  const filters = Object.keys(FILTERS).filter(f => f in query);
  const match = rows.filter(r => r.source === source && r.year >= query.start_year && r.year <= query.end_year
    && filters.every(f => r[f] === query[f]));

  const years = [];
  for (let y = query.start_year; y <= query.end_year; y += 1) years.push(y);
  const byYear = new Map(years.map(y => [y, 0]));
  const byYearType = new Map();
  for (const r of match) {
    byYear.set(r.year, byYear.get(r.year) + 1);
    const key = `${r.year}|${r.incident_type}`;
    byYearType.set(key, (byYearType.get(key) || 0) + 1);
  }
  const ordered = [...match].sort((a, b) => compareText(b.date, a.date) || compareText(b.incident_id, a.incident_id));
  const lastMonth = rows.filter(r => r.source === source).reduce((d, r) => (r.date > d ? r.date : d), '').slice(0, 7);
  const notes = [
    'Incident, vessel and region codes are normalised from the source classification by cross_database; the mapping is approximate.',
    `Rows read from the source file: ${held.records_read}; not parsed: ${held.records_not_parsed}; without a readable date `
      + `(left out of the snapshot): ${held.records_undated}.`,
    ...(held.vessel_types_classified ? []
      : [`${source} vessel types are not classified (no linked vessel file); every record's vessel_type is 'other'.`]),
    ...held.notes,
    COVERAGE,
    PRECISION,
  ];
  const warnings = [];
  if (query.end_year === held.last_year && lastMonth < `${held.last_year}-12`) {
    warnings.push(`${held.last_year} is a part year. The latest occurrence month held is ${lastMonth}. Do not compare its count with full years.`);
  }
  if (match.length > MAX_RECORDS) {
    warnings.push(`All ${match.length} matches are counted. Only ${MAX_RECORDS} are listed, ${ORDER}.`);
  }
  warnings.push('These are counts of reported occurrences, not rates: no fleet size or exposure is on file. Reporting practice and '
    + 'the source classification change over time.');
  // The age is given in validity_range, not in result, so that a result stays the same from day to day.
  const age = ageDays(held.retrieval_date);
  return {
    result: {
      query,
      count_unit: 'reported occurrences',
      occurrence_count: match.length,
      count_by_year: years.map(year => ({ year, count: byYear.get(year) })),
      count_by_year_and_type: [...byYearType.entries()]
        .map(([key, count]) => { const [year, type] = key.split('|'); return { year: Number(year), incident_type: type, count }; })
        .sort((a, b) => a.year - b.year || compareText(a.incident_type, b.incident_type)),
      records: ordered.slice(0, MAX_RECORDS).map(r => ({
        source_id: r.incident_id, date: r.date, vessel_type: r.vessel_type, incident_type: r.incident_type, region: r.region || null,
        source_address: held.address, licence: held.licence, attribution: held.attribution,
      })),
      records_truncated: match.length > MAX_RECORDS,
      records_order: `${ORDER}, at most ${MAX_RECORDS}`,
      data_kind: 'live',
      notes,
      source: {
        publisher: held.publisher,
        address: held.address,
        retrieval_date: held.retrieval_date,
        licence: held.licence,
        attribution: held.attribution,
        raw_files: held.raw_files,
        snapshot: description.snapshot_file,
        snapshot_sha256: meta.csv_sha256,
        years_held: { first_year: held.first_year, last_year: held.last_year },
        worldenergydata_commit: description.worldenergydata_commit,
      },
    },
    method: 'Occurrences of the source are selected from the pinned snapshot by inclusive calendar year of the occurrence month and by '
      + 'each optional code filter, then counted per year (every year of the range, zero included) and per year and incident type. '
      + `records lists at most ${MAX_RECORDS} matches, ${ORDER}.`,
    references: [
      `${held.publisher}, occurrence data, ${held.address} (retrieved ${held.retrieval_date}). ${held.attribution}`,
      `Snapshot: worldenergydata ${description.worldenergydata_path} at ${description.worldenergydata_commit.slice(0, 12)}, built by `
        + `${meta.builder} with worldenergydata.marine_safety.cross_database`,
    ],
    assumptions: [
      'Counts are as the snapshot holds them; nothing is estimated, interpolated or forecast.',
      'vessel_type is that of the first vessel listed for an occurrence.',
    ],
    validity_range: [
      `${source} ${held.first_year} to ${held.last_year}, retrieved ${held.retrieval_date}; the snapshot is ${age} days old on the day of this call. `
        + 'Years outside are refused. Later MAIB revisions are not on file.',
      COVERAGE,
      PRECISION,
      'For offshore facility incidents use offshore_incident_statistics.',
    ],
    warnings,
  };
}

function crossCheck() {
  return null;
}

module.exports = {
  name: 'marine_incident_query',
  title: 'Reported marine occurrences (MAIB)',
  description: 'Reported marine occurrences (casualties and incidents) by year and type, UK MAIB 2020 to May 2026. '
    + 'Collisions include near misses and contact. Counts only. Up to 50 records, month precision, newest month first, then ID descending.',
  inputSchema,
  crossCheck,
  compute,
  loadSnapshot,
  parseSnapshot,
  ageDays,
  portedFrom: ['worldenergydata.marine_safety.incident_query_mcp.mcp_tool'],
  portedPackage: 'worldenergydata',
  source: 'mcp-server/tools/marine-incident-query.js',
  links: {},
  evidence: {
    checked_against: {
      check_kind: 'independent code',
      comparator: 'worldenergydata.marine_safety.incident_query_mcp.mcp_tool on the same snapshot (5 parity cases, every value exact), '
        + 'and counts made with awk on the snapshot CSV: MAIB groundings 2021 = 190, 2022 = 124; all occurrences 2020 to 2026 = 9,042; '
        + 'fishing vessels 2024 = 134.',
    },
    known_limits: [
      'Only MAIB is held; NTSB, USCG and TSB are refused until each has a real snapshot.',
      'Incident and vessel codes are mapped from the MAIB classification; the mapping is approximate.',
      COVERAGE,
      PRECISION,
      'Counts by occurrence year can differ from published MAIB annual totals.',
      'The MAIB snapshot cannot distinguish people overboard or sea regions. It refuses man_overboard and region.',
      'Counts, not rates: no fleet size or exposure is on file.',
    ],
  },
  example: { source: 'maib', start_year: 2021, end_year: 2022, incident_type: 'grounding' },
  catalog: {
    label: { text: 'reported marine occurrences', intro: 'count reported marine occurrences (casualties and incidents) by year, vessel type and incident type' },
    page: {
      summary: `UK MAIB counts by year and incident type. ${COVERAGE} Up to ${MAX_RECORDS} records, ${ORDER}. ${PRECISION}`,
      basis: 'UK MAIB occurrence data (OGL v3.0), pinned snapshot retrieved 19 Dec 2026',
      example: 'How many groundings did the MAIB record in 2021 and 2022?',
    },
  },
};
