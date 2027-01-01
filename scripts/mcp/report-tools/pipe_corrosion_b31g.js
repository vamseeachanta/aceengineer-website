'use strict';

// Report entries for pipe_corrosion_b31g (format in README.md).
// The screen has three limits. The governing one is the tool's own governing_condition:
// depth at 80 % of the wall or deeper (replace), the failure pressure below MAOP (replace),
// or the capped safe pressure against MAOP (repair or accept).
const GOVERNS = {
  depth: 'The depth limit governs: a defect of 80 % of the wall or deeper is replace, whatever the pressure.',
  'failure pressure': 'The failure pressure governs: it is below MAOP, so the defect is replace.',
};

// A row's verdict sees only the result. Where the row governs, the tool's screen decides; beside a governing depth,
// the pressure is compared with MAOP (recovered as P' / (P'/MAOP)) with the 1e-9 relative allowance of limits.js.
const meets = (r, value) => value >= (r.safe_pressure_mpa / r.safe_pressure_to_maop) * (1 - 1e-9);

module.exports = {
  labels: {
    od_mm: ['Pipe outside diameter', 'D', 'mm'],
    wall_mm: ['Nominal wall thickness', 't', 'mm'],
    depth_pct_wall: ['Defect depth, share of the wall', 'd/t', '%'],
    length_mm: ['Axial defect length', 'L', 'mm'],
    'pipe_corrosion_b31g.safety_factor': ['Safety factor on the failure pressure', 'Fs', '—'],
    failure_pressure_mpa: ['Failure pressure', 'P_f', 'MPa'],
    safe_pressure_mpa: ['Safe maximum pressure', "P'", 'MPa'],
    pressure_cap_mpa: ['Cap on the safe pressure, 2 SMYS t / (D Fs)', 'P', 'MPa'],
    safe_pressure_capped: ['Safe pressure set by the cap'],
    length_parameter_z: ['Length parameter L²/(D t)', 'z', '—'],
    'pipe_corrosion_b31g.branch': ['Flaw branch', '—', '—'],
    folias_factor: ['Folias factor', 'M', '—'],
    flow_stress_mpa: ['Flow stress', 'σ_flow', 'MPa'],
    verdict: ['Screen', '—', '—'],
    governing_condition: ['Governing condition'],
    safe_pressure_to_maop: ['Safe pressure over MAOP', "P'/MAOP", '—'],
  },
  plot: () => ({
    checked: i => `Original B31G screen of a ${i.depth_pct_wall} % deep, ${i.length_mm} mm long corrosion defect `
      + `with a safety factor of ${i.safety_factor} on the failure pressure`,
    still: 'defect interaction, axial and bending loads, temperature derating, the growth rate and the remaining life',
    governs: (i, r) => GOVERNS[r.governing_condition]
      || `The safe pressure governs${r.safe_pressure_capped ? ', set by the cap 2 SMYS t / (D Fs)' : ''}: `
        + `${r.verdict === 'accept' ? 'it meets MAOP, so the defect is accept' : 'it is below MAOP, so the defect is repair'}.`,
    limit: [
      {
        name: 'Defect depth', value: i => i.depth_pct_wall, limitName: 'depth limit', limit: () => 80, unit: '%', strict: true,
        verdict: r => (r.governing_condition === 'depth' ? 'FAIL' : 'PASS'), governs: r => r.governing_condition === 'depth',
      },
      {
        name: 'Failure pressure', value: (i, r) => r.failure_pressure_mpa, limitName: 'MAOP', limit: i => i.maop_mpa, unit: 'MPa', minimum: true,
        verdict: r => (r.governing_condition === 'depth' ? meets(r, r.failure_pressure_mpa) : r.governing_condition !== 'failure pressure')
          ? 'PASS' : 'FAIL',
        governs: r => r.governing_condition === 'failure pressure',
      },
      {
        name: 'Safe pressure', value: (i, r) => r.safe_pressure_mpa, limitName: 'MAOP', limit: i => i.maop_mpa, unit: 'MPa', minimum: true,
        verdict: r => (r.governing_condition === 'safe pressure' ? r.verdict === 'accept' : meets(r, r.safe_pressure_mpa)) ? 'PASS' : 'FAIL',
        governs: r => r.governing_condition === 'safe pressure',
      },
    ],
    sweep: { input: 'length_mm', span: [0.5, 1.5], y: 'failure_pressure_mpa' },
  }),
  primary: 'failure_pressure_mpa',
  answer: (i, r, n) => `By original B31G the defect fails at ${n(r.failure_pressure_mpa)} MPa; with a safety factor of `
    + `${n(i.safety_factor)} the safe maximum pressure is ${n(r.safe_pressure_mpa)} MPa`
    + `${r.safe_pressure_capped ? ' (set by the cap 2 SMYS t / (D Fs))' : ''} against MAOP ${n(i.maop_mpa)} MPa `
    + `(ratio ${n(r.safe_pressure_to_maop)}; screen ${r.verdict}).`,
};
