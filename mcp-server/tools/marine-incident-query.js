'use strict';

// Port of worldenergydata.marine_safety.incident_query_mcp.mcp_tool (issue #920): counts of reported marine occurrences
// (marine casualties and marine incidents together) per year and incident type for one investigating authority, with up
// to 50 records, from a held live snapshot.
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
const { RefusedInput } = require('./common');

const DATA_DIR = path.join(__dirname, '..', 'data');
const DESCRIPTION = 'marine_incident_query.json';
const MAX_RECORDS = 50;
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
// Incident types that a source's classification cannot produce. MAIB 'Accident to person(s)' does not separate people
// overboard (the sidecar notes say so), so a man_overboard filter would return a false zero.
const UNCLASSIFIED_INCIDENT_TYPES = { maib: ['man_overboard'] };
// Sources whose occurrence dates are rounded down to the first of the month. MAIB, How to use MAIB data, page 1:
// 'Local_Date_Main_Event is rounded down to the 1st of the month.'
const MONTH_DATES = new Set(['maib']);
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November',
  'December'];
const monthDated = (source, date) => !MONTH_DATES.has(source) || date.slice(8) === '01';
const monthName = date => `${MONTHS[Number(date.slice(5, 7)) - 1]} ${date.slice(0, 4)}`;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const sha256 = data => crypto.createHash('sha256').update(data).digest('hex');

function isoDate(text) {
  return typeof text === 'string' && DATE.test(text) && new Date(`${text}T00:00:00Z`).toISOString().slice(0, 10) === text;
}

/** Check the packed snapshot against its description and the rows against the sidecar, as load_snapshot does. */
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
    if (!monthDated(row.source, row.date)) {
      throw new Error(`snapshot record ${row.incident_id} is not dated on the first of a month, as ${row.source} dates are`);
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
      description: 'maib (UK); ntsb, uscg, tsb refused: not held',
    },
    start_year: yearField('First year, inclusive'),
    end_year: yearField('Last year, inclusive'),
    vessel_type: { type: 'string', enum: VESSEL_TYPES, description: 'Optional' },
    incident_type: { type: 'string', enum: INCIDENT_TYPES, description: 'maib refuses man_overboard' },
    region: { type: 'string', enum: REGIONS, description: 'maib refuses: no sea region' },
  },
};

