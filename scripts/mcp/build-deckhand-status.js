#!/usr/bin/env node
'use strict';

// Builds mcp-server/data/deckhand_status.json, the picture read by the deckhand_status tool (issue #543).
//
//   node scripts/mcp/build-deckhand-status.js           rebuild the live rows, and read the GitHub stages with `gh api`
//   node scripts/mcp/build-deckhand-status.js --live    rebuild only the live rows (no network); run it in every pull
//                                                       request that adds, renames or removes a tool
//   node scripts/mcp/build-deckhand-status.js --check   check the committed picture against this release (no network)
//
// The live rows are built from the registry the server serves, never typed in:
//   live      [tool, live_since, parity_total]  one row per tool of loadTools(); live_since: UTC date of the
//                                               first-parent commit of main that added the tool file at its
//                                               current path (the release history: main is what is deployed);
//                                               null while the file is not on main; parity_total: cases in the
//                                               committed parity fixtures, null when the tool has none
//   live_utc  committer time of the main commit the live rows were read from
// The GitHub stages need `gh` and are dated by snapshot_utc:
//   in_proof  [tool, pull request, opened]      open pull requests here that add a file under mcp-server/tools/
//   in_build  [issue, engine repo, opened, goal] open issues labelled mcp-candidate in the public repos
//   promised  [issue, opened, goal]             open mcp-candidate issues of the digitalmodel programme #7286
//                                               that no Deckhand tool issue names yet
// Method references and edition basis come from the tool modules at call time.
//
// build.js runs checkSnapshot before it renders anything, so a release whose live rows differ from the
// registry (a tool missing or extra, a parity total or a live date out of date) fails to build.

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..', '..');
const OUT = path.join(ROOT, 'mcp-server', 'data', 'deckhand_status.json');
const TOOLS_DIR = 'mcp-server/tools';
const OWNER = 'vamseeachanta';
const SITE = 'aceengineer-website';
// Candidate repos; only those GitHub reports as public at build time are read.
const REPOS = [SITE, 'digitalmodel', 'worldenergydata', 'assetutilities', 'assethold', 'worldenergydata-wiki',
  'raw-to-knowledge-playbook', 'deckhand-sandbox'];
const PROGRAMME = 7286;
// 52 live rows filled the first 4 kB limit; 16 kB leaves room for about 300 tools.
const MAX_BYTES = 16384;
const GOAL_CHARS = 48;
const UTC_MINUTE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}Z$/;

const snakeName = file => path.basename(file, '.js').replace(/-/g, '_');
const utcMinute = iso => new Date(iso).toISOString().slice(0, 16) + 'Z';

/** Parity cases per tool, from the committed parity fixtures. */
function parityTotals() {
  const { loadToolDir } = require(path.join(ROOT, 'tests', 'parity', 'fixture'));
  const totals = {};
  const digitalmodel = loadToolDir(path.join(ROOT, 'tests', 'parity', 'mcp-parity'));
  for (const [tool, entry] of Object.entries(digitalmodel.tools)) totals[tool] = entry.cases.length;
  const worldenergydata = JSON.parse(fs.readFileSync(path.join(ROOT, 'tests', 'parity', 'mcp-parity-worldenergydata.json'), 'utf8'));
  for (const [tool, entry] of Object.entries(worldenergydata.tools)) totals[tool] = entry.cases.length;
  return totals;
}

function releaseTools() {
  return require(path.join(ROOT, 'mcp-server', 'catalog')).loadTools();
}

const git = (args, cwd) => execFileSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024,
  stdio: ['ignore', 'pipe', 'ignore'] }).trim();

/**
 * The release history: for each file under mcp-server/tools/, the UTC date of the first-parent commit of `ref`
 * that added it at that path (renames are not followed). null when the clone has no full history (a shallow
 * release clone), so dates cannot be proved there. `ref` defaults to origin/main, else HEAD.
 */
