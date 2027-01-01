#!/usr/bin/env node
'use strict';

// Builds mcp-server/data/deckhand_status.json, the snapshot read by the deckhand_status tool (issue #543).
//
//   node scripts/mcp/build-deckhand-status.js           read public GitHub state with `gh api` and write the snapshot
//   node scripts/mcp/build-deckhand-status.js --check   check the committed snapshot against this release (no network);
//                                                       add --strict at release time to require every tool in it
//   node scripts/mcp/build-deckhand-status.js --summary compare with a previous snapshot on stdin
//
// Run it at release time, never per call. The snapshot holds only what the release tree cannot give:
//   live      [tool, live_since, parity_total]  live_since: date the tool file first reached main
//   in_proof  [tool, pull request, opened]      open pull requests here that add a file under mcp-server/tools/
//   in_build  [issue, engine repo, opened, goal] open issues labelled mcp-candidate in the public repos
//   promised  [issue, opened, goal]             open mcp-candidate issues of the digitalmodel programme #7286
//                                               that no Deckhand tool issue names yet
// Method references and edition basis come from the tool modules at call time.

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { isDeepStrictEqual } = require('node:util');
const { encodeSnapshot, decodeSnapshot } = require('../../mcp-server/status-snapshot');

const ROOT = path.join(__dirname, '..', '..');
const OUT = path.join(ROOT, 'mcp-server', 'data', 'deckhand_status.json');
const OWNER = 'vamseeachanta';
const SITE = 'aceengineer-website';
// Candidate repos; only those GitHub reports as public at build time are read.
const REPOS = [SITE, 'digitalmodel', 'worldenergydata', 'assetutilities', 'assethold', 'worldenergydata-wiki',
  'raw-to-knowledge-playbook', 'deckhand-sandbox'];
const PROGRAMME = 7286;
const MAX_BYTES = 4096;
const GOAL_CHARS = 48;

const snakeName = file => path.basename(file, '.js').replace(/-/g, '_');

/**
 * Parity cases per tool, from every committed parity fixture set: the per-tool directory tests/parity/mcp-parity/
 * (digitalmodel) and each tests/parity/mcp-parity-<package>.json (worldenergydata, assethold, ...).
 */
function parityTotals() {
  const dir = path.join(ROOT, 'tests', 'parity');
  const { loadToolDir } = require(path.join(dir, 'fixture'));
  const sets = [loadToolDir(path.join(dir, 'mcp-parity'))];
  for (const file of fs.readdirSync(dir).filter(f => /^mcp-parity-[a-z0-9-]+\.json$/.test(f)).sort()) {
    sets.push(JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8')));
  }
  const totals = {};
  for (const set of sets) for (const [tool, entry] of Object.entries(set.tools)) totals[tool] = entry.cases.length;
  return totals;
}

function releaseTools() {
  return require(path.join(ROOT, 'mcp-server', 'catalog')).loadTools();
}

const serialize = stored => `${JSON.stringify(stored)}\n`;

/**
 * Problems of a snapshot against this release; an empty list when it matches. A tool newer than the snapshot is a
 * problem only with `strict` (the release check), so that adding a tool stays a files-only change.
 */
function checkSnapshot(stored, { strict = false } = {}) {
  const problems = [];
  const bytes = Buffer.isBuffer(stored) ? stored.length : Buffer.byteLength(serialize(stored));
  const snapshot = decodeSnapshot(Buffer.isBuffer(stored) ? JSON.parse(stored) : stored);
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}Z$/.test(snapshot.snapshot_utc || '')) problems.push('snapshot_utc: not a UTC minute');
  for (const stage of ['live', 'in_proof', 'in_build', 'promised']) {
    if (!Array.isArray(snapshot[stage])) problems.push(`${stage}: missing`);
  }
  if (problems.length) return problems;
  const totals = parityTotals();
  const rows = new Map(snapshot.live.map(row => [row[0], row]));
  for (const tool of releaseTools()) {
    const row = rows.get(tool.name);
    if (!row) { if (strict) problems.push(`${tool.name}: in the release but not in the snapshot`); continue; }
    const expected = totals[tool.name] ?? null;
    if (row[2] !== expected) problems.push(`${tool.name}: parity total ${row[2]} in the snapshot, ${expected} in the fixtures`);
    rows.delete(tool.name);
  }
  for (const name of rows.keys()) problems.push(`${name}: in the snapshot but not in the release`);
  if (bytes >= MAX_BYTES) problems.push(`snapshot is ${bytes} bytes, limit ${MAX_BYTES}`);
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

/**
 * Date the tool file first reached main, from the GitHub commit list of that path (a shallow local clone would
 * date every older file to its boundary commit). null for a tool not yet on main.
 */
function liveSince(gh, tool) {
  const commits = pages(gh, `repos/${OWNER}/${SITE}/commits?sha=main&path=${encodeURIComponent(tool.source)}`);
  return commits.length ? commits[commits.length - 1].commit.committer.date.slice(0, 10) : null;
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

function build({ gh = ghCli, out = OUT, log = console.log } = {}) {
  const totals = parityTotals();
  const live = releaseTools().map(tool => [tool.name, liveSince(gh, tool), totals[tool.name] ?? null]);
  const released = new Set(live.map(([name]) => name));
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
    live,
    in_proof: inProof,
    in_build: inBuild,
    promised,
  });
  const data = Buffer.from(serialize(stored));
  const problems = checkSnapshot(data, { strict: true });
  if (problems.length) { throw new Error(problems.join('\n')); }
  fs.writeFileSync(out, data);
  log(`wrote ${path.relative(ROOT, out)}: ${data.length} bytes, `
    + `${live.length} live, ${inProof.length} in proof, ${inBuild.length} in build, ${promised.length} promised`);
}

function summary(current, committed) {
  const { snapshot_utc, ...stages } = decodeSnapshot(current);
  const { snapshot_utc: previousTime, ...previous } = decodeSnapshot(committed);
  const counts = `${stages.live.length} live, ${stages.in_proof.length} in proof, `
    + `${stages.in_build.length} in build, ${stages.promised.length} promised`;
  const comparison = isDeepStrictEqual(stages, previous)
    ? 'The stages match the committed snapshot.'
    : 'The stages differ from the committed snapshot. Review the artifact and regenerate the golden replies and tool example.';
  return `Snapshot ${snapshot_utc} with ${counts} (${Buffer.byteLength(serialize(current))} bytes).\n\n${comparison}`;
}

if (require.main === module) {
  if (process.argv.includes('--check')) {
    const problems = checkSnapshot(fs.readFileSync(OUT), { strict: process.argv.includes('--strict') });
    for (const p of problems) console.error(p);
    process.exit(problems.length ? 1 : 0);
  } else if (process.argv.includes('--summary')) {
    console.log(summary(JSON.parse(fs.readFileSync(OUT, 'utf8')), JSON.parse(fs.readFileSync(0, 'utf8'))));
  } else {
    build();
  }
}

module.exports = { build, checkSnapshot, parityTotals, summary, OUT };
