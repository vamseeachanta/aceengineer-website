'use strict';

// Port of worldenergydata.bsee.borehole_status.mcp_tool (well_status, issue #917): status, dates, depths, lease and
// location of one US Gulf wellbore (API-12), or of every bore under a 10-digit API number, from the BSEE borehole file.
//
// ../data/bsee_well_status.csv.gz holds the SNAPSHOT_COLUMNS cells of every row of BSEE 5010.txt, values unchanged,
// written by scripts/mcp/build_bsee_well_status_snapshot.py with the engine's load_boreholes and
// write_well_status_snapshot. ../data/bsee_well_status.json pins the packed file and the CSV text by sha256 and gives
// the archive address, its sha256 and the retrieval date. Nothing is downloaded at run time; an altered file raises.

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { validate } = require('../validate');
const { RefusedInput } = require('./common');

const DATA_DIR = path.join(__dirname, '..', 'data');
const HEADER = ['API Well Number', 'Well Name', 'Well Name Suffix', 'Spud Date', 'Bottom Lease Number', 'BH Total MD',
  'True Vertical Depth', 'Surface Area + Block', 'Bottom Area + Block', 'Total Depth Date', 'Status Date', 'Status Code',
  'Water Depth', 'Surface Longitude', 'Surface Latitude', 'Surface Lease Number'];
const DATES = new Set(['Spud Date', 'Total Depth Date', 'Status Date']);
const FEET = new Set(['BH Total MD', 'True Vertical Depth', 'Water Depth']);
const COORDINATES = new Set(['Surface Longitude', 'Surface Latitude']);
// The engine's SOURCE_MASKS cut to the snapshot columns: BSEE publishes these hash strings in place of a value.
const MASKS = { 'BH Total MD': '#####', 'True Vertical Depth': '#####' };
const STATUS_URL = 'https://www.data.bsee.gov/Main/HtmlPage.aspx?page=boreholeFields';
const STATUS_MEANINGS = {
  APD: 'Application for permit to drill', AST: 'Approved sidetrack', BP: 'Bypass', CNL: 'Borehole cancelled after approval',
  COM: 'Borehole completed', CT: 'Core test well', DRL: 'Drilling active', DSI: 'Drilling suspended', PA: 'Permanently abandoned',
  ST: 'Borehole side tracked', TA: 'Temporarily abandoned', VCW: 'Volume chamber well',
};
const COORDINATE_NOTE = 'Surface latitude and longitude as published in the BSEE borehole file. '
  + 'The BSEE layout page does not state the datum; it is not converted.';
const DEPTH_NOTE = 'Depths as published, in feet. The BSEE layout states feet for true vertical depth only; measured and true '
  + 'vertical depth are from the rig kelly bushing; water depth is water level to mud line.';
const sha256 = data => crypto.createHash('sha256').update(data).digest('hex');

/** The engine's _validate_cell for the snapshot columns. */
function checkCell(name, value, line) {
  const fail = what => { throw new Error(`snapshot row ${line}, ${name}: ${what}`); };
  if (!value) { if (name === 'API Well Number') fail('missing API Well Number'); return; }
  if (MASKS[name] === value) return;
  if (name === 'API Well Number' && !/^\d{12}$/.test(value)) fail('API Well Number must be a 12-digit string');
  if (DATES.has(name)) {
    const iso = `${value.slice(0, 4)}-${value.slice(4, 6)}-${value.slice(6)}`;
    if (!/^\d{8}$/.test(value) || new Date(`${iso}T00:00:00Z`).toISOString().slice(0, 10) !== iso) fail('invalid date');
  }
  if (FEET.has(name) && !/^-?\d+$/.test(value)) fail('invalid integer');
  if (COORDINATES.has(name)) {
    const number = Number(value);
    if (value.trim() !== value || !Number.isFinite(number) || Math.abs(number) > (name.includes('Latitude') ? 90 : 180)) fail('invalid coordinate');
  }
}

