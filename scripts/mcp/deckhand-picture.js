'use strict';

// Issue #543: the live rows of deckhand_status, made by npm run build from this release and never typed in.
//
//   names and row count  the registry the server serves (catalog.loadTools)
//   parity totals        the committed parity fixtures (tests/parity)
//   go-live dates        mcp-server/data/deckhand_live_dates.json, the one hand-kept input; a tool with no date
//                        there is shown as "date not recorded" and does not fail the build.
//                        node scripts/mcp/build-deckhand-status.js --dates fills the missing dates from git.
//
// build.js calls writePicture, which writes mcp-server/data/deckhand_status.built.json (not committed), reads it
// back and checks it against all three inputs. The deployed server reads the built totals. In a checkout the
// server calls buildPicture itself so changes to the parity fixtures take effect without a rebuild.

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const PARITY = path.join(ROOT, 'tests', 'parity');
const served = require(path.join(ROOT, 'mcp-server', 'deckhand-picture'));
const { validate } = require(path.join(ROOT, 'mcp-server', 'validate'));

const registry = () => require(path.join(ROOT, 'mcp-server', 'catalog')).loadTools();

/**
 * Parity cases per tool, from every committed parity fixture set: the per-tool directory tests/parity/mcp-parity/
 * (digitalmodel) and each tests/parity/mcp-parity-<package>.json (worldenergydata, assethold, ...).
 */
function parityTotals(dir = PARITY) {
  const { loadToolDir } = require(path.join(dir, 'fixture'));
  const sets = [loadToolDir(path.join(dir, 'mcp-parity'))];
  for (const file of fs.readdirSync(dir).filter(f => /^mcp-parity-[a-z0-9-]+\.json$/.test(f)).sort()) {
    sets.push(JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8')));
  }
  const totals = {};
  for (const set of sets) for (const [tool, entry] of Object.entries(set.tools)) totals[tool] = entry.cases.length;
  return totals;
}

/** The live picture of a release: one row [tool, date or null, parity total or null] per served tool. */
function buildPicture({ tools = registry(), totals = parityTotals(), dates = served.readDates() } = {}) {
  return {
    built_from: 'registry, parity fixtures and mcp-server/data/deckhand_live_dates.json',
    live_utc: dates.dates_utc,
    live: tools.map(tool => [tool.name, served.dateOf(dates, tool.name), totals[tool.name] ?? null]),
  };
}

/** Check a UTC minute and [name, date or null, nonnegative case count or null] rows against all build inputs. */
function pictureProblems(picture, options = {}) {
  if (!picture || !Array.isArray(picture.live)) return ['live: missing'];
  if (Object.prototype.toString.call(options) !== '[object Object]') return ['invalid picture options'];
  const invalid = validate({ type: 'object', additionalProperties: false, properties: {
    tools: served.TOOLS_SCHEMA, totals: { type: 'object' }, dates: { type: 'object' },
  } }, options);
  if (invalid) return [invalid];
  const { tools = registry(), totals = parityTotals(), dates = served.readDates() } = options;
  if (Object.prototype.toString.call(totals) !== '[object Object]') return ['totals: invalid'];
  if (Object.prototype.toString.call(dates?.dates) !== '[object Object]') return ['dates: missing'];
  const problems = [];
  if (!served.isUtcMinute(picture.live_utc)) problems.push(`live_utc: ${JSON.stringify(picture.live_utc)} is not a UTC minute`);
  else if (picture.live_utc !== dates.dates_utc) problems.push(`live_utc: ${picture.live_utc} differs from dates_utc ${dates.dates_utc}`);
  if (picture.live.length !== tools.length) {
    problems.push(`live: ${picture.live.length} rows in the picture, ${tools.length} tools served`);
  }
  const rows = new Map(picture.live.filter(Array.isArray).map(row => [row[0], row]));
  for (const tool of tools) {
    const row = rows.get(tool.name);
    if (!row) { problems.push(`${tool.name}: served but not in the picture`); continue; }
    rows.delete(tool.name);
    const hasCases = Object.hasOwn(totals, tool.name);
    const expected = hasCases ? totals[tool.name] : null;
    if (row[2] !== expected || (hasCases && (!Number.isSafeInteger(expected) || expected < 0))) {
      problems.push(`${tool.name}: parity total ${row[2]} in the picture, ${expected} in the fixtures`);
    }
    const dated = Object.hasOwn(dates.dates, tool.name);
    const since = dated ? dates.dates[tool.name] : null;
    if (row[1] !== null && !served.isDate(row[1])) problems.push(`${tool.name}: live date ${row[1]} is not a date`);
    else if (row[1] !== since || (dated && !served.isDate(since))) {
      problems.push(`${tool.name}: live date ${row[1]} in the picture, ${since} in the date record`);
    }
  }
  for (const name of rows.keys()) problems.push(`${name}: in the picture but not served`);
  return problems;
}

/** Make the picture, write it, read it back and check it against the served tools. Used by npm run build. */
function writePicture(file = served.BUILT_FILE, options = {}) {
  const picture = buildPicture(options);
  fs.writeFileSync(file, `${JSON.stringify(picture)}\n`);
  const problems = pictureProblems(JSON.parse(fs.readFileSync(file, 'utf8')), options);
  if (problems.length) throw new Error(`deckhand_status picture differs from the served tools:\n  ${problems.join('\n  ')}`);
  return picture;
}

module.exports = { PARITY, parityTotals, buildPicture, pictureProblems, writePicture };
