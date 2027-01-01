'use strict';

// Published offshore incident counts by year and type: the US outer continental shelf as BSEE publishes them, and
// the UK offshore counts of the HSE Offshore Statistics and Regulatory Activity Report 2025 (issue #916).
// The two tables in ../data are unchanged copies of the worldenergydata tables built by
// worldenergydata.hse.incident_statistics (parse_listing reads the BSEE listing, count_workbook recounts the BSEE
// workbooks) and by scripts/hse/build_uk_offshore_statistics.py. worldenergydata has no query function for them,
// so this tool filters the rows itself. The files are pinned by the sha256 in offshore_incident_statistics.json.
// Nothing is downloaded at run time, and a missing or altered table raises.

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { RefusedInput } = require('./common');

const DATA_DIR = path.join(__dirname, '..', 'data');
const US_HEADER = 'year,period_type,period_start,period_end,category,published_count,recounted_count,note,source_url,'
  + 'workbook_url,retrieved_at_utc';
const UK_HEADER = 'year,provisional,series,category,count,figure,page,pdf_page,source_url';
const US_CATEGORIES = ['fatalities', 'injuries', 'collisions', 'explosions', 'fires', 'gas_releases', 'lifting',
  'loss_of_well_control', 'musters', 'spills_1_bbl_or_more'];
const UK_CATEGORIES = ['dangerous_occurrences_hydrocarbon_releases', 'dangerous_occurrences_wells',
  'dangerous_occurrences_pipelines', 'dangerous_occurrences_other', 'releases_major', 'releases_significant',
  'releases_minor', 'releases_non_process', 'injuries_fatal', 'injuries_non_fatal'];
const US_PEOPLE = new Set(['fatalities', 'injuries']);
const PERIOD_TYPES = new Set(['fiscal_year', 'fourth_quarter', 'calendar_year']);
const DATE = /^\d{4}-\d{2}-\d{2}$/;
// BSEE footnote 1, attached to the Spills row of every year block on the listing (checked 1 Jan 2027). The table leaves
// note empty for spills, so the tool adds the footnote to every spill period.
const SPILL_NOTE = 'The numbers in the Spills column include spills of oil, drilling mud, and other chemicals.';
const PERIOD_NAMES = {
  fiscal_year: 'BSEE fiscal years (October to September, to FY2017)',
  fourth_quarter: 'the October to December 2017 quarter',
  calendar_year: 'calendar years (from 2018)',
};
let cached = null;

// One CSV record per line; quoted fields may hold commas and doubled quotes.
function cells(line) {
  return [...line.matchAll(/(?:^|,)(?:"((?:[^"]|"")*)"|([^,]*))/g)]
    .map(m => (m[1] === undefined ? m[2] : m[1].replace(/""/g, '"')));
}

function count(text, name) {
  if (!/^\d+$/.test(text)) throw new Error(`invalid count in ${name}`);
  return Number(text);
}

function readTable(entry, header) {
  // Undo a CRLF checkout so the hash holds on every platform.
  const text = fs.readFileSync(path.join(DATA_DIR, entry.csv), 'utf8').replace(/\r\n/g, '\n');
  if (crypto.createHash('sha256').update(text, 'utf8').digest('hex') !== entry.csv_sha256) {
    throw new Error(`${entry.csv} does not match its recorded sha256`);
  }
  const [head, ...lines] = text.trimEnd().split('\n');
  if (head !== header) throw new Error(`unexpected header in ${entry.csv}`);
  if (lines.length !== entry.rows) throw new Error(`${entry.csv} row count does not match`);
  const names = head.split(',');
  return lines.map(line => {
    const values = cells(line);
    if (values.length !== names.length) throw new Error(`invalid row in ${entry.csv}`);
    return Object.fromEntries(names.map((n, i) => [n, values[i]]));
  });
}

