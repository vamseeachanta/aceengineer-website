'use strict';

// Report entries for line_pressure_drop (format in README.md).
module.exports = {
  labels: {
    flow_m3_h: ['Volume flow', 'Q', 'm³/h'],
    inner_diameter_m: ['Inside diameter', 'd', 'm'],
    length_m: ['Length', 'L', 'm'],
    roughness_m: ['Absolute roughness', 'ε', 'm'],
    density_kg_m3: ['Fluid density', 'ρ', 'kg/m³'],
    kinematic_viscosity_m2_s: ['Kinematic viscosity', 'ν', 'm²/s'],
    minor_loss_k: ['Sum of fitting loss coefficients', 'ΣK', '—'],
    elevation_change_m: ['Outlet elevation above inlet', 'Δz', 'm'],
    velocity_limit_m_s: ['Velocity limit by service', 'V_lim', 'm/s'],
    velocity_m_s: ['Mean velocity', 'V', 'm/s'],
    reynolds: ['Reynolds number', 'Re', '—'],
    regime: ['Flow regime', 'regime', '—'],
    friction_factor: ['Darcy friction factor', 'f', '—'],
    swamee_jain_friction_factor: ['Darcy friction factor (Swamee-Jain check)', 'f_SJ', '—'],
    swamee_jain_spread_percent: ['Swamee-Jain against Colebrook-White', 'Δf', '%'],
    friction_head_m: ['Friction head loss', 'h_f', 'm'],
    minor_head_m: ['Fitting head loss', 'h_m', 'm'],
    head_loss_m: ['Head loss', 'h', 'm'],
    total_head_m: ['Head loss plus elevation change', 'h_tot', 'm'],
    pressure_drop_kpa: ['Frictional pressure drop', 'Δp', 'kPa'],
    total_pressure_drop_kpa: ['Pressure drop with elevation', 'Δp_tot', 'kPa'],
    velocity_check_status: ['Velocity check', 'check', '—'],
    velocity_utilisation: ['Velocity over its limit', 'V/V_lim', '—'],
  },
  plot: () => ({
    checked: i => `Head loss of one line of ${i.inner_diameter_m} m bore and ${i.length_m} m length`,
    still: 'the fitting K values and the velocity limit by service against a cited public source, and any pump curve',
    limit: [{ name: 'Mean velocity', value: (i, r) => r.velocity_m_s, limitName: 'the service velocity limit',
      limit: i => i.velocity_limit_m_s, unit: 'm/s' }],
    sweep: { input: 'flow_m3_h', span: [0.5, 1.5], y: 'head_loss_m' },
  }),
  answer: (i, r, n) => `The head loss is ${n(r.head_loss_m)} m. `
    + (r.velocity_check_status === 'CHECK_UNITS' ? 'Velocity verdict withheld. Check the input units.'
      : r.velocity_utilisation === null ? 'The velocity ratio needs a service limit.'
        : `The velocity ratio is ${n(r.velocity_utilisation)} against the ${n(i.velocity_limit_m_s)} m/s limit (${r.velocity_check_status}).`),
};
