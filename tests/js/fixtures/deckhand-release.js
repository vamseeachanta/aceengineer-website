'use strict';

// Independent expectations for real MCP calls, including stdio and the live
// smoke check. Never call deckhand_status or read its built rows for answers.
const fs = require('node:fs');
const path = require('node:path');
const { loadToolDir } = require('../../parity/fixture');
const catalog = require('../../../mcp-server/catalog');
const { domainOf, engineModule } = catalog;
const { editionBasisFor } = require('../../../mcp-server/tools/common');
const { crossCheck } = require('../../../mcp-server/tools/deckhand-status');
const { readDates } = require('../../../mcp-server/deckhand-picture');
const { decodeSnapshot } = require('../../../mcp-server/status-snapshot');
const snapshot = decodeSnapshot(require('../../../mcp-server/data/deckhand_status.json'));

function parityTotals() {
  const dir = path.join(__dirname, '../../parity');
  const sets = [loadToolDir(path.join(dir, 'mcp-parity'))];
  for (const file of fs.readdirSync(dir).filter(f => f.startsWith('mcp-parity-') && f.endsWith('.json'))) {
    sets.push(JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8')));
  }
  const totals = {};
  for (const set of sets) for (const [tool, entry] of Object.entries(set.tools)) totals[tool] = entry.cases.length;
  return totals;
}

function counts(dates, minute) {
  const end = Date.parse(minute);
  const inWindow = days => dates.filter(date => {
    const start = Date.parse(date);
    return end - days * 86400000 < start && start <= end;
  }).length;
  return { now: dates.length, entered_last_7_days: inWindow(7), entered_last_30_days: inWindow(30) };
}

// Accept only the optional live domain used by the status call.
function releaseLists(args = {}) {
  const invalid = crossCheck(args);
  if (invalid) throw new TypeError(invalid);
  const { domain } = args;
  const tools = catalog.loadTools();
  const names = new Set(tools.map(t => t.name));
  const live = tools.filter(t => domain === undefined || domainOf(t) === domain);
  const { dates, dates_utc } = readDates();
  return {
    live, dates, dates_utc,
    pending: live.filter(t => !Object.hasOwn(dates, t.name)).map(t => t.name),
    in_proof: snapshot.in_proof.filter(([name]) => !names.has(name)),
  };
}

// Accept the same optional live domain as the server. Derive the rows independently.
function expectedStatus(args = {}) {
  const { live: selected, in_proof: proof, dates, dates_utc, pending } = releaseLists(args);
  const { domain } = args;
  const totals = parityTotals();
  const live = selected.map(t => {
    const total = totals[t.name];
    return {
      tool: t.name, domain: domainOf(t), engine_module: engineModule(t),
      method_reference: t.name === 'deckhand_status' ? 'Release picture of the registry and public GitHub state'
        : t.compute({ ...t.example }).references?.[0] ?? 'not stated',
      edition_basis: t.editionBasis ? editionBasisFor(t, t.example) : null,
      parity: total === undefined ? null : { pass: null, total_cases: total },
      live_since: dates[t.name] ?? 'date not recorded',
    };
  });
  const { snapshot_utc, repos, in_build, promised } = snapshot;
  return {
    live_utc: dates_utc, snapshot_utc, ...(domain === undefined ? {} : { domain }),
    counts: {
      live: { ...counts(live.map(r => r.live_since), dates_utc), dated: live.length - pending.length },
      in_proof: counts(proof.map(row => row[2]), snapshot_utc),
      in_build: counts(in_build.map(row => row[2]), snapshot_utc),
      promised: counts(promised.map(row => row[1]), snapshot_utc),
    },
    live,
    in_proof: proof.map(([tool, pull_request, opened]) => ({ tool, pull_request, opened })),
    in_build: in_build.map(([issue, repo, opened, goal]) => ({ issue, engine_repo: repo || 'not stated', opened, goal })),
    promised: promised.map(([issue, opened, goal]) => ({ issue, opened, goal })),
    allowance: 'not counted yet', repos_read: repos,
  };
}

module.exports = { expectedStatus, parityTotals, releaseLists };