function loadTables() {
  if (cached) return cached;
  const description = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'offshore_incident_statistics.json'), 'utf8'));
  const us = readTable(description.us_ocs, US_HEADER).map(r => {
    if (!US_CATEGORIES.includes(r.category) || !PERIOD_TYPES.has(r.period_type) || !/^\d{4}$/.test(r.year)
        || !DATE.test(r.period_start) || !DATE.test(r.period_end)) {
      throw new Error('invalid row in the BSEE table');
    }
    return {
      year: Number(r.year),
      category: r.category,
      published_count: count(r.published_count, 'the BSEE table'),
      workbook_recount: r.recounted_count === '' ? null : count(r.recounted_count, 'the BSEE table'),
      unit: US_PEOPLE.has(r.category) ? 'people' : 'incidents',
      period_type: r.period_type,
      period_start: r.period_start,
      period_end: r.period_end,
      note: r.category === 'spills_1_bbl_or_more' ? [r.note, SPILL_NOTE].filter(Boolean).join(' ') : (r.note || null),
      source_url: r.source_url,
      workbook_url: r.workbook_url || null,
    };
  });
  const uk = readTable(description.uk, UK_HEADER).map(r => {
    const category = `${r.series}_${r.category}`;
    if (!UK_CATEGORIES.includes(category) || !/^\d{4}$/.test(r.year) || !['true', 'false'].includes(r.provisional)) {
      throw new Error('invalid row in the HSE table');
    }
    return {
      year: Number(r.year),
      category,
      published_count: count(r.count, 'the HSE table'),
      unit: r.series === 'injuries' ? 'people' : 'incidents',
      period_type: 'calendar_year',
      period_start: `${r.year}-01-01`,
      period_end: `${r.year}-12-31`,
      provisional: r.provisional === 'true',
      locator: `figure ${r.figure}, report page ${r.page} (PDF page ${r.pdf_page})`,
      source_url: r.source_url,
    };
  });
  const keys = new Set();
  for (const [region, rows] of [['us_ocs', us], ['uk', uk]]) {
    for (const r of rows) {
      const key = `${region}:${r.category}:${r.year}:${r.period_type}`;
      if (keys.has(key)) throw new Error(`repeated row ${key}`);
      keys.add(key);
    }
  }
  cached = { description, rows: { us_ocs: us, uk } };
  return cached;
}

const yearField = side => ({
  type: 'integer',
  title: `${side} year, US 2017 = FY2017 + Q4 2017`,
  minimum: 1900,
  maximum: 2100,
  description: `${side} year, inclusive. us_ocs: years to 2017 are BSEE fiscal years (October to September); 2017 also `
    + 'selects the separate October to December 2017 quarter, so 2017 alone returns two periods covering 15 months; '
    + 'years from 2018 are calendar years. uk: calendar years',
});

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['region', 'category', 'start_year', 'end_year'],
  properties: {
    region: {
      type: 'string',
      enum: ['us_ocs', 'uk'],
      title: 'us_ocs (BSEE) or uk (HSE)',
      description: 'us_ocs: US outer continental shelf (BSEE); uk: UK offshore (HSE)',
    },
    category: {
      type: 'string',
      enum: [...US_CATEGORIES, ...UK_CATEGORIES],
      title: 'Category of that region',
      description: 'us_ocs: the BSEE categories; uk: the series of HSE report figures 8 to 10. A category of the other region is refused',
    },
    start_year: yearField('First'),
    end_year: yearField('Last'),
  },
};

function compute(args) {
  const { description, rows } = loadTables();
  const { region, category } = args;
  const regionCategories = region === 'us_ocs' ? US_CATEGORIES : UK_CATEGORIES;
  if (!regionCategories.includes(category)) {
    throw new RefusedInput(`category: ${category} is not a ${region} category. ${region} takes ${regionCategories.join(', ')}`);
  }
  const all = rows[region].filter(r => r.category === category);
  const first = Math.min(...all.map(r => r.year));
  const last = Math.max(...all.map(r => r.year));
  const covered = `${region} ${category} covers ${first} to ${last}`;
  if (args.end_year < args.start_year) {
    throw new RefusedInput(`end_year: ${args.end_year} is before start_year ${args.start_year}. Give an end at or after the start`);
  }
  if (args.start_year < first) throw new RefusedInput(`start_year: ${args.start_year} is outside the table: ${covered}`);
  if (args.end_year > last) throw new RefusedInput(`end_year: ${args.end_year} is outside the table: ${covered}`);

  const selected = all
    .filter(r => r.year >= args.start_year && r.year <= args.end_year)
    .sort((a, b) => a.period_start.localeCompare(b.period_start));
  const entry = description[region];
  const warnings = [];
  if (region === 'us_ocs') {
    const types = [...new Set(selected.map(r => r.period_type))];
    if (types.length > 1) {
      const named = ['fiscal_year', 'fourth_quarter', 'calendar_year'].filter(t => types.includes(t)).map(t => PERIOD_NAMES[t]);
      warnings.push(`The range mixes ${named.slice(0, -1).join(', ')} and ${named[named.length - 1]}. Read each row with its `
        + 'period dates; do not treat the rows as equal years.');
    }
    const differ = selected.filter(r => r.workbook_recount !== null && r.workbook_recount !== r.published_count);
    if (differ.length) {
      warnings.push(`For ${differ.map(r => `${r.period_type} ${r.year}`).join(', ')} the recount of BSEE's own incident workbook `
        + 'differs from the count BSEE publishes. published_count is the published figure; workbook_recount is shown for reference.');
    }
  } else {
    const provisional = selected.filter(r => r.provisional).map(r => r.year);
    if (provisional.length) warnings.push(`HSE marks ${provisional.join(', ')} as provisional; later reports may revise it.`);
  }
  if (selected.length > 1) {
    warnings.push('Reporting rules and coverage change over time, so a change between years is not by itself a change in safety '
      + 'performance. These are counts, not rates: no work-hours are on file.');
  }
  const total = selected.reduce((s, r) => s + r.published_count, 0);
  const source = region === 'us_ocs'
    ? { publisher: entry.publisher, title: entry.title, url: entry.url, terms: entry.terms, retrieved: entry.retrieved,
      csv_sha256: entry.csv_sha256 }
    : { publisher: entry.publisher, title: entry.title, url: entry.url, licence: entry.licence, terms: entry.terms,
      required_attribution: entry.attribution, retrieved: entry.retrieved, csv_sha256: entry.csv_sha256 };
  return {
    result: {
      region,
      category,
      unit: selected[0].unit,
      start_year: args.start_year,
      end_year: args.end_year,
      periods: selected,
      n_periods: selected.length,
      total_count: total,
      source,
    },
    method: 'Rows are read from the pinned table without change and filtered to the inclusive year range, ordered by period start. '
      + 'total_count is the sum of the published counts of those periods.',
    references: region === 'us_ocs'
      ? [`${entry.publisher}, ${entry.title}, ${entry.url} (retrieved ${entry.retrieved})`,
        'Table: worldenergydata data/modules/hse/incident_statistics/annual_counts.csv, built by worldenergydata.hse.incident_statistics']
      : [`${entry.publisher}, ${entry.title}, ${entry.url} (retrieved ${entry.retrieved}). ${entry.attribution}`,
        'Table: worldenergydata data/modules/hse/uk_offshore/annual_counts.csv, built by scripts/hse/build_uk_offshore_statistics.py '
          + 'from the count rows below report figures 8 to 10'],
    assumptions: [
      'Counts are as the authority publishes them; nothing is estimated, interpolated or forecast.',
      region === 'us_ocs'
        ? 'These are the counts BSEE publishes for the US outer continental shelf. Not every count is under BSEE jurisdiction '
          + '(BSEE assigns some fatalities to the FAA or the USCG); BSEE footnotes, including that split, are kept in note.'
        : 'HSE counts UK offshore reports under its regime; category names follow the report figures.',
    ],
    validity_range: [
      `${covered}, retrieved ${entry.retrieved}. Years outside the table are refused.`,
      'Counts, not rates. US and UK categories are defined differently and are never added together.',
    ],
    warnings,
  };
}

