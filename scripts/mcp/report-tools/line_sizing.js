'use strict';

// Report entries for line_sizing (format in README.md).
module.exports = {
  labels: {
    phase: ['Phase'],
    flow_m3_s: ['Actual volume flow', 'Q', 'm³/s'],
    density_kg_m3: ['Fluid density', 'ρ', 'kg/m³'],
    viscosity_pa_s: ['Dynamic viscosity', 'μ', 'Pa s'],
    length_m: ['Length', 'L', 'm'],
    roughness_m: ['Absolute roughness', 'ε', 'm'],
    fittings_k: ['Sum of fitting loss coefficients', 'ΣK', '—'],
    elevation_change_m: ['Outlet elevation above inlet', 'Δz', 'm'],
    inlet_pressure_pa_abs: ['Inlet pressure, absolute', 'p1', 'Pa'],
    erosional_c_us: ['API RP 14E constant, US customary units', 'C', 'ft/s (lb/ft³)^0.5'],
    erosional_c_basis: ['Basis of C'],
    velocity_limit_m_s: ['Velocity limit by service', 'V_lim', 'm/s'],
    schedules: ['Schedules tried'],
    candidate_nps: ['Sizes tried', 'NPS', 'in'],
    maximum_pressure_drop_pa: ['Pressure-drop budget', 'Δp_max', 'Pa'],
    nps: ['Nominal pipe size', 'NPS', 'in'],
    schedule: ['Schedule'],
    inner_diameter_m: ['Inside diameter', 'd', 'm'],
    wall_thickness_m: ['Nominal wall thickness', 't', 'm'],
    velocity_m_s: ['Mean velocity', 'V', 'm/s'],
    reynolds: ['Reynolds number', 'Re', '—'],
    regime: ['Flow regime', 'regime', '—'],
    friction_factor: ['Darcy friction factor', 'f', '—'],
    pressure_drop_pa: ['Pressure drop', 'Δp', 'Pa'],
    outlet_pressure_pa_abs: ['Outlet pressure, absolute', 'p2', 'Pa'],
    flow_method: ['Pressure-drop method'],
    erosional_velocity_m_s: ['API RP 14E erosional velocity', 'Ve', 'm/s'],
  },
  plot: () => ({
    checked: () => 'Smallest catalogue pipe size within the velocity limit and any pressure-drop budget',
    still: 'the velocity limit, roughness, fitting K and C against a cited source, and the wall of the chosen size for pressure',
    limit: [{ name: 'Velocity', value: (i, r) => r.velocity_m_s, limitName: 'the velocity limit',
      limit: i => i.velocity_limit_m_s, unit: 'm/s' }],
    sweep: { input: 'flow_m3_s', span: [0.5, 1.5], y: 'velocity_m_s' },
  }),
  // The report supplies validated inputs, a successful line_sizing result and its number formatter.
  answer: (i, r, n) => {
    const velocity = i.phase === 'gas' ? 'Isothermal outlet velocity' : 'Mean velocity';
    const line = `NPS ${n(r.nps)} schedule ${r.schedule} has a bore of ${n(r.inner_diameter_m)} m. ${velocity} is `
      + `${n(r.velocity_m_s)} m/s against ${n(i.velocity_limit_m_s)} m/s.`;
    if (r.pressure_drop_pa === null) return `${line} Two-phase pressure drop was not calculated.`;
    const pressure = r.flow_method === 'inlet_density' ? 'The inlet-density estimate of pressure drop' : 'Pressure drop';
    return `${line} ${pressure} is ${n(r.pressure_drop_pa)} Pa.`;
  },
};
