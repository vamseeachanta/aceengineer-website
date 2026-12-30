'use strict';

// Report entries for tool_details (format in README.md).
module.exports = {
  labels: {
    tool: ['Tool name'],
    entry: ['Catalogue entry'],
    'tool_details.name': ['Tool name in catalogue'],
    'tool_details.inputs': ['Tool inputs'],
    worked_example: ['Worked example'],
    server_version: ['Server version'],
    purpose: ['Tool purpose'],
    'tool_details.type': ['Input type'],
    description: ['Input description'],
    method_references: ['Method references'],
    version: ['Tool version'],
    digitalmodel_source: ['digitalmodel source'],
    checked_against: ['Checked against'],
    check_kind: ['Kind of check'],
    comparator: ['Comparator'],
    known_limits: ['Known limits'],
    prompt: ['Example question'],
    arguments: ['Example arguments'],
    'tool_details.warnings': ['Example warnings'],
  },
  plot: () => ({
    checked: () => 'Catalogue entry and worked example of one tool',
    still: 'that the tool fits the job, from its description and validity range',
    limit: { none: 'No limit applies: the tool reads the catalogue and calculates nothing new.' },
    sweep: { none: 'No input varies a number: the tool takes a tool name.' },
  }),
  answer: (inputs, result) => `${result.tool} takes ${result.entry.inputs.length} inputs; its worked example is attached.`,
};