function releaseHistory({ cwd = ROOT, ref = process.env.DECKHAND_STATUS_REF } = {}) {
  try {
    if (git(['rev-parse', '--is-shallow-repository'], cwd) !== 'false') return null;
    if (!ref) {
      try { git(['rev-parse', '--verify', '-q', 'origin/main'], cwd); ref = 'origin/main'; } catch { ref = 'HEAD'; }
    }
    const out = git(['log', ref, '--first-parent', '-m', '--no-renames', '--diff-filter=A', '--format=@%cI',
      '--name-only', '--', TOOLS_DIR], cwd);
    const added = new Map();
    let date = null;
    for (const line of out.split('\n')) {
      if (line.startsWith('@')) date = new Date(line.slice(1)).toISOString().slice(0, 10);
      else if (line.trim()) added.set(line.trim(), date); // newest first, so the oldest add wins
    }
    return { ref, head_utc: utcMinute(git(['log', '-1', '--format=%cI', ref], cwd)), added };
  } catch {
    return null;
  }
}

/** The live rows of this release, built from the registry, the release history and the parity fixtures. */
function liveRows(history = releaseHistory()) {
  if (!history) throw new Error('no full git history: the live dates cannot be read (git fetch --unshallow)');
  const totals = parityTotals();
  return releaseTools().map(tool => [tool.name, history.added.get(tool.source) ?? null, totals[tool.name] ?? null]);
}

/**
 * Problems of a picture against this release; an empty list when it matches. The live rows must name exactly the
 * tools of this release with their parity totals; where the full history is at hand, every live date must be the
 * date the release history gives. A null date is a problem only where the history dates the tool before
 * live_utc (the rows were built after the tool reached main, so the date was known).
 */
function checkSnapshot(snapshot, { history = releaseHistory() } = {}) {
  const problems = [];
  for (const field of ['snapshot_utc', 'live_utc']) {
    if (!UTC_MINUTE.test(snapshot[field] || '')) problems.push(`${field}: not a UTC minute`);
  }
  for (const stage of ['live', 'in_proof', 'in_build', 'promised']) {
    if (!Array.isArray(snapshot[stage])) problems.push(`${stage}: missing`);
  }
  if (problems.length) return problems;
  const totals = parityTotals();
  const tools = releaseTools();
  if (snapshot.live.length !== tools.length) {
    problems.push(`live: ${snapshot.live.length} rows in the picture, ${tools.length} tools in the release`);
  }
  const liveDay = snapshot.live_utc.slice(0, 10);
  const rows = new Map(snapshot.live.map(row => [row[0], row]));
  for (const tool of tools) {
    const row = rows.get(tool.name);
    if (!row) { problems.push(`${tool.name}: in the release but not in the picture`); continue; }
    rows.delete(tool.name);
    const expected = totals[tool.name] ?? null;
    if (row[2] !== expected) problems.push(`${tool.name}: parity total ${row[2]} in the picture, ${expected} in the fixtures`);
    if (row[1] !== null && !(/^\d{4}-\d{2}-\d{2}$/.test(row[1]) && row[1] <= liveDay)) {
      problems.push(`${tool.name}: live_since ${row[1]} is not a date on or before live_utc`);
    }
    if (!history) continue;
    const dated = history.added.get(tool.source) ?? null;
    if (row[1] !== null && row[1] !== dated) {
      problems.push(`${tool.name}: live since ${row[1]} in the picture, ${dated} in the release history (${history.ref})`);
    } else if (row[1] === null && dated !== null && dated < liveDay) {
      problems.push(`${tool.name}: no live date in the picture, ${dated} in the release history (${history.ref})`);
    }
  }
  for (const name of rows.keys()) problems.push(`${name}: in the picture but not in the release`);
  const bytes = Buffer.byteLength(serialise(snapshot));
  if (bytes >= MAX_BYTES) problems.push(`picture is ${bytes} bytes, limit ${MAX_BYTES}`);
  if (problems.length) problems.push('fix: node scripts/mcp/build-deckhand-status.js --live');
  return problems;
}

