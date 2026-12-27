'use strict';

// Report entries for pipeline_wall_check (issue #583). The step envelopes carry their own report fields.
const ROWS = ['burst', 'collapse', 'propagating buckle', 'specific gravity'];

module.exports = {
  labels: {
    overall: ['Overall verdict'],
    governing_required_wall_thickness_m: ['Limiting wall for the governing check', 't_req', 'm'],
    checks: ['Checks'],
    check: ['Check'],
    tool: ['Tool name'],
    criterion: ['Criterion'],
    required_wall_thickness_m: ['Wall at utilisation 1', 't_req', 'm'],
    required_wall_basis: ['Basis of the wall needed'],
    specific_gravity: ['Specific gravity', 'SG'],
  },
  plot: ({ q }) => ({
    checked: i => `Burst, collapse, propagating buckle and specific gravity of a ${q(i, 'outside_diameter_m')} by ${q(i, 'wall_thickness_m')} pipe at ${q(i, 'water_depth_m')} water depth`,
    still: 'combined loads, ovality, on-bottom stability, installation and the mill test',
    limit: ROWS.map((name, k) => ({
      name: `${name} utilisation`, value: (i, r) => r.checks[k].utilisation, limitName: 'utilisation 1', limit: () => 1, unit: '1',
    })),
    sweep: { none: 'The summary gives, for each check, the wall at which its utilisation reaches 1; each step tool has its own sweep.' },
  }),
  answer: (i, r, n) => `${r.governing_check.replace(/_/g, ' ')} governs with a limiting wall of ${n(r.governing_required_wall_thickness_m)} m. The overall verdict is ${r.overall}.`,
};
