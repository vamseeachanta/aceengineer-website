'use strict';

const { atLeast } = require('../../../mcp-server/limits');
const { CHECK_UNITS } = require('../../../mcp-server/unit-check');

// Report entries for pipe_corrosion_b31g (format in README.md).
// The screen has three limits. The governing one is the tool's own governing_condition:
// depth at 80 % of the wall or deeper (replace), the failure pressure below MAOP (replace),
// or the capped safe pressure against MAOP (repair or accept).
const GOVERNS = {
  depth: 'The depth limit governs because the defect reaches 80 % of the wall, regardless of pressure.',
  'failure pressure': 'The failure pressure governs because it is below MAOP.',
};

// The report consumes the verified reply, including the shared unit check's
// CHECK_UNITS verdict. A withheld pressure comparison is neither a pass nor a failure.
module.exports = {
  labels: {
    od_mm: ['Pipe outside diameter', 'D', 'mm'],
    wall_mm: ['Nominal wall thickness', 't', 'mm'],
    depth_pct_wall: ['Defect depth, share of the wall', 'd/t', '%'],
    length_mm: ['Axial defect length', 'L', 'mm'],
    'pipe_corrosion_b31g.safety_factor': ['Safety factor on the failure pressure', 'Fs', '—'],
    failure_pressure_mpa: ['Failure pressure', 'P_f', 'MPa'],
    safe_pressure_mpa: ['Capped screening pressure', "P'", 'MPa'],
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
    governs: (i, r) => {
      if (r.verdict === CHECK_UNITS) return 'Check the input units before comparing pressures with MAOP.';
      return GOVERNS[r.governing_condition]
        || `The screening pressure governs${r.safe_pressure_capped ? ' at the design cap' : ''}. `
          + (r.verdict === 'accept' ? 'It meets MAOP.' : 'It falls below MAOP.');
    },
    limit: [
      {
        name: 'Defect depth', value: i => i.depth_pct_wall, limitName: 'depth limit', limit: () => 80, unit: '%', strict: true,
        verdict: r => (r.governing_condition === 'depth' ? 'FAIL' : 'PASS'), governs: r => r.governing_condition === 'depth',
      },
      {
        name: 'Failure pressure', value: (i, r) => r.failure_pressure_mpa, limitName: 'MAOP', limit: i => i.maop_mpa, unit: 'MPa', minimum: true,
        verdict: r => {
          if (r.verdict === CHECK_UNITS) return CHECK_UNITS;
          if (r.governing_condition !== 'depth') return r.governing_condition === 'failure pressure' ? 'FAIL' : 'PASS';
          return atLeast(r.failure_pressure_mpa, r.safe_pressure_mpa / r.safe_pressure_to_maop) ? 'PASS' : 'FAIL';
        },
        governs: r => r.governing_condition === 'failure pressure',
      },
      {
        name: 'Safe pressure', value: (i, r) => r.safe_pressure_mpa, limitName: 'MAOP', limit: i => i.maop_mpa, unit: 'MPa', minimum: true,
        verdict: r => {
          if (r.verdict === CHECK_UNITS) return CHECK_UNITS;
          if (r.governing_condition === 'safe pressure') return r.verdict === 'accept' ? 'PASS' : 'FAIL';
          return atLeast(r.safe_pressure_to_maop, 1) ? 'PASS' : 'FAIL';
        },
        governs: r => r.governing_condition === 'safe pressure',
      },
    ],
    sweep: {
      none: 'Failure pressure can drop abruptly as the defect length crosses the short-to-long flaw boundary (z = 20). Check each length separately.',
      y: 'failure_pressure_mpa', // The appendix still compares failure pressures for recorded cases.
    },
  }),
  primary: 'failure_pressure_mpa',
  answer: (i, r, n) => {
    if (r.verdict === CHECK_UNITS) return 'The verdict is withheld. Check the input units.';
    return `Original B31G predicts failure at ${n(r.failure_pressure_mpa)} MPa. With a safety factor of `
      + `${n(i.safety_factor)} the screening pressure is ${n(r.safe_pressure_mpa)} MPa`
      + `${r.safe_pressure_capped ? ' (set by the cap 2 SMYS t / (D Fs))' : ''} against MAOP ${n(i.maop_mpa)} MPa `
      + `(ratio ${n(r.safe_pressure_to_maop)}, screen ${r.verdict}).`;
  },
};
