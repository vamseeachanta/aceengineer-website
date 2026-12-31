'use strict';

// Report entries for deckhand_status (format in README.md).
module.exports = {
  labels: {
    domain: ['Engine domain'],
    live_utc: ['Live tools read at (UTC)'],
    snapshot_utc: ['Snapshot time (UTC)'],
    now: ['Count at the snapshot', 'n', 'items'],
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
    checked: () => 'Status of the Deckhand tools at the snapshot time',
    still: 'the current state on GitHub, which can differ from the snapshot',
    limit: { none: 'No limit applies: the tool lists work and calculates nothing.' },
    sweep: { none: 'No input varies a result: the tool reads a snapshot.' },
  }),
  answer: (inputs, result) => `${result.counts.live.now} live tools${inputs.domain ? ` in ${inputs.domain}` : ''}, `
    + `${result.counts.in_proof.now} in proof, ${result.counts.in_build.now} in build and ${result.counts.promised.now} promised `
    + `at ${result.snapshot_utc}.`,
};
