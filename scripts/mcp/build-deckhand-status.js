#!/usr/bin/env node
'use strict';

// Keeps the two committed inputs of the deckhand_status tool (issue #543). The live rows themselves are not kept
// here: npm run build makes them from the registry, the parity fixtures and the go-live dates
// (mcp-server/deckhand-picture.js), so a tool branch needs no snapshot changes.
//
//   node scripts/mcp/build-deckhand-status.js           read public GitHub state with `gh api`, write the snapshot of
//                                                       the in proof, in build and promised stages
//   node scripts/mcp/build-deckhand-status.js --dates   fill missing dates from full local Git history and refresh
//                                                       the built picture if present (no network)
//   node scripts/mcp/build-deckhand-status.js --check   check the snapshot, go-live dates and any existing build
//                                                       (--strict requires compression and every date on main)
//   node scripts/mcp/build-deckhand-status.js --summary compare with a previous snapshot on stdin
//
// The snapshot mcp-server/data/deckhand_status.json, dated by snapshot_utc:
//   in_proof  [tool, pull request, opened]      open pull requests here that add a file under mcp-server/tools/
//   in_build  [issue, engine repo, opened, goal] open issues labelled mcp-candidate in the public repos
//   promised  [issue, opened, goal]             open mcp-candidate issues of the digitalmodel programme #7286
//                                               that no Deckhand tool issue names yet
// The go-live dates mcp-server/data/deckhand_live_dates.json: for each tool, the UTC date of the first-parent commit
// of main that added its file at its current path. Tool branches leave dates pending until that commit exists.

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { isDeepStrictEqual } = require('node:util');
const { encodeSnapshot, decodeSnapshot } = require('../../mcp-server/status-snapshot');

const ROOT = path.join(__dirname, '..', '..');
const OUT = path.join(ROOT, 'mcp-server', 'data', 'deckhand_status.json');
const { DATES_FILE, BUILT_FILE, TOOLS_SCHEMA, isDate, isUtcMinute } = require(path.join(ROOT, 'mcp-server', 'deckhand-picture'));
const { validate } = require(path.join(ROOT, 'mcp-server', 'validate'));
// Parity cases per tool, from every committed parity fixture set (made in scripts/mcp/deckhand-picture.js).
const { parityTotals, pictureProblems, writePicture } = require('./deckhand-picture');
const TOOLS_DIR = 'mcp-server/tools';
const OWNER = 'vamseeachanta';
const SITE = 'aceengineer-website';
// Candidate repos; only those GitHub reports as public at build time are read.
const REPOS = [SITE, 'digitalmodel', 'worldenergydata', 'assetutilities', 'assethold', 'worldenergydata-wiki',
  'raw-to-knowledge-playbook', 'deckhand-sandbox'];
const PROGRAMME = 7286;
const MAX_BYTES = 4096;
const GOAL_CHARS = 48;
const STAGES = ['in_proof', 'in_build', 'promised'];
const RELEASE_REF = 'origin/main';
const NO_HISTORY = 'Dates require full origin/main history. Fetch origin/main and unshallow the checkout.';
const DATE_INPUTS = {
  tools: { ...TOOLS_SCHEMA, items: {
    ...TOOLS_SCHEMA.items, required: ['name', 'source'], properties: {
      ...TOOLS_SCHEMA.items.properties, source: { type: 'string', pattern: '^mcp-server/tools/[a-z0-9_-]+\\.js$' },
    },
  } },
  history: { type: ['object', 'null'], required: ['ref'], properties: {
    ref: { type: 'string', pattern: '^[A-Za-z0-9_./-]+$' },
  } },
};

const snakeName = file => path.basename(file, '.js').replace(/-/g, '_');
const utcMinute = iso => new Date(iso).toISOString().slice(0, 16) + 'Z';

function releaseTools(dir) {
  return require(path.join(ROOT, 'mcp-server', 'catalog')).loadTools(dir);
}

const git = (args, cwd) => execFileSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024,
  stdio: ['ignore', 'pipe', 'ignore'] }).trim();

/**
 * The release history: for each file under mcp-server/tools/, the UTC date of the first-parent commit of `ref`
 * that added it at that path (renames are not followed). null when the clone has no full history (a shallow
 * release clone), so dates cannot be proved there. Never substitute a branch tip. `added` maps a file to
 * its UTC date; `addedAt` maps it to the UTC minute of that commit, so a check can tell an addition made before the
 * dates were recorded from a later one on the same day.
 */
