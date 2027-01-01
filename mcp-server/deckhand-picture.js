'use strict';

// Issue #543: where the deckhand_status tool finds its live rows. npm run build makes them from the registry, the
// parity fixtures and the committed go-live dates (scripts/mcp/deckhand-picture.js) and writes them to BUILT_FILE,
// under mcp-server/ so that vercel.json bundles it with the function. A checkout can change independently of its
// last build. Read its current fixtures on each call, keeping the deployed bundle free of test files.

const fs = require('fs');
const path = require('path');
const { validate } = require('./validate');

const DATA = path.join(__dirname, 'data');
const DATES_FILE = path.join(DATA, 'deckhand_live_dates.json');
const BUILT_FILE = path.join(DATA, 'deckhand_status.built.json');
const NOT_RECORDED = 'date not recorded';
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const UTC_MINUTE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}Z$/;
const TOOLS_SCHEMA = {
  type: 'array',
  items: { type: 'object', required: ['name'], properties: { name: { type: 'string', pattern: '^[a-z][a-z0-9_]*$' } } },
};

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
const MAKER = ['..', 'scripts', 'mcp', 'deckhand-picture.js'];

/** Accept registry tools and a UTC minute with a calendar-date map. Return null outside a source checkout. */
function inMemoryPicture(tools, dates) {
  const invalid = validate({ type: 'object', properties: { tools: TOOLS_SCHEMA } }, { tools });
  if (invalid) throw new TypeError(invalid);
  if (!isUtcMinute(dates?.dates_utc)) throw new Error(`deckhand_status: live_utc ${JSON.stringify(dates?.dates_utc)} is not a UTC minute`);
  if (Object.prototype.toString.call(dates.dates) !== '[object Object]') throw new TypeError('deckhand_status: missing dates');
  for (const [name, date] of Object.entries(dates.dates)) {
    if (!isDate(date)) throw new Error(`${name}: invalid go-live date`);
  }
  const file = path.join(__dirname, ...MAKER);
  if (!fs.existsSync(file)) return null;
  const maker = require(file);
  return fs.existsSync(maker.PARITY) ? maker.buildPicture({ tools, dates }) : null;
}

/**
 * The live rows for the served tools: { live_utc, rows: Map(name -> { since, total }), unbuilt: [names] }.
 * Accepts registry tools with snake_case names, a picture path and the committed UTC minute and date map.
 * A checkout uses the current fixtures. The deployed function has only the checked build for parity. Both read
 * the dates from the same record, even if the build predates it. Missing parity rows are named in `unbuilt`.
 */
function loadPicture(tools, options = {}) {
  if (Object.prototype.toString.call(options) !== '[object Object]') throw new TypeError('deckhand_status: invalid options');
  const invalid = validate({ type: 'object', additionalProperties: false, properties: {
    file: { type: 'string', pattern: '\\S' }, dates: { type: 'object' },
  } }, options);
  if (invalid) throw new TypeError(invalid);
  const { file = BUILT_FILE, dates = readDates() } = options;
  const built = inMemoryPicture(tools, dates) ?? (fs.existsSync(file)
    ? JSON.parse(fs.readFileSync(file, 'utf8')) : { live_utc: dates.dates_utc, live: [] });
  if (!isUtcMinute(built.live_utc)) throw new Error(`deckhand_status: live_utc ${JSON.stringify(built.live_utc)} is not a UTC minute`);
  const totals = new Map(built.live.map(([name, , total]) => [name, total]));
  const rows = new Map();
  const unbuilt = [];
  for (const tool of tools) {
    const since = dateOf(dates, tool.name);
    const total = totals.has(tool.name) ? totals.get(tool.name) : null;
    if (total !== null && (!Number.isSafeInteger(total) || total < 0)) throw new Error(`${tool.name}: invalid parity total`);
    rows.set(tool.name, { since, total });
    if (!totals.has(tool.name)) unbuilt.push(tool.name);
  }
  return { live_utc: dates.dates_utc, rows, unbuilt };
}

module.exports = { DATES_FILE, BUILT_FILE, TOOLS_SCHEMA, inMemoryPicture, NOT_RECORDED, DATE, UTC_MINUTE, isDate, isUtcMinute, readDates, dateOf, loadPicture };
