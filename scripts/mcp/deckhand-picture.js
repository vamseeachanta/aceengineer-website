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
// back and fails the build when it differs from the served tools. The server reads that file
// (mcp-server/deckhand-picture.js), so the picture is always that of the release being built; where the file is
// missing (no build run), the server calls buildPicture itself, so both paths make the same rows.

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const PARITY = path.join(ROOT, 'tests', 'parity');
const served = require(path.join(ROOT, 'mcp-server', 'deckhand-picture'));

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

/** Problems of a picture against the served tools and the parity fixtures; an empty list when it matches. */
function pictureProblems(picture, { tools = registry(), totals = parityTotals() } = {}) {
  if (!picture || !Array.isArray(picture.live)) return ['live: missing'];
  const problems = [];
  if (!served.isUtcMinute(picture.live_utc)) problems.push(`live_utc: ${JSON.stringify(picture.live_utc)} is not a UTC minute`);
  if (picture.live.length !== tools.length) {
    problems.push(`live: ${picture.live.length} rows in the picture, ${tools.length} tools served`);
  }
  const rows = new Map(picture.live.map(row => [row[0], row]));
  for (const tool of tools) {
    const row = rows.get(tool.name);
    if (!row) { problems.push(`${tool.name}: served but not in the picture`); continue; }
    rows.delete(tool.name);
    const expected = totals[tool.name] ?? null;
    if (row[2] !== expected) problems.push(`${tool.name}: parity total ${row[2]} in the picture, ${expected} in the fixtures`);
    if (row[1] !== null && !served.isDate(row[1])) problems.push(`${tool.name}: live date ${row[1]} is not a date`);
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

module.exports = { parityTotals, buildPicture, pictureProblems, writePicture };
