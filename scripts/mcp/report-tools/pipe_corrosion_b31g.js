'use strict';

// Report entries for pipe_corrosion_b31g (format in README.md).
module.exports = {
  labels: {
    od_mm: ['Pipe outside diameter', 'D', 'mm'],
    wall_mm: ['Nominal wall thickness', 't', 'mm'],
    depth_pct_wall: ['Defect depth, share of the wall', 'd/t', '%'],
    length_mm: ['Axial defect length', 'L', 'mm'],
    'pipe_corrosion_b31g.safety_factor': ['Safety factor on the failure pressure', 'SF', '—'],
    failure_pressure_mpa: ['Failure pressure', 'P_f', 'MPa'],
    safe_pressure_mpa: ['Safe pressure', 'P_s', 'MPa'],
    length_parameter_z: ['Length parameter L²/(D t)', 'z', '—'],
    'pipe_corrosion_b31g.branch': ['Flaw branch', '—', '—'],
    folias_factor: ['Folias factor', 'M', '—'],
    flow_stress_mpa: ['Flow stress', 'σ_flow', 'MPa'],
    'pipe_corrosion_b31g.verdict': ['Screen', '—', '—'],
    safe_pressure_to_maop: ['Safe pressure over MAOP', 'P_s/MAOP', '—'],
  },
  plot: () => ({
    checked: i => `Original B31G screen of a ${i.depth_pct_wall} % deep, ${i.length_mm} mm long corrosion defect`,
    still: 'defect interaction, axial and bending loads, the growth rate and the remaining life',
    limit: [{
      name: 'Safe pressure', value: (i, r) => r.safe_pressure_mpa, limitName: 'MAOP', limit: i => i.maop_mpa, unit: 'MPa', minimum: true,
    }],
    sweep: { input: 'length_mm', span: [0.5, 1.5], y: 'failure_pressure_mpa' },
  }),
  primary: 'failure_pressure_mpa',
  answer: (i, r, n) => `By original B31G the defect fails at ${n(r.failure_pressure_mpa)} MPa; the safe pressure is `
    + `${n(r.safe_pressure_mpa)} MPa against MAOP ${n(i.maop_mpa)} MPa (${r.verdict}).`,
};