function releaseHistory() {
  const ref = RELEASE_REF;
  try {
    if (git(['rev-parse', '--is-shallow-repository'], ROOT) !== 'false') return null;
    const out = git(['log', ref, '--first-parent', '-m', '--no-renames', '--diff-filter=A', '--format=@%cI',
      '--name-only', '--', TOOLS_DIR], ROOT);
    const added = new Map();
    const addedAt = new Map();
    let at = null;
    for (const line of out.split('\n')) {
      if (line.startsWith('@')) at = utcMinute(line.slice(1));
      else if (line.trim()) { // newest first, so the oldest add wins
        added.set(line.trim(), at.slice(0, 10));
        addedAt.set(line.trim(), at);
      }
    }
    return { ref, head_utc: utcMinute(git(['log', '-1', '--format=%cI', ref], ROOT)), added, addedAt };
  } catch {
    return null;
  }
}

/** Sort dates and write one entry per line for review after a release. */
function serialiseDates(record) {
  const names = Object.keys(record.dates).sort();
  const rows = names.map(name => `    ${JSON.stringify(name)}: ${JSON.stringify(record.dates[name])}`);
  return `{\n  "dates_utc": ${JSON.stringify(record.dates_utc)},\n  "ref": ${JSON.stringify(record.ref)},\n`
    + `  "dates": {${rows.length ? `\n${rows.join(',\n')}\n  ` : ''}}\n}\n`;
}

/**
 * Fill a UTC date record from full first-parent history and registry tools with source paths.
 * Keep recorded dates, drop retired tools and leave unmerged additions pending.
 */
function fillDates(record, options = {}) {
  const invalid = validate({ type: 'object', additionalProperties: false, properties: DATE_INPUTS }, options);
  if (invalid || Object.prototype.toString.call(options) !== '[object Object]') throw new TypeError(invalid || 'invalid date options');
  const { history = releaseHistory(), tools = releaseTools() } = options;
  if (!history || !isUtcMinute(history.head_utc) || !(history.added instanceof Map)) throw new Error(NO_HISTORY);
  if (!isUtcMinute(record?.dates_utc) || record.ref !== history.ref
    || Object.prototype.toString.call(record.dates) !== '[object Object]') throw new TypeError('invalid date record');
  for (const [name, date] of Object.entries(record.dates)) {
    if (!isDate(date) || date > record.dates_utc.slice(0, 10)) throw new TypeError(`${name}: invalid go-live date`);
  }
  const served = new Set(tools.map(t => t.name));
  const dates = Object.fromEntries(Object.entries(record.dates).filter(([name]) => served.has(name)));
  const filled = [];
  for (const tool of tools) {
    const date = history.added.get(tool.source);
    if (!Object.hasOwn(dates, tool.name) && date) { dates[tool.name] = date; filled.push(tool.name); }
  }
  const updated = { dates_utc: filled.length ? history.head_utc : record.dates_utc, ref: history.ref, dates };
  const problems = checkDates(updated, { history, tools, strict: true });
  if (problems.length) throw new Error(problems.join('\n'));
  return {
    record: updated,
    filled,
    missing: tools.map(t => t.name).filter(name => !Object.hasOwn(dates, name)),
  };
}

/**
 * Problems of the committed go-live dates; an empty list when they hold. dates_utc must be a real UTC minute and each
 * recorded date a real calendar date on or before it, for a served tool. Where the full history is at hand, a recorded
 * date must be the one git gives, and a served tool whose file reached `ref` at or before dates_utc must have its
 * date recorded. A later addition must be absent, even on the recording day. Strict mode also flags
 * dates still pending after a merge. Both checks need full first-parent date and minute maps.
 */