function parseSnapshot(packed, about) {
  if (sha256(packed) !== about.gz_sha256) throw new Error('the BSEE borehole snapshot does not match its recorded gz sha256');
  const text = zlib.gunzipSync(packed).toString('utf8');
  if (sha256(Buffer.from(text, 'utf8')) !== about.csv_sha256) throw new Error('the BSEE borehole snapshot does not match its recorded csv sha256');
  const [head, ...lines] = text.trimEnd().split('\n');
  if (head !== HEADER.join(',')) throw new Error('unexpected header in the BSEE borehole snapshot');
  if (lines.length !== about.rows) throw new Error('the BSEE borehole row count does not match its description');
  let previous = '';
  const rows = lines.map((line, i) => {
    // The snapshot holds no quoted cell; one would need a CSV reader, so it is refused here.
    const cells = line.split(',');
    if (line.includes('"') || cells.length !== HEADER.length) throw new Error(`invalid row ${i + 2} in the BSEE borehole snapshot`);
    const row = Object.fromEntries(HEADER.map((name, k) => [name, cells[k]]));
    for (const name of HEADER) checkCell(name, row[name], i + 2);
    // write_well_status_snapshot sorts by API-12, and load_boreholes refuses a repeated API.
    if (row['API Well Number'] <= previous) throw new Error(`the BSEE borehole snapshot is not in API order at row ${i + 2}`);
    previous = row['API Well Number'];
    return row;
  });
  return { about, rows };
}

let cached = null;
function loadSnapshot() {
  if (!cached) {
    const about = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'bsee_well_status.json'), 'utf8'));
    cached = parseSnapshot(fs.readFileSync(path.join(DATA_DIR, about.csv_file)), about);
  }
  return cached;
}

const isoDate = value => (value ? `${value.slice(0, 4)}-${value.slice(4, 6)}-${value.slice(6)}` : null);
const statusMeaning = code => STATUS_MEANINGS[code] || (code ? 'undocumented_status_code' : 'missing_status_code');

// The BSEE layout (https://www.data.bsee.gov/Main/HtmlPage.aspx?page=borehole) gives the area 2 characters and the block 6, with
// no separator: an addition block starts with a letter (MUA0029 is area MU, block A0029). No raw cell starts with a space, so
// the stripped snapshot cell is cut at 2. The engine's _area_block splits on spaces instead; this port departs from it here.
function areaBlock(value) {
  const area = value.slice(0, 2).trim();
  const block = value.slice(2).trim();
  return [area || null, block || null];
}

/** The engine's _bore. */
function bore(row) {
  const masked = [];
  const feet = name => {
    const value = row[name];
    if (MASKS[name] === value) { masked.push(name); return null; }
    return value ? Number(value) : null;
  };
  const [surfaceArea, surfaceBlock] = areaBlock(row['Surface Area + Block']);
  const [bottomArea, bottomBlock] = areaBlock(row['Bottom Area + Block']);
  const lat = row['Surface Latitude'];
  const lon = row['Surface Longitude'];
  return {
    api12: row['API Well Number'],
    well_name: row['Well Name'] || null,
    well_name_suffix: row['Well Name Suffix'] || null,
    status_code: row['Status Code'] || null,
    status_meaning: statusMeaning(row['Status Code']),
    status_date: isoDate(row['Status Date']),
    spud_date: isoDate(row['Spud Date']),
    total_depth_date: isoDate(row['Total Depth Date']),
    water_depth_ft: feet('Water Depth'),
    measured_depth_ft: feet('BH Total MD'),
    true_vertical_depth_ft: feet('True Vertical Depth'),
    bottom_lease: row['Bottom Lease Number'] || null,
    surface_lease: row['Surface Lease Number'] || null,
    surface_area: surfaceArea,
    surface_block: surfaceBlock,
    bottom_area: bottomArea,
    bottom_block: bottomBlock,
    surface_latitude: lat ? Number(lat) : null,
    surface_longitude: lon ? Number(lon) : null,
    masked_in_source: masked,
  };
}

/** Rows whose API-12 starts with api, in API order (the rows are sorted). */
function matching(rows, api) {
  let lo = 0;
  let hi = rows.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (rows[mid]['API Well Number'] < api) lo = mid + 1; else hi = mid;
  }
  const found = [];
  for (let i = lo; i < rows.length && rows[i]['API Well Number'].startsWith(api); i += 1) found.push(rows[i]);
  return found;
}

function ageDays(retrieved, today = new Date()) {
  const day = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
  return Math.round((day - Date.parse(`${retrieved}T00:00:00Z`)) / 86400000);
}

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['api'],
  properties: {
    api: {
      type: 'string', minLength: 10, maxLength: 12, pattern: '^[0-9]{10}([0-9]{2})?$',
      description: 'API well number, digits only: 12 for one bore, 10 for every bore of the well',
    },
  },
};

