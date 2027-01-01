'use strict';

// Report entries for arc_flash_incident_energy_lee (format in README.md).
module.exports = {
  labels: {
    system_voltage_kv: ['System line-to-line voltage', 'V', 'kV'],
    bolted_fault_current_ka: ['Bolted three-phase fault current', 'I_bf', 'kA'],
    clearing_time_s: ['Arcing (clearing) time', 't', 's'],
    working_distance_mm: ['Working distance', 'D', 'mm'],
    boundary_energy_cal_per_cm2: ['Boundary energy', 'E_B', 'cal/cm2'],
    incident_energy_j_per_cm2: ['Incident energy at the working distance', 'E', 'J/cm2'],
    incident_energy_cal_per_cm2: ['Incident energy at the working distance', 'E', 'cal/cm2'],
    arc_flash_boundary_mm: ['Distance at the boundary energy (the arc flash boundary only at 1.2 cal/cm2)', 'D_B', 'mm'],
    boundary_energy_j_per_cm2: ['Boundary energy', 'E_B', 'J/cm2'],
    in_ieee_1584_voltage_range: ['Voltage inside the IEEE 1584-2018 voltage range', '0.208 kV <= V <= 15 kV', '—'],
    ppe_category: ['PPE category', 'NFPA 70E', '—'],
  },
  plot: ({ q }) => ({
    checked: i => `Lee-method incident energy at ${q(i, 'working_distance_mm')} from the arc`,
    still: 'the IEEE 1584-2018 empirical model, the arcing-current reduction, the enclosure correction and the PPE category',
    limit: { none: 'The tool gives no energy limit; the boundary is where the energy equals the boundary energy.' },
    sweep: { input: 'working_distance_mm', span: [0.5, 2], y: 'incident_energy_cal_per_cm2' },
  }),
  // Inputs as the tool accepts them (mcp-server/validate.js has checked them); the result is the tool's own.
  answer: (i, r, n) => {
    const eb = i.boundary_energy_cal_per_cm2 === undefined ? 1.2 : i.boundary_energy_cal_per_cm2;
    const distance = eb === 1.2
      ? `the arc flash boundary (1.2 cal/cm2) is ${n(r.arc_flash_boundary_mm)} mm`
      : `the energy falls to ${n(eb)} cal/cm2 at ${n(r.arc_flash_boundary_mm)} mm; this is not the arc flash boundary, `
        + 'which is at 1.2 cal/cm2';
    const range = r.in_ieee_1584_voltage_range
      ? '; the voltage is inside the IEEE 1584-2018 voltage range (its current, gap and distance ranges are not checked), '
        + 'and the empirical model is not applied.'
      : i.system_voltage_kv < 15
        ? '; the voltage is below the IEEE 1584-2018 range, where the accuracy of the Lee value is not established.'
        : '.';
    return `Lee-method incident energy is ${n(r.incident_energy_cal_per_cm2)} cal/cm2 `
      + `(${n(r.incident_energy_j_per_cm2)} J/cm2) and ${distance}${range}`;
  },
};