function checkDates(record, options = {}) {
  if (Object.prototype.toString.call(record?.dates) !== '[object Object]') return ['dates: missing'];
  if (Object.prototype.toString.call(options) !== '[object Object]') return ['invalid date options'];
  const invalid = validate({ type: 'object', additionalProperties: false, properties: {
    ...DATE_INPUTS, strict: { type: 'boolean' },
  } }, options);
  if (invalid) return [invalid];
  const { history = releaseHistory(), tools = releaseTools() } = options;
  const problems = [];
  const at = record.dates_utc;
  if (!isUtcMinute(at)) problems.push(`dates_utc: ${JSON.stringify(at)} is not a UTC minute`);
  const served = new Set(tools.map(t => t.name));
  for (const [name, date] of Object.entries(record.dates)) {
    if (!served.has(name)) problems.push(`${name}: dated but not served`);
    if (!isDate(date)) problems.push(`${name}: ${JSON.stringify(date)} is not a calendar date`);
    else if (isUtcMinute(at) && date > at.slice(0, 10)) problems.push(`${name}: ${date} is after dates_utc ${at}`);
  }
  if (history === null) return problems.length ? problems : [NO_HISTORY];
  if (!isUtcMinute(at)) return problems;
  if (!(history.added instanceof Map) || !(history.addedAt instanceof Map)) {
    return [...problems, 'history: invalid addition maps'];
  }
  if (record.ref !== undefined && record.ref !== history.ref) problems.push('ref: does not match release history');
  if (history.head_utc !== undefined && (!isUtcMinute(history.head_utc) || at > history.head_utc)) {
    problems.push(`dates_utc: cannot verify ${at} against the head of ${history.ref}`);
  }
  for (const tool of tools) {
    const date = history.added.get(tool.source);
    const when = history.addedAt.get(tool.source);
    const recorded = record.dates[tool.name];
    if ((history.added.has(tool.source) || history.addedAt.has(tool.source)) && !isUtcMinute(when)) {
      problems.push(`${tool.name}: addition is not a UTC minute`);
    } else if (when && date !== when.slice(0, 10)) {
      problems.push(`${tool.name}: addition date and minute disagree`);
    } else if (recorded !== undefined && isDate(recorded) && recorded !== date) {
      problems.push(`${tool.name}: ${recorded} recorded, ${date ?? 'no addition'} in the release history (${history.ref})`);
    } else if (recorded === at.slice(0, 10) && when > at) {
      problems.push(`${tool.name}: reached ${history.ref} at ${when}, after dates_utc ${at}`);
    } else if (recorded === undefined && when && when <= at) {
      problems.push(`${tool.name}: no date recorded, but it reached ${history.ref} at ${when}, not after dates_utc ${at}`);
    } else if (options.strict && recorded === undefined && when) {
      problems.push(`${tool.name}: no date recorded after reaching ${history.ref} at ${when} (run --dates)`);
    }
  }
  return problems;
}

// A release record names origin/main. A branch cannot supply its own release history.
function checkReleaseDates(record, strict = false) {
  if (record?.ref !== RELEASE_REF) return [`ref: expected ${RELEASE_REF}`];
  return checkDates(record, { tools: releaseTools(), strict });
}

function writeDates() {
  const { record, filled, missing } = fillDates(JSON.parse(fs.readFileSync(DATES_FILE, 'utf8')));
  fs.writeFileSync(DATES_FILE, serialiseDates(record));
  if (fs.existsSync(BUILT_FILE)) writePicture();
  console.log(`${path.relative(ROOT, DATES_FILE)}: ${filled.length} filled${filled.length ? ` (${filled.join(', ')})` : ''}, `
    + `${missing.length} not recorded${missing.length ? ` (${missing.join(', ')})` : ''}`);
}

const serialize = stored => `${JSON.stringify(stored)}\n`;

