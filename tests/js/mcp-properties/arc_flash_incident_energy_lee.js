'use strict';

// Property spec for arc_flash_incident_energy_lee; the format is in _helpers.js.
const { uniform, logUniform, notAbove, close } = require('./_helpers');

module.exports = {
  // Invented buses: 0.2 kV to 230 kV, 1 kA to 80 kA bolted, 0.01 s to 2 s clearing, 300 mm to 10 m away.
  cases: r => ({
    system_voltage_kv: logUniform(r, 0.2, 230),
    bolted_fault_current_ka: logUniform(r, 1, 80),
    clearing_time_s: logUniform(r, 0.01, 2),
    working_distance_mm: logUniform(r, 300, 10000),
    boundary_energy_cal_per_cm2: uniform(r, 0.5, 8),
  }),
  paths: [
    // Moving away from the arc cannot raise the incident energy; doubling the distance quarters it.
    args => ({
      args: { ...args, working_distance_mm: args.working_distance_mm * 2 },
      check: (a, b) => notAbove(b.incident_energy_j_per_cm2, a.incident_energy_j_per_cm2)
        && close(b.incident_energy_j_per_cm2, a.incident_energy_j_per_cm2 / 4, 1e-12),
    }),
    // A longer clearing time cannot lower the energy or shrink the boundary.
    args => ({
      args: { ...args, clearing_time_s: args.clearing_time_s * 1.15 },
      check: (a, b) => notAbove(a.incident_energy_j_per_cm2, b.incident_energy_j_per_cm2)
        && notAbove(a.arc_flash_boundary_mm, b.arc_flash_boundary_mm),
    }),
    // A higher boundary energy cannot move the boundary outward; the incident energy does not change.
    args => ({
      args: { ...args, boundary_energy_cal_per_cm2: args.boundary_energy_cal_per_cm2 * 1.15 },
      check: (a, b) => notAbove(b.arc_flash_boundary_mm, a.arc_flash_boundary_mm)
        && a.incident_energy_j_per_cm2 === b.incident_energy_j_per_cm2,
    }),
  ],
};
