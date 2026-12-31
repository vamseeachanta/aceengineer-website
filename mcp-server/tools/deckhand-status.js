'use strict';

// Issue #543: the life cycle of the work behind Deckhand in one call: live, in proof, in build and promised.
// Reads the release picture mcp-server/data/deckhand_status.json (scripts/mcp/build-deckhand-status.js) and the
// tool modules of this release. The live rows of the picture are built from the same registry and checked against
// it by the release build, so they cannot fall behind it. Makes no network call and calculates nothing.

const path = require('path');
const { editionBasisFor } = require('./common');

const SNAPSHOT_FILE = path.join(__dirname, '..', 'data', 'deckhand_status.json');
const DAY_MS = 24 * 3600 * 1000;

let snapshotCache = null;
const snapshot = () => (snapshotCache ||= require(SNAPSHOT_FILE));
// Read on call: the registry loads this module, so it cannot be read while this module loads.
const releaseTools = () => require('../catalog').loadTools();

// The registry loads this module, so the helpers are read from catalog.js on call, not at load.
const engineModule = tool => require('../catalog').engineModule(tool);
const domainOf = tool => require('../catalog').domainOf(tool);

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  properties: {
    domain: {
      type: 'string',
      pattern: '^[a-z_]{2,40}$',
      title: 'Optional engine filter, e.g. geotechnical or subsea',
      description: 'Engine domain to keep, for example geotechnical or subsea (optional)',
    },
  },
};

function crossCheck({ domain }) {
  if (domain === undefined) return null;
  const domains = [...new Set(releaseTools().map(domainOf))].sort();
  return domains.includes(domain) ? null : `domain: no live tool in ${domain}; call without domain to see the domain of each live tool`;
}

function methodReference(tool) {
  const { references } = tool.compute({ ...tool.example });
  return references && references.length ? references[0] : 'not stated';
}

const utcTime = minute => Date.parse(minute.replace('Z', ':00Z'));

/** Rows dated within `days` before `at` (never after it), by their date field. Undated rows are not counted. */
function entered(rows, dateOf, days, at) {
  return rows.filter(row => {
    const date = dateOf(row);
    if (!date) return false;
    const age = at - Date.parse(`${date}T00:00Z`);
    return age >= 0 && age < days * DAY_MS;
  }).length;
}

function compute({ domain }) {
  const snap = snapshot();
  const githubAt = utcTime(snap.snapshot_utc);
  const liveAt = utcTime(snap.live_utc);
  const byName = new Map(snap.live.map(([name, since, total]) => [name, { since, total }]));
  const self = module.exports.name;
  const live = releaseTools()
    .filter(tool => domain === undefined || domainOf(tool) === domain)
    .map(tool => {
      const row = byName.get(tool.name) || { since: null, total: null };
      return {
        tool: tool.name,
        domain: domainOf(tool),
        engine_module: engineModule(tool),
        method_reference: tool.name === self ? 'Release picture of the registry and public GitHub state' : methodReference(tool),
        edition_basis: tool.editionBasis ? editionBasisFor(tool, tool.example) : null,
        parity: row.total === null ? null : { pass: row.total, total_cases: row.total },
        live_since: row.since,
      };
    });
  const inProof = snap.in_proof.map(([tool, pull_request, opened]) => ({ tool, pull_request, opened }));
  const inBuild = snap.in_build.map(([issue, engine_repo, opened, goal]) => ({ issue, engine_repo: engine_repo || 'not stated', opened, goal }));
  const newer = live.filter(r => !byName.has(r.tool)).map(r => r.tool);
  const notOnMain = live.filter(r => byName.has(r.tool) && r.live_since === null).map(r => r.tool);
  const promised = snap.promised.map(([issue, opened, goal]) => ({ issue, opened, goal }));
  const stages = {
    live: [live, r => r.live_since, liveAt],
    in_proof: [inProof, r => r.opened, githubAt],
    in_build: [inBuild, r => r.opened, githubAt],
    promised: [promised, r => r.opened, githubAt],
  };
  const counts = Object.fromEntries(Object.entries(stages).map(([stage, [rows, dateOf, at]]) => [stage, {
    now: rows.length,
    ...(stage === 'live' ? { dated: rows.filter(dateOf).length } : {}),
    entered_last_7_days: entered(rows, dateOf, 7, at),
    entered_last_30_days: entered(rows, dateOf, 30, at),
  }]));
  return {
    result: {
      live_utc: snap.live_utc,
      snapshot_utc: snap.snapshot_utc,
      ...(domain === undefined ? {} : { domain }),
      counts,
      live,
      in_proof: inProof,
      in_build: inBuild,
      promised,
      allowance: 'not counted yet',
      repos_read: snap.repos,
    },
    method: 'Release picture: the live tools of this registry dated from the release history of main, and a snapshot '
      + 'of public GitHub state for the other stages. Nothing is calculated.',
    references: ['scripts/mcp/build-deckhand-status.js (snapshot builder)', 'scripts/mcp-parity/cases/ (parity cases per tool)'],
    assumptions: [
      'Live means a tool of this release; counts.live.now is the number of tools this server serves. live_since is the UTC date '
        + 'the first-parent commit of main added its file at its current path (renames are not followed, so a tool moved '
        + 'from an older file shows the move date); null for a tool not yet on main when the live rows were read (live_utc).',
      'Parity pass equals the case count: the parity suite runs on every pull request and a failing case blocks it. '
        + 'A tool with no digitalmodel or worldenergydata engine has parity null.',
      'In proof: an open pull request here that adds a tool file. In build: an open mcp-candidate issue in a public repo. '
        + 'Promised: an open mcp-candidate issue of digitalmodel programme #7286 that no Deckhand tool issue names yet.',
      'entered_last_7_days and entered_last_30_days count rows of the stage dated in that window before live_utc (live) '
        + 'or snapshot_utc (the other stages). Rows without a date and rows that left the stage are not counted; '
        + 'counts.live.dated is the number of live tools with a date.',
    ],
    validity_range: [`Live tools as of ${snap.live_utc}; in proof, in build and promised as of ${snap.snapshot_utc}. `
      + 'Not the state at the time of the call.'],
    warnings: [
      ...(newer.length ? [`${newer.join(', ')}: newer than the picture, so live_since and parity are not established here.`] : []),
      ...(notOnMain.length ? [`${notOnMain.join(', ')}: not on main at ${snap.live_utc}, so live_since is not established and not counted.`] : []),
    ],
  };
}

module.exports = {
  name: 'deckhand_status',
  listTitle: 'Deckhand status',
  title: 'Deckhand status: live, in proof, in build and promised tools',
  description: 'What Deckhand does today: live tools with method, edition, parity and live date; tools in proof, in build and promised. Release snapshot, not live state.',
  inputSchema,
  crossCheck,
  compute,
  portedFrom: [],
  source: 'mcp-server/tools/deckhand-status.js',
  links: {},
  example: {},
  catalog: {
    label: {
      text: 'the status of Deckhand tools',
      intro: 'see which tools are live and which are coming',
    },
    page: {
      summary:
        'Lists the live tools with method reference, edition basis and parity cases, the tools in proof, the '
        + 'candidate tools in build and the promised slices, with counts per stage over the last 7 and 30 days. '
        + 'Live tools come from the registry of this release; the other stages from public GitHub state at release time.',
      basis: 'Release picture of the registry and public GitHub state',
      example: 'Which Deckhand tools are live for geotechnical work, and what is being built next?',
    },
  },
};
