'use strict';

// Report entries for mooring_line_loss (format in README.md here).
module.exports = {
  labels: {
    depth_m: ['Water depth', 'd', 'm'],
    lines: ['Mooring lines'],
    xyz_m: ['Fairlead position x, y, z', '—', 'm'],
    pre_kn: ['Pretension', 'T_0', 'kN'],
    segs: ['Segments: length, weight in water, EA, MBL', '—', 'm, kN/m, kN, kN'],
    load_deg: ['Load heading', 'θ', '°'],
    az_deg: ['Line azimuth', 'ψ', '°'],
    hull_m: ['Hull points for clearance', '—', 'm'],
    worst_line_to_lose: ['Line whose loss gives the lowest safety factor'],
    worst_case_min_safety_factor: ['Lowest safety factor with one line lost', 'SF_min'],
    largest_offset_line_lost: ['Line whose loss gives the largest offset'],
    largest_offset_m: ['Largest offset with one line lost', 'X_max', 'm'],
    intact_stiffness_along_load_kn_per_m: ['Intact stiffness along the load', 'k', 'kN/m'],
    anchors_m: ['Anchor positions x, y', '—', 'm'],
    removed_line: ['Line removed'],
    offset_m: ['Offset', 'X', 'm'],
    offset_x_m: ['Offset along x', 'X_x', 'm'],
    offset_y_m: ['Offset along y', 'X_y', 'm'],
    stiffness_kn_per_m: ['Stiffness matrix', 'K', 'kN/m'],
    min_safety_factor: ['Lowest safety factor', 'SF_min'],
    governing_line: ['Governing line'],
    anchor_tension_kn: ['Anchor tension', 'T_a', 'kN'],
    slack: ['Line slack'],
    governing_segment: ['Governing segment'],
    line_removed: ['Conditions with one line removed'],
  },
  plot: ({ q }) => ({
    checked: i => `Spread mooring of ${i.lines.length} lines in ${q(i, 'depth_m')} water under ${q(i, 'load_kn')} at ${q(i, 'load_deg')}, intact and with each line lost in turn`,
    still: 'the environmental load from a site analysis, the safety factors required by the applicable rules, and dynamic tensions',
    limit: { none: 'No required safety factor or allowable offset is an input.' },
    sweep: { input: 'load_kn', span: [0.5, 1.5], y: 'largest_offset_m' },
  }),
  answer: (i, r, n) => `The intact offset is ${n(r.intact.offset_m)} m. Losing ${r.largest_offset_line_lost} gives the largest offset, `
    + `${n(r.largest_offset_m)} m, and losing ${r.worst_line_to_lose} the lowest safety factor, ${n(r.worst_case_min_safety_factor)}.`,
};