/** Accept stored JSON or its exact bytes. Strict releases require Brotli columns. */
function checkSnapshot(stored, options = {}) {
  const invalid = validate({ type: 'object', additionalProperties: false, properties: {
    strict: { type: 'boolean' },
  } }, options);
  if (invalid || Object.prototype.toString.call(options) !== '[object Object]') return [invalid || 'invalid snapshot options'];
  const problems = [];
  let snapshot;
  try {
    const bytes = Buffer.isBuffer(stored) ? stored.length : Buffer.byteLength(serialize(stored));
    if (bytes >= MAX_BYTES) problems.push(`snapshot is ${bytes} bytes, limit ${MAX_BYTES}`);
    const data = Buffer.isBuffer(stored) ? JSON.parse(stored) : stored;
    if (options.strict || Object.hasOwn(data, 'columns_br')) {
      const error = validate({ type: 'object', additionalProperties: false, required: ['columns_br'], properties: {
        snapshot_utc: { type: 'string' }, repos: { type: 'array' },
        columns_br: { type: 'string', pattern: '^[A-Za-z0-9+/]+={0,2}$' },
      } }, data);
      if (error) return [...problems, error];
    }
    snapshot = decodeSnapshot(data);
  } catch {
    return [...problems, 'snapshot: invalid JSON or compressed columns_br'];
  }
  if (!isUtcMinute(snapshot.snapshot_utc)) problems.push('snapshot_utc: not a UTC minute');
  for (const stage of STAGES) if (!Array.isArray(snapshot[stage])) problems.push(`${stage}: missing`);
  // The opened date of each row: in_proof [tool, pr, opened], in_build [issue, engine, opened, goal], promised [issue, opened, goal].
  const OPENED = { in_proof: 2, in_build: 2, promised: 1 };
  const widths = { in_proof: 3, in_build: 4, promised: 3 };
  for (const stage of STAGES) {
    if (!Array.isArray(snapshot[stage])) continue;
    snapshot[stage].forEach((row, i) => {
      if (!Array.isArray(row) || !isDate(row[OPENED[stage]])) {
        problems.push(`${stage}[${i}]: opened is not a calendar date`);
      } else if (row.length !== widths[stage] || row.some((value, column) =>
        !(stage === 'in_build' && column === 1 && value === null) && (typeof value !== 'string' || !value.trim()))) {
        problems.push(`${stage}[${i}]: missing or invalid column`);
      }
    });
  }
  if (!Array.isArray(snapshot.repos)) problems.push('repos: missing');
  else if (validate({ type: 'object', properties: {
    repos: { type: 'array', items: { type: 'string', pattern: '^[a-zA-Z0-9_.-]+$' } },
  } }, snapshot)) problems.push('repos: invalid repository name');
  for (const key of Object.keys(snapshot)) {
    if (!['snapshot_utc', 'repos', ...STAGES].includes(key)) problems.push(`${key}: not a snapshot field (the build makes the live rows)`);
  }
  return problems;
}

// ---------------------------------------------------------------------------
// Build (needs `gh` with read access to public repositories)
// ---------------------------------------------------------------------------

const ghCli = route => JSON.parse(execFileSync('gh', ['api', route], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }));

function pages(gh, route) {
  const all = [];
  for (let page = 1; ; page += 1) {
    const batch = gh(`${route}${route.includes('?') ? '&' : '?'}per_page=100&page=${page}`);
    all.push(...batch);
    if (batch.length < 100) return all;
  }
}

const shortGoal = title => {
  // Drop a lead-in such as "Deckhand tool: " or "Foundation algorithm: ".
  const goal = title.replace(/^[A-Za-z][A-Za-z -]{2,38}:\s+/, '').replace(/\s*\(from [^)]*\)\s*$/, '');
  return goal.length > GOAL_CHARS ? `${goal.slice(0, GOAL_CHARS - 1).trimEnd()}…` : goal;
};

/**
 * Visibility of a repository. The CI job token reads only public repositories of other names, and GitHub answers
 * 404 for a private one, so 404 means "not public" here; any other failure stops the build.
 */
function isPublic(gh, repo) {
  try {
    return gh(`repos/${OWNER}/${repo}`).visibility === 'public';
  } catch (err) {
    if (/HTTP 404/.test(String(err.stderr || ''))) return false;
    throw err;
  }
}

