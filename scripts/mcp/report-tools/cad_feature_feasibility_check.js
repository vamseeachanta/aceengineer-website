'use strict';

// Report entries for cad_feature_feasibility_check (format in README.md).
module.exports = {
  labels: {
    type: ['Feature type', 'type', '—'],
    thickness: ['Stock or wall thickness', 't', 'mm'],
    diameter: ['Hole diameter', 'd', 'mm'],
    length: ['Feature length', 'l', 'mm'],
    depth: ['Feature depth', 'h', 'mm'],
    wall_thickness: ['Nominal wall thickness', 't_w', 'mm'],
    process: ['Manufacturing process', 'process', '—'],
    features: ['Part features', 'features', '—'],
    edge_distance: ['Hole distance from the edge', 'e', 'mm'],
    width: ['Feature width', 'w', 'mm'],
    angle_deg: ['Draft angle', 'α', 'deg'],
    texture: ['Surface texture', 'texture', '—'],
    feasible: ['Feasible (no error-severity breach)', 'feasible', '—'],
    violations: ['Guideline breaches', 'breaches', '—'],
    violation_count: ['Number of breaches', 'n', '—'],
    not_checked: ['Features not checked', 'not checked', '—'],
    feature: ['Feature index', 'i', '—'],
    limit: ['Guideline limit', 'x_lim', 'mm or deg'],
    severity: ['Severity', 'severity', '—'],
  },
  plot: () => ({
    checked: i => `Design-for-manufacture screen of ${i.features.length} ${i.process.replace('_', ' ')} feature(s)`,
    still: 'the chosen shop\'s own capabilities, draft by depth, hole-to-bend distance and corner radii',
    limit: { none: 'Each breach lists its own guideline limit; no single limit is an input.' },
    sweep: { none: 'The inputs are a list of features, so no single input is swept.' },
  }),
  answer: (i, r) => `${r.violation_count} guideline breach(es); the part is ${r.feasible ? '' : 'not '}feasible by the error-severity rules.`,
};
