'use strict';

// Report entries for write_report (format in README.md).
module.exports = {
  labels: {
    results: ['Step results', '—', '—'],
    input_hash: ['Input hash', '—', '—'],
    result: ['Step result', '—', '—'],
    title: ['Title', '—', '—'],
    project: ['Project label', '—', '—'],
    steps: ['Steps in the report', 'n', 'steps'],
    tools: ['Tools of the steps', '—', '—'],
    governing: ['Governing check', '—', '—'],
    markdown: ['Report as Markdown', '—', '—'],
    html: ['Report as HTML', '—', '—'],
    include_html: ['HTML requested', '—', '—'],
    verdict: ['Overall verdict', '—', '—'],
    failed_flags: ['Failed pass/fail flags', '—', '—'],
    not_established: ['Not established', '—', '—'],
  },
  plot: () => ({
    checked: () => 'Report of earlier Deckhand results, each recomputed',
    still: 'every step result, against the criteria of the project',
    limit: { none: 'No limit applies: the tool writes out results and calculates nothing.' },
    sweep: { none: 'No input varies a result: the tool writes out the results it is given.' },
  }),
  answer: (inputs, result) => `Report "${result.title}" of ${result.steps} step${result.steps === 1 ? '' : 's'} (${result.tools.join(', ')}).`,
};
