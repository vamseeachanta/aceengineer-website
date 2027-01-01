'use strict';

const { validate } = require('../../../mcp-server/validate');
const { isUtcMinute } = require('../../../mcp-server/deckhand-picture');
const { crossCheck } = require('../../../mcp-server/tools/deckhand-status');

const stages = ['live', 'in_proof', 'in_build', 'promised'];
const stageCount = { type: 'object', required: ['now'], properties: {
  now: { type: 'integer', minimum: 0, maximum: Number.MAX_SAFE_INTEGER },
} };
const countsSchema = {
  type: 'object', required: stages, properties: Object.fromEntries(stages.map(stage => [stage, stageCount])),
};

// Report entries for deckhand_status (format in README.md).
module.exports = {
  labels: {
    domain: ['Engine domain'],
    live_utc: ['Go-live dates recorded through (UTC)'],
    snapshot_utc: ['GitHub snapshot time (UTC)'],
    now: ['Stage count', 'n', 'items'],
    dated: ['Live tools with a live date', 'n_dated', 'items'],
    entered_last_7_days: ['Entered in the last 7 days', 'n_7', 'items'],
    entered_last_30_days: ['Entered in the last 30 days', 'n_30', 'items'],
    live: ['Live tools'],
    in_proof: ['Tools in proof'],
    in_build: ['Tools in build'],
    promised: ['Promised slices'],
    allowance: ['Call allowance'],
    repos_read: ['Repositories read'],
    tool: ['Tool name'],
    engine_module: ['Engine module'],
    method_reference: ['Method reference'],
    parity: ['Parity cases'],
    pass: ['Parity cases that pass', 'n_pass', 'cases'],
    total_cases: ['Parity cases', 'n', 'cases'],
    live_since: ['Live since'],
    pull_request: ['Pull request'],
    opened: ['Opened'],
    issue: ['Issue'],
    engine_repo: ['Engine repository'],
    goal: ['Goal'],
  },
  plot: () => ({
    checked: () => 'Deckhand release and GitHub stages',
    still: 'the current state on GitHub, which can differ from the snapshot',
    limit: { none: 'No limit applies: the tool lists work and calculates nothing.' },
    sweep: { none: 'The optional domain filters only the live tools.' },
  }),
  // A saved status call has an optional live domain, nonnegative stage counts and UTC minutes.
  // Replies predating live_utc used the same snapshot time for all four stages.
  answer(inputs, result) {
    const invalid = crossCheck(inputs) || validate(countsSchema, result?.counts);
    if (invalid) throw new TypeError(invalid);
    const { counts, snapshot_utc, live_utc = snapshot_utc } = result;
    if (!isUtcMinute(live_utc) || !isUtcMinute(snapshot_utc)) throw new TypeError('Expected UTC minute cutoffs');
    return `${counts.live.now} live tools${inputs.domain ? ` in ${inputs.domain}` : ''} (dates through ${live_utc}). `
      + `At ${snapshot_utc}, ${counts.in_proof.now} in proof, ${counts.in_build.now} in build and ${counts.promised.now} promised.`;
  },
};