/** One row per line, so that two pull requests that each add a tool merge without a conflict. */
function serialise(snapshot) {
  const keys = ['snapshot_utc', 'live_utc', 'repos', 'live', 'in_proof', 'in_build', 'promised'];
  const lines = keys.map(key => {
    const value = snapshot[key];
    if (!Array.isArray(value) || !value.length || !Array.isArray(value[0])) return `  ${JSON.stringify(key)}: ${JSON.stringify(value)}`;
    return `  ${JSON.stringify(key)}: [\n${value.map(row => `    ${JSON.stringify(row)}`).join(',\n')}\n  ]`;
  });
  return `{\n${lines.join(',\n')}\n}\n`;
}

function writeSnapshot(snapshot) {
  const problems = checkSnapshot(snapshot);
  if (problems.length) throw new Error(problems.join('\n'));
  fs.writeFileSync(OUT, serialise(snapshot));
}

/** Rebuild the live rows and live_utc only; the GitHub stages and snapshot_utc are kept. */
function buildLive() {
  const history = releaseHistory();
  const live = liveRows(history);
  const old = JSON.parse(fs.readFileSync(OUT, 'utf8'));
  // A pull request that only adds undated rows keeps live_utc, so two such pull requests do not conflict on it.
  const before = new Map((old.live || []).map(([name, since]) => [name, since]));
  const sameDates = old.live_utc && live.every(([name, since]) => since === null || before.get(name) === since);
  writeSnapshot({ ...old, live_utc: sameDates ? old.live_utc : history.head_utc, live });
  console.log(`wrote ${path.relative(ROOT, OUT)}: ${live.length} live (${live.filter(r => r[1] === null).length} not yet on ${history.ref})`);
}

// ---------------------------------------------------------------------------
// Build (needs `gh` with read access to public repositories)
// ---------------------------------------------------------------------------

const gh = route => JSON.parse(execFileSync('gh', ['api', route], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }));

function pages(route) {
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

function build() {
  const history = releaseHistory();
  const live = liveRows(history);
  const released = new Set(live.map(([name]) => name));
  const repos = REPOS.filter(repo => gh(`repos/${OWNER}/${repo}`).visibility === 'public');

  const inProof = [];
  const referenced = new Set();
  for (const pr of pages(`repos/${OWNER}/${SITE}/pulls?state=open`)) {
    const added = pages(`repos/${OWNER}/${SITE}/pulls/${pr.number}/files`)
      .filter(f => f.status === 'added' && /^mcp-server\/tools\/[^/]+\.js$/.test(f.filename) && !f.filename.endsWith('common.js'))
      // A stale pull request can add a tool that reached main another way; that tool is live, not in proof.
      .filter(f => !released.has(snakeName(f.filename)));
    if (!added.length) continue;
    for (const f of added) inProof.push([snakeName(f.filename), `${SITE}#${pr.number}`, pr.created_at.slice(0, 10)]);
    for (const m of `${pr.title} ${pr.body || ''}`.matchAll(/#(\d+)\b/g)) referenced.add(`${SITE}#${m[1]}`);
  }

  const issues = repos.flatMap(repo => pages(`repos/${OWNER}/${repo}/issues?state=open&labels=mcp-candidate`)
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

  const snapshot = {
    snapshot_utc: new Date().toISOString().slice(0, 16) + 'Z',
    live_utc: history.head_utc,
    repos,
    live,
    in_proof: inProof,
    in_build: inBuild,
    promised,
  };
  writeSnapshot(snapshot);
  console.log(`wrote ${path.relative(ROOT, OUT)}: ${Buffer.byteLength(serialise(snapshot))} bytes, `
    + `${live.length} live, ${inProof.length} in proof, ${inBuild.length} in build, ${promised.length} promised`);
}

if (require.main === module) {
  if (process.argv.includes('--check')) {
    const problems = checkSnapshot(JSON.parse(fs.readFileSync(OUT, 'utf8')));
    for (const p of problems) console.error(p);
    process.exit(problems.length ? 1 : 0);
  }
  if (process.argv.includes('--live')) buildLive();
  else build();
}

module.exports = { checkSnapshot, releaseHistory, liveRows, serialise, OUT };