/** The engine's _check_payload, after the schema has checked names, types and code lists. */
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
  if ((UNCLASSIFIED_INCIDENT_TYPES[source] || []).includes(args.incident_type)) {
    throw new RefusedInput(`incident_type: ${source} does not classify ${args.incident_type} occurrences (MAIB 'Accident to person(s)' `
      + 'does not separate people overboard; they are counted in personnel_injury); refused rather than report a zero count');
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

function compute(args) {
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
  const monthly = MONTH_DATES.has(source);
  const newest = [...match].sort((a, b) => compareText(b.date, a.date) || compareText(b.incident_id, a.incident_id));
  const lastDate = rows.filter(r => r.source === source).reduce((d, r) => (r.date > d ? r.date : d), '');
  const notes = [
    'Incident, vessel and region codes are normalised from the source classification by cross_database; the mapping is approximate.',
    `Rows read from the source file: ${held.records_read}; not parsed: ${held.records_not_parsed}; without a readable date `
      + `(left out of the snapshot): ${held.records_undated}.`,
    ...(held.vessel_types_classified ? []
      : [`${source} vessel types are not classified (no linked vessel file); every record's vessel_type is 'other'.`]),
    ...held.notes,
  ];
  const warnings = [];
  if (query.end_year === held.last_year && lastDate < `${held.last_year}-12-31`) {
    const cutoff = held.notes.map(n => /reported from \d{4}-\d{2}-\d{2} to (\d{4}-\d{2}-\d{2})/.exec(n)).find(Boolean);
    const latest = monthly ? `the latest ${source} record month held is ${monthName(lastDate)} (dated ${lastDate}, the first of the month)`
      : `the latest ${source} record held is dated ${lastDate}`;
    warnings.push(`${held.last_year} is a part year: ${latest}${cutoff ? `; the source file covers reports to ${cutoff[1]}` : ''}. `
      + 'Do not compare its count with full years.');
  }
  if (match.length > MAX_RECORDS) {
    warnings.push(`${match.length} records match; records holds the first ${MAX_RECORDS} in the order of records_order, `
      + `${monthly ? 'which are not the newest within their month' : 'the newest'}. The counts cover all of them.`);
  }
  if (source === 'maib') {
    warnings.push('MAIB occurrences are marine casualties and marine incidents together; the snapshot holds no severity field to '
      + 'separate them. A collision count can include near misses, which MAIB codes as collision with severity Marine Incident.');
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
      date_precision: monthly ? 'month: each date is the first of the month of the occurrence (MAIB rounds dates down)' : 'day',
      count_by_year: years.map(year => ({ year, count: byYear.get(year) })),
      count_by_year_and_type: [...byYearType.entries()]
        .map(([key, count]) => { const [year, type] = key.split('|'); return { year: Number(year), incident_type: type, count }; })
        .sort((a, b) => a.year - b.year || compareText(a.incident_type, b.incident_type)),
      records: newest.slice(0, MAX_RECORDS).map(r => ({
        source_id: r.incident_id, date: r.date, vessel_type: r.vessel_type, incident_type: r.incident_type, region: r.region || null,
        source_address: held.address, licence: held.licence, attribution: held.attribution,
      })),
      records_truncated: match.length > MAX_RECORDS,
      records_order: monthly
        ? `latest month first, then by source id (descending) within a month, which is not chronological; at most ${MAX_RECORDS}`
        : `newest first by date, then by source id (descending); at most ${MAX_RECORDS}`,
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
    method: 'Occurrences of the source are selected from the pinned snapshot by inclusive calendar year of the occurrence date and by '
      + 'each optional code filter, then counted per year (every year of the range, zero included) and per year and incident type. '
      + `records lists at most ${MAX_RECORDS} matches, sorted by date (latest first), then by source id (descending)`
      + (monthly ? `; ${source} dates are month-rounded, so the order within a month is not chronological.` : '.'),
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
      'Reported marine occurrences (marine casualties and marine incidents together, near misses included); offshore facility '
        + 'incidents are in offshore_incident_statistics.',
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
  description: 'Counts of reported marine occurrences (casualties and marine incidents, including near misses) per year and incident '
    + 'type for one investigating authority (UK MAIB, reports to 14 May 2026), filtered by vessel type and incident type, with up to '
    + '50 records dated to the month. Counts only, no rates.',
  listDescription: 'Counts only: reported MAIB marine occurrences (casualties, incidents, near misses) by year and incident '
    + 'type to 14 May 2026; up to 50 month-dated records.',
  inputSchema,
  crossCheck,
  compute,
  loadSnapshot,
  parseSnapshot,
  ageDays,
  monthDated,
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
      'MAIB gives no sea region, so the region filter is refused.',
      'MAIB does not separate people overboard from other accidents to persons, so the man_overboard filter is refused for MAIB.',
      'MAIB occurrences are casualties and marine incidents together, with no severity field in the snapshot; collisions can include near misses.',
      'MAIB dates are rounded down to the first of the month, so records are ordered by month, not by day.',
      'Counts, not rates: no fleet size or exposure is on file.',
    ],
  },
  example: { source: 'maib', start_year: 2021, end_year: 2022, incident_type: 'grounding' },
  catalog: {
    label: { text: 'marine occurrence counts', intro: 'count reported marine occurrences by year, vessel type and incident type' },
    page: {
      summary: 'Counts of reported marine occurrences (casualties and marine incidents, including near misses) per year and incident '
        + 'type from the UK MAIB occurrence data, with up to 50 records dated to the month and the Open Government Licence '
        + 'attribution. Counts only, not rates.',
      basis: 'UK MAIB occurrence data (OGL v3.0), pinned snapshot retrieved 19 Dec 2026',
      example: 'How many groundings did the MAIB record in 2021 and 2022?',
    },
  },
};
