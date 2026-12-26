'use strict';

// Report entries for find_tool (format in README.md).
module.exports = {
  labels: {
    job: ['Job description'],
    matches: ['Matching tools'],
    rank: ['Rank', 'r', 'rank'],
    tool: ['Tool name'],
    score: ['Match score', 's', 'dimensionless'],
    reason: ['Reason'],
    input: ['Input name'],
    required: ['Input required'],
    catalogue_tools: ['Tools in the catalogue', 'N', 'tools'],
    server_version: ['Server version'],
  },
  plot: () => ({
    checked: () => 'Tools ranked for the job description',
    still: 'that the chosen tool fits the job, from its description and validity range',
    limit: { none: 'No limit applies: the tool ranks catalogue entries and calculates nothing.' },
    sweep: { none: 'No input varies a number: the tool ranks words.' },
  }),
  answer: (inputs, result) => (result.matches.length
    ? `${result.matches[0].tool} ranks first of ${result.catalogue_tools} tools for the job.`
    : `No tool of ${result.catalogue_tools} matched the job.`),
};