/** Optional GitHub reader, JSON output path and log callback. Validate before any I/O. */
function build(options = {}) {
  const invalid = validate({ type: 'object', additionalProperties: false, properties: {
    gh: { type: 'function' }, log: { type: 'function' }, out: { type: 'string', pattern: '^[^\\0]+\\.json$' },
  } }, options);
  if (invalid || Object.prototype.toString.call(options) !== '[object Object]') throw new TypeError(invalid || 'invalid build options');
  const { gh = ghCli, out = OUT, log = console.log } = options;
  const released = new Set(releaseTools().map(tool => tool.name));
  const repos = REPOS.filter(repo => isPublic(gh, repo));

  const inProof = [];
  const referenced = new Set();
  for (const pr of pages(gh, `repos/${OWNER}/${SITE}/pulls?state=open`)) {
    const added = pages(gh, `repos/${OWNER}/${SITE}/pulls/${pr.number}/files`)
      .filter(f => f.status === 'added' && /^mcp-server\/tools\/[^/]+\.js$/.test(f.filename) && !f.filename.endsWith('common.js'))
      // A stale pull request can add a tool that reached main another way; that tool is live, not in proof.
      .filter(f => !released.has(snakeName(f.filename)));
    if (!added.length) continue;
    for (const f of added) inProof.push([snakeName(f.filename), `${SITE}#${pr.number}`, pr.created_at.slice(0, 10)]);
    for (const m of `${pr.title} ${pr.body || ''}`.matchAll(/#(\d+)\b/g)) referenced.add(`${SITE}#${m[1]}`);
  }

  const issues = repos.flatMap(repo => pages(gh, `repos/${OWNER}/${repo}/issues?state=open&labels=mcp-candidate`)
    .filter(i => !i.pull_request).map(i => ({ repo, ...i })));
  const named = new Set();
  for (const i of issues) {
    const from = i.title.match(/\(from ([a-z0-9-]+)#(\d+)\)/);
    if (i.repo === SITE && from) named.add(`${from[1]}#${from[2]}`);
  }
  const inBuild = [];
  const promised = [];
  for (const i of issues) {
    const ref = `${i.repo}#${i.number}`;
    if (referenced.has(ref) || named.has(ref)) continue;
    const opened = i.created_at.slice(0, 10);
    const inProgramme = i.repo === 'digitalmodel' && new RegExp(`#${PROGRAMME}\\b`).test(i.body || '');
    if (inProgramme) { promised.push([ref, opened, shortGoal(i.title)]); continue; }
    const from = i.title.match(/\(from ([a-z0-9-]+)#\d+\)/);
    const engine = i.repo !== SITE ? i.repo : from ? from[1] : null;
    inBuild.push([ref, engine, opened, shortGoal(i.title)]);
  }

  const stored = encodeSnapshot({
    snapshot_utc: new Date().toISOString().slice(0, 16) + 'Z',
    repos,
    in_proof: inProof,
    in_build: inBuild,
    promised,
  });
  const data = Buffer.from(serialize(stored));
  const problems = checkSnapshot(data, { strict: true });
  if (problems.length) { throw new Error(problems.join('\n')); }
  fs.writeFileSync(out, data);
  log(`wrote ${path.relative(ROOT, out)}: ${data.length} bytes, `
    + `${inProof.length} in proof, ${inBuild.length} in build, ${promised.length} promised`);
}

// Compare stored GitHub stages, ignoring snapshot time. Live rows belong to the registry.
function summary(current, committed) {
  // Older snapshots also stored live rows. Compare only the three GitHub stages.
  const { live: legacy, ...older } = decodeSnapshot(committed);
  const problems = [...checkSnapshot(current), ...checkSnapshot(encodeSnapshot(older))];
  if (problems.length) throw new Error(problems.join('\n'));
  const { snapshot_utc, ...stages } = decodeSnapshot(current);
  const { snapshot_utc: previousTime, ...previous } = older;
  const counts = `${stages.in_proof.length} in proof, `
    + `${stages.in_build.length} in build, ${stages.promised.length} promised`;
  const comparison = isDeepStrictEqual(stages, previous)
    ? 'The stages match the committed snapshot.'
    : 'The stages differ from the committed snapshot. Review the artifact before updating the release data.';
  return `Snapshot ${snapshot_utc} with ${counts} (${Buffer.byteLength(serialize(current))} bytes).\n\n${comparison}`;
}

if (require.main === module) {
  if (process.argv.includes('--check')) {
    const strict = process.argv.includes('--strict');
    const problems = checkSnapshot(fs.readFileSync(OUT), { strict });
    problems.push(...checkReleaseDates(JSON.parse(fs.readFileSync(DATES_FILE, 'utf8')), strict));
    if (fs.existsSync(BUILT_FILE)) problems.push(...pictureProblems(JSON.parse(fs.readFileSync(BUILT_FILE, 'utf8'))));
    for (const p of problems) console.error(p);
    process.exit(problems.length ? 1 : 0);
  } else if (process.argv.includes('--summary')) {
    console.log(summary(JSON.parse(fs.readFileSync(OUT, 'utf8')), JSON.parse(fs.readFileSync(0, 'utf8'))));
  } else if (process.argv.includes('--dates')) {
    writeDates();
  } else if (process.argv.length === 2) {
    build();
  } else {
    throw new Error('Expected --check [--strict], --dates or --summary');
  }
}

module.exports = { build, checkSnapshot, checkDates, checkReleaseDates, releaseHistory, fillDates, serialiseDates, parityTotals, summary, OUT };
