'use strict';

// Issue #543: the life cycle of the work behind Deckhand in one call: live, in proof, in build and promised.
// Reads the release-time snapshot mcp-server/data/deckhand_status.json (scripts/mcp/build-deckhand-status.js)
// and the tool modules of this release. Makes no network call and calculates nothing.

const path = require('path');
const { decodeSnapshot } = require('../status-snapshot');
const { editionBasisFor } = require('./common');

const SNAPSHOT_FILE = path.join(__dirname, '..', 'data', 'deckhand_status.json');
const DAY_MS = 24 * 3600 * 1000;

let snapshotCache = null;
const snapshot = () => (snapshotCache ||= decodeSnapshot(require(SNAPSHOT_FILE)));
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
      title: 'Optional engine domain',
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

/** Rows that entered the stage within `days` of the snapshot, by their date field. */
function entered(rows, dateOf, days, at) {
  return rows.filter(row => {
    const date = dateOf(row);
    return date && at - Date.parse(`${date}T00:00Z`) < days * DAY_MS;
  }).length;
}

function compute({ domain }) {
  const snap = snapshot();
  const at = Date.parse(snap.snapshot_utc.replace('Z', ':00Z'));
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
        method_reference: tool.name === self ? 'Release snapshot of public GitHub state' : methodReference(tool),
        edition_basis: tool.editionBasis ? editionBasisFor(tool, tool.example) : null,
        parity: row.total === null ? null : { pass: row.total, total_cases: row.total },
        live_since: row.since,
      };
    });
  // A pull request that was open at the snapshot may since have merged: a tool of this release is live, not in proof
  // (the builder applies the same rule at build time). Applied before the counts, on all release tools, not the domain.
  const released = new Set(releaseTools().map(tool => tool.name));
  const inProof = snap.in_proof.filter(([tool]) => !released.has(tool))
    .map(([tool, pull_request, opened]) => ({ tool, pull_request, opened }));
  const inBuild = snap.in_build.map(([issue, engine_repo, opened, goal]) => ({ issue, engine_repo: engine_repo || 'not stated', opened, goal }));
  const newer = live.filter(r => !byName.has(r.tool)).map(r => r.tool);
  const promised = snap.promised.map(([issue, opened, goal]) => ({ issue, opened, goal }));
  const stages = {
    live: [live, r => r.live_since],
    in_proof: [inProof, r => r.opened],
    in_build: [inBuild, r => r.opened],
    promised: [promised, r => r.opened],
  };
  const counts = Object.fromEntries(Object.entries(stages).map(([stage, [rows, dateOf]]) => [stage, {
    now: rows.length,
    entered_last_7_days: entered(rows, dateOf, 7, at),
    entered_last_30_days: entered(rows, dateOf, 30, at),
  }]));
  return {
    result: {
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
    method: 'Release snapshot of public GitHub state joined to the tool modules of this release. Nothing is calculated.',
    references: ['scripts/mcp/build-deckhand-status.js (snapshot builder)', 'scripts/mcp-parity/cases/ (parity cases per tool)'],
    assumptions: [
      'Live means a tool of this release. live_since is the date its file first reached main at its current path (renames are not followed, so a tool moved from an older file shows the move date); null for a tool not yet on main at the snapshot.',
      'Parity pass equals the case count: the parity suite runs on every pull request and a failing case blocks it. '
        + 'A tool with no case in the parity fixture sets (digitalmodel, worldenergydata, assethold) has parity null.',
      'In proof: an open pull request here that adds a tool file, unless the tool is live in this release. In build: an open mcp-candidate issue in a public repo. '
        + 'Promised: an open mcp-candidate issue of digitalmodel programme #7286 that no Deckhand tool issue names yet.',
      'entered_last_7_days and entered_last_30_days count rows of the stage dated in that window before the snapshot. '
        + 'Rows that left the stage are not counted.',
    ],
    validity_range: [`The state at ${snap.snapshot_utc}, not the state at the time of the call.`],
    warnings: newer.length
      ? [`${newer.join(', ')}: newer than the snapshot, so live_since and parity are not established here.`]
      : [],
  };
}

module.exports = {
  name: 'deckhand_status',
  listTitle: 'Deckhand status',
  title: 'Deckhand status: live, in proof, in build and promised tools',
  listDescription: 'What Deckhand does today. Tools live, in proof, in build and promised. Release snapshot, not live state.',
  description: 'What Deckhand does today: live tools with method, edition and parity; tools in proof, in build and promised. Release snapshot, not live state.',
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
        + 'Built from public GitHub state at release time.',
      basis: 'Release snapshot of public GitHub state',
      example: 'Which Deckhand tools are live for geotechnical work, and what is being built next?',
    },
  },
};
