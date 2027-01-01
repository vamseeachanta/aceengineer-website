'use strict';

// Issue #543: where the deckhand_status tool finds its live rows. npm run build makes them from the registry, the
// parity fixtures and the committed go-live dates (scripts/mcp/deckhand-picture.js) and writes them to BUILT_FILE,
// under mcp-server/ so that vercel.json bundles it with the function. When that file is missing (a checkout or CI job
// that did not run the build), the rows are made in memory by the same function the build uses, so no caller meets a
// missing file. That maker is loaded only then, by a computed path, so the deployed bundle stays free of test files.

const fs = require('fs');
const path = require('path');

const DATA = path.join(__dirname, 'data');
const DATES_FILE = path.join(DATA, 'deckhand_live_dates.json');
const BUILT_FILE = path.join(DATA, 'deckhand_status.built.json');
const NOT_RECORDED = 'date not recorded';
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const UTC_MINUTE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}Z$/;

// A text date or UTC minute is accepted only when it names a real calendar day and clock time: it must read back
// unchanged, so 2026-02-30 and 16:73Z are refused (Date.parse would roll them over or give NaN). Anything that is not
// a string (null, a number, a boolean, a Date) is refused.
const readsBack = (text, iso, length) => {
  const time = Date.parse(iso);
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, length) === text.slice(0, length);
};
const isDate = text => typeof text === 'string' && DATE.test(text) && readsBack(text, `${text}T00:00:00Z`, 10);
const isUtcMinute = text => typeof text === 'string' && UTC_MINUTE.test(text) && readsBack(text, text.replace('Z', ':00Z'), 16);

/** The committed go-live dates: { dates_utc, ref, dates: { tool: 'YYYY-MM-DD' } }. */
function readDates(file = DATES_FILE) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

const dateOf = (dates, name) => (isDate(dates.dates[name]) ? dates.dates[name] : null);

// The maker of the build (scripts/mcp/deckhand-picture.js), outside mcp-server/ so Vercel does not bundle it.
const MAKER = ['..', 'scripts', 'mcp', 'deckhand-picture'];

/** The picture npm run build would write, made now; no rows when the maker or its fixtures are not present. */
function inMemoryPicture(tools, dates) {
  let maker;
  try {
    maker = require(path.join(__dirname, ...MAKER));
  } catch (error) {
    if (error.code !== 'MODULE_NOT_FOUND') throw error;
    return { live_utc: dates.dates_utc, live: [] };
  }
  return maker.buildPicture({ tools, dates });
}

/**
 * The live rows for the served tools: { live_utc, rows: Map(name -> { since, total }), unbuilt: [names] }.
 * Rows come from the built picture, or, when the built file is missing, from the same picture made in memory. A served
 * tool the picture lacks (a tool added after the build) takes its date from the committed dates and has its parity not
 * established; it is named in `unbuilt`.
 */
function loadPicture(tools, { file = BUILT_FILE, dates = readDates() } = {}) {
  const built = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : inMemoryPicture(tools, dates);
  // A bad live_utc would make every window count silently zero, so it is refused here, on both paths.
  if (!isUtcMinute(built.live_utc)) throw new Error(`deckhand_status: live_utc ${JSON.stringify(built.live_utc)} is not a UTC minute`);
  const byName = new Map(built.live.map(([name, since, total]) => [name, { since, total }]));
  const rows = new Map();
  const unbuilt = [];
  for (const tool of tools) {
    if (byName.has(tool.name)) { rows.set(tool.name, byName.get(tool.name)); continue; }
    rows.set(tool.name, { since: dateOf(dates, tool.name), total: null });
    unbuilt.push(tool.name);
  }
  return { live_utc: built.live_utc, rows, unbuilt };
}

module.exports = { DATES_FILE, BUILT_FILE, inMemoryPicture, NOT_RECORDED, DATE, UTC_MINUTE, isDate, isUtcMinute, readDates, dateOf, loadPicture };