function crossCheck() {
  return null;
}

module.exports = {
  name: 'offshore_incident_statistics',
  title: 'Offshore incident counts by year and type (BSEE US OCS, UK HSE)',
  description: 'Published counts of offshore incidents, injuries and fatalities by year: US outer continental shelf as BSEE '
    + 'publishes them (FY2007 to CY2025) and UK offshore from the HSE 2025 report (2016 to 2025). Counts only, no rates.',
  inputSchema,
  crossCheck,
  compute,
  loadTables,
  portedFrom: ['worldenergydata.hse.incident_statistics.parse_listing', 'worldenergydata.hse.incident_statistics.count_workbook'],
  portedPackage: 'worldenergydata',
  source: 'mcp-server/tools/offshore-incident-statistics.js',
  links: {},
  evidence: {
    checked_against: {
      check_kind: 'independent code',
      comparator: 'scripts/mcp/build_offshore_incident_statistics_golden.py, which reads with Python csv the worldenergydata tables (issue 916 golden rows): US '
        + 'lifting FY2007 = 153, CY2018 = 111, CY2024 = 388; fatalities FY2008 = 10 (helicopter note), CY2024 = 1; injuries '
        + 'CY2024 = 223, CY2025 = 192; UK hydrocarbon releases (dangerous occurrences) 2016 = 61.',
    },
    known_limits: [
      'Counts, not rates: no work-hours are on file.',
      'BSEE reports fiscal years to FY2017, then the 2017 fourth quarter, then calendar years; the year 2017 returns both.',
      'The counts are those BSEE publishes, not all under BSEE jurisdiction (2019 fatalities: two BSEE, two FAA, two USCG).',
      'US and UK categories differ and are not added together.',
      'The snapshot ends at the last year retrieved (BSEE 18 Dec 2026, HSE 21 Dec 2026); later revisions are not on file.',
    ],
  },
  example: { region: 'us_ocs', category: 'lifting', start_year: 2018, end_year: 2024 },
  catalog: {
    label: { text: 'offshore incident counts', intro: 'look up published offshore incident counts by year and type' },
    page: {
      summary: 'Published counts of offshore incidents, injuries and fatalities by year and type: US outer continental shelf '
        + '(BSEE) and UK offshore (HSE). Counts only, not rates.',
      basis: 'BSEE Offshore Incident Statistics and HSE Offshore Statistics Report 2025, pinned snapshot',
      example: 'How many lifting incidents did BSEE report on the US outer continental shelf each year from 2018 to 2024?',
    },
  },
};
