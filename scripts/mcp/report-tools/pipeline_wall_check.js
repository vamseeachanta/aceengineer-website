'use strict';

// Report entries for pipeline_wall_check (issue #583). The step envelopes carry their own report fields.
const { atMost } = require('../../../mcp-server/limits');
const ROWS = ['burst', 'collapse', 'propagating_buckle', 'specific_gravity'];

module.exports = {
  labels: {
    overall: ['Overall verdict'],
    governing_required_wall_thickness_m: ['Wall needed by the governing check', 't_req', 'm'],
    checks: ['Checks'],
    check: ['Check'],
    tool: ['Tool name'],
    criterion: ['Criterion'],
    required_wall_thickness_m: ['Required wall thickness', 't_req', 'm'],
    required_wall_basis: ['Basis of the wall needed'],
    specific_gravity: ['Specific gravity', 'SG'],
  },
  plot: ({ q }) => ({
    checked: i => `Burst, collapse, propagating buckle and specific gravity of a ${q(i, 'outside_diameter_m')} by ${q(i, 'wall_thickness_m')} pipe at ${q(i, 'water_depth_m')} water depth`,
    still: 'combined loads, ovality, on-bottom stability, installation and the mill test',
    limit: ROWS.map(check => ({
      name: `${check.replaceAll('_', ' ')} utilisation`, value: (i, r) => r.checks.find(row => row.check === check).utilisation,
      limitName: 'limit', limit: () => 1, unit: '1',
      strict: check === 'propagating_buckle' || check === 'specific_gravity',
      verdict: (i, r) => r.checks.find(row => row.check === check).pass_fail,
      governs: r => r.governing_check === check,
    })),
    governs: (i, r) => `The ${r.governing_check.replaceAll('_', ' ')} check needs the greatest wall thickness.`,
    sweep: { none: 'The wall table gives the minimum for each check.' },
  }),
  answer: (i, r, n) => {
    const gov = r.checks.find(row => row.check === r.governing_check);
    const wall = r.governing_required_wall_thickness_m;
    const need = wall == null ? 'has no solution within the wall limits' : `needs a wall of ${wall} m`;
    const ratio = gov.pass_fail === 'FAIL' && atMost(gov.utilisation, 1) ? '1' : n(gov.utilisation);
    return `${gov.check.replaceAll('_', ' ')} governs (ratio ${ratio}) and ${need}. Overall verdict is ${r.overall}.`;
  },
};