// Direct callers also supply exactly { api }, a string of 10 or 12 ASCII digits.
function compute(args) {
  const invalid = validate(inputSchema, args);
  if (invalid) throw new RefusedInput(invalid.replace(/^Input refused\. /, ''));
  const { about, rows } = loadSnapshot();
  const { api } = args;
  const bores = matching(rows, api).map(bore);
  const { source } = about;
  const result = {
    query: { api },
    found: bores.length > 0,
    bores,
    status_definitions_url: STATUS_URL,
    notes: [COORDINATE_NOTE, DEPTH_NOTE],
    source,
  };
  const warnings = [];
  if (!bores.length) {
    result.not_found = `API ${api} not found in the BSEE borehole snapshot`;
    warnings.push(`${result.not_found}. The snapshot holds ${about.rows} bores of the file retrieved ${source.retrieved}; a bore added later is not in it.`);
  }
  const masked = bores.filter(b => b.masked_in_source.length).map(b => b.api12);
  if (masked.length) {
    warnings.push(`BSEE masks depths of ${masked.join(', ')} (published as #####); `
      + 'those fields are null and named in masked_in_source.');
  }
  // The age is given in validity_range, not in result, so that a result stays the same from day to day.
  const age = ageDays(source.retrieved);
  return {
    result,
    method: 'The bore with this API-12, or every bore whose API-12 starts with the 10-digit API, in API order, is read from the '
      + 'pinned snapshot. Dates are rewritten as YYYY-MM-DD, depths read as integer feet and coordinates as decimal degrees; '
      + 'nothing else is changed.',
    references: [
      `BSEE, ${source.dataset}, ${source.address} (file dated ${source.member_modified.slice(0, 10)}, retrieved ${source.retrieved}); `
        + `terms ${source.terms_url}`,
      `Status codes: ${STATUS_URL}`,
    ],
    assumptions: ['Values are as BSEE publishes them; BSEE calls its data a working database in which errors may exist.'],
    validity_range: [
      `US Gulf bores in the BSEE borehole file retrieved ${source.retrieved}; the snapshot is ${age} days old `
        + 'on the day of this call. Status and depths change as BSEE updates the file.',
      'Not a legal document and not for navigation. The BSEE file layout omits the coordinate datum.',
    ],
    warnings,
  };
}

function crossCheck() {
  return null;
}

module.exports = {
  name: 'bsee_well_status',
  title: 'US Gulf wellbore status, dates, depths and location (BSEE)',
  description: 'Status, spud and total-depth dates, water depth, measured and true vertical depth, leases, area and block, and '
    + 'surface location of one US Gulf wellbore (API-12), or of every bore under a 10-digit API, from the BSEE borehole file.',
  inputSchema,
  crossCheck,
  compute,
  loadSnapshot,
  parseSnapshot,
  ageDays,
  portedFrom: ['worldenergydata.bsee.borehole_status.mcp_tool', 'worldenergydata.bsee.borehole_status.well_status'],
  portedPackage: 'worldenergydata',
  source: 'mcp-server/tools/bsee-well-status.js',
  links: {},
  evidence: {
    checked_against: {
      check_kind: 'independent code',
      comparator: 'worldenergydata.bsee.borehole_status.mcp_tool on the same rows (parity, every value exact except area and block, '
        + 'which are cut at the 2-character area of the BSEE layout where the engine splits on spaces) and the issue 917 golden '
        + 'row from BSEE: API 608124005900, status COM, spud 2013-02-24, water depth 5,189 ft, MD 23,217 ft, TVD 21,452 ft, WR 29, '
        + 'lease G16942.',
    },
    known_limits: [
      'Values as BSEE publishes them in a working database; errors may exist.',
      'The BSEE file layout omits the coordinate datum. Coordinates are unchanged.',
      'Masked depths (#####) are returned as null and named.',
      'A water depth published as 00000 (82 bores) is returned as 0 ft, as BSEE publishes it.',
      'The snapshot ends at its retrieval date; later status changes are not on file.',
    ],
  },
  example: { api: '608124005900' },
  catalog: {
    label: { text: 'US Gulf well status', intro: 'look up the status, dates and depths of a US Gulf wellbore' },
    page: {
      summary: 'Status, spud and total-depth dates, water, measured and vertical depth, leases and surface location of a US Gulf '
        + 'wellbore from the BSEE borehole file.',
      basis: 'BSEE Borehole raw data (5010.txt), pinned snapshot',
      example: 'What is the status and depth of the US Gulf wellbore with API number 608124005900?',
    },
  },
};
