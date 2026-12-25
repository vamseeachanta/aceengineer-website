'use strict';

// Report entries for pump_output_and_system_volumes, a draft served only with MCP_DRAFT_TOOLS=1 (format in README.md).
// The inputs sit in a field or an si group with the same quantity names, so the plot names its own axes.
module.exports = {
  // Like its tool, the plot entry exists only on an opted-in server, so the plot table matches the served tools.
  plot: process.env.MCP_DRAFT_TOOLS === '1' ? ({ n }) => ({
    checked: i => `Pump delivery and active volume at ${n((i.field || i.si).spm)} strokes/min`,
    still: 'the pump calibration, hole sizes and active surface inventory',
    limit: { none: 'The tool gives a design quantity without a limit to compare.' },
    sweep: {
      input: 'spm', xName: 'Stroke rate', unit: 'strokes/min', span: [0.9, 1.1],
      base: i => (i.field || i.si).spm,
      vary: (i, spm) => i.field ? { field: { ...i.field, spm } } : { si: { ...i.si, spm } },
      y: 'flow_rate', yLabel: i => ['Pump flow', 'Q', i.field ? 'US gal/min' : 'L/min'],
    },
  }) : undefined,
  answer: (i, r, n) => `The pump delivers ${n(r.volume_per_stroke)} ${r.volume_per_stroke_unit} at ${n(r.flow_rate)} ${r.flow_rate_unit}. `
    + `The pipe holds ${n(r.pipe_volume)} ${r.volume_unit} and the annulus holds ${n(r.annular_volume)} ${r.volume_unit}.`,
};
