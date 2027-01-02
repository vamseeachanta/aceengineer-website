'use strict';

// Issue #543: the life cycle of the work behind Deckhand in one call: live, in proof, in build and promised.
// The live rows are the picture npm run build makes from the registry, the parity fixtures and the committed go-live
// dates (scripts/mcp/deckhand-picture.js, read through mcp-server/deckhand-picture.js), so they are always those of
// the release that serves them. The other
// stages come from the release-time snapshot of public GitHub state, mcp-server/data/deckhand_status.json
// (scripts/mcp/build-deckhand-status.js). Makes no network call and calculates nothing.

const path = require('path');
const { editionBasisFor, RefusedInput } = require('./common');
const { validate } = require('../validate');
const picture = require('../deckhand-picture');
const { decodeSnapshot } = require('../status-snapshot');

const SNAPSHOT_FILE = path.join(__dirname, '..', 'data', 'deckhand_status.json');
const DAY_MS = 24 * 3600 * 1000;

const snapshot = () => decodeSnapshot(require(SNAPSHOT_FILE));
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

// Both direct calls and MCP calls take a JSON object with no fields or just
// a live domain of 2–40 lowercase letters or underscores.
function crossCheck(args) {
  if (Object.prototype.toString.call(args) !== '[object Object]') return 'arguments must be a JSON object';
  const invalid = validate(inputSchema, args);
  if (invalid) return invalid;
  const { domain } = args;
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

function compute(args) {
  const invalid = crossCheck(args);
  if (invalid) throw new RefusedInput(invalid);
  const { domain } = args;
  const snap = snapshot();
  const tools = releaseTools();
  const pic = picture.loadPicture(tools);
  if (!picture.isUtcMinute(snap.snapshot_utc)) throw new Error(`deckhand_status: snapshot_utc ${JSON.stringify(snap.snapshot_utc)} is not a UTC minute`);
  const githubAt = utcTime(snap.snapshot_utc);
  const liveAt = utcTime(pic.live_utc);
  const byName = pic.rows;
  const self = module.exports.name;
  const live = tools
    .filter(tool => domain === undefined || domainOf(tool) === domain)
    .map(tool => {
      const row = byName.get(tool.name);
      return {
        tool: tool.name,
        domain: domainOf(tool),
        engine_module: engineModule(tool),
        method_reference: tool.name === self ? 'Release picture of the registry and public GitHub state' : methodReference(tool),
        edition_basis: tool.editionBasis ? editionBasisFor(tool, tool.example) : null,
        parity: row.total === null ? null : { pass: null, total_cases: row.total },
        live_since: row.since === null ? picture.NOT_RECORDED : row.since,
      };
    });
  // A pull request that was open at the snapshot may since have merged: a tool of this release is live, not in proof
  // (the builder applies the same rule at build time). Applied before the counts, on all release tools, not the domain.
  const released = new Set(tools.map(tool => tool.name));
  const inProof = snap.in_proof.filter(([tool]) => !released.has(tool))
    .map(([tool, pull_request, opened]) => ({ tool, pull_request, opened }));
  const inBuild = snap.in_build.map(([issue, engine_repo, opened, goal]) => ({ issue, engine_repo: engine_repo || 'not stated', opened, goal }));
  const { isDate } = picture;
  const undated = live.filter(r => !isDate(r.live_since)).map(r => r.tool);
  const unbuilt = pic.unbuilt.filter(name => live.some(r => r.tool === name));
  const promised = snap.promised.map(([issue, opened, goal]) => ({ issue, opened, goal }));
  const stages = {
    live: [live, r => (isDate(r.live_since) ? r.live_since : null), liveAt],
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
      live_utc: pic.live_utc,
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
    method: 'Each live registry entry is paired with its parity fixture count and recorded go-live date. '
      + 'The other stages use a snapshot of public GitHub state.',
    references: ['scripts/mcp/deckhand-picture.js (registry and parity fixture counts)',
      'scripts/mcp/build-deckhand-status.js (snapshot and go-live dates)'],
    assumptions: [
      'Live means a tool of this release; counts.live.now is the number of live tools listed: every tool this server serves, or those of the domain given. live_since is the UTC date '
        + 'the first-parent commit of main added its file at its current path (renames are not followed, so a tool moved '
        + 'from an older file shows the move date), as recorded up to live_utc; "date not recorded" for a tool whose date '
        + 'is not recorded yet.',
      'parity.total_cases counts fixture cases, including cases with known differences (known_drift). '
        + 'parity.pass is null because this status has no comparison results. Without a fixture count, parity is null.',
      'In proof: an open pull request here that adds a tool file, unless the tool is live in this release; one entry per tool and pull request, so a tool in two pull requests counts twice in counts.in_proof. In build: an open mcp-candidate issue in a public repo. '
        + 'Promised: an open mcp-candidate issue of digitalmodel programme #7286 that no Deckhand tool issue names yet.',
      'entered_last_7_days and entered_last_30_days count rows of the stage dated in that window before live_utc (live) '
        + 'or snapshot_utc (the other stages). Rows without a date and rows that left the stage are not counted; '
        + 'counts.live.dated is the number of live tools with a date.',
    ],
    validity_range: [`Live tools of this release, dates recorded up to ${pic.live_utc}; in proof, in build and promised `
      + `as of ${snap.snapshot_utc}. Not the state at the time of the call.`],
    warnings: [
      ...(undated.length ? [`${undated.join(', ')}: date not recorded, so not counted in entered_last_7_days or entered_last_30_days.`] : []),
      ...(unbuilt.length ? [`${unbuilt.join(', ')}: not in the built picture (npm run build), so parity is not established here.`] : []),
    ],
  };
}

module.exports = {
  name: 'deckhand_status',
  listTitle: 'Deckhand status',
  title: 'Deckhand status: live, in proof, in build and promised tools',
  description: 'What Deckhand does today: live tools, dates and parity fixture counts. Work in proof, in build and promised. Release snapshot, not live state.',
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
