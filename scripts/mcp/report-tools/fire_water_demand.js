'use strict';

// Report entries for fire_water_demand (format in README.md).
module.exports = {
  labels: {
    deluge_zones: ['Deluge zones discharging at once'],
    zones: ['Deluge zones'],
    'fire_water_demand.name': ['Zone'],
    'fire_water_demand.area_m2': ['Protected area', 'A', 'm²'],
    application_rate_lpm_m2: ['Application rate', 'r', 'L/(min·m²)'],
    'fire_water_demand.flow_m3_h': ['Zone flow', 'Q_i', 'm³/h'],
    rate_basis: ['Basis of the application rates'],
    hydrant_basis: ['Basis of the hydrant flow'],
    ring_main: ['Ring main, two paths'],
    path_a_length_m: ['Length of path a', 'L_a', 'm'],
    path_b_length_m: ['Length of path b', 'L_b', 'm'],
    minor_loss_k_a: ['Fittings sum on path a', 'K_a', '1'],
    minor_loss_k_b: ['Fittings sum on path b', 'K_b', '1'],
    'fire_water_demand.elevation_change_m': ['Rise to the remote node', 'Δz', 'm'],
    'fire_water_demand.velocity_limit_m_s': ['Velocity upper bound for both paths', 'V_lim', 'm/s'],
    path_a_flow_m3_h: ['Flow in path a', 'Q_a', 'm³/h'],
    path_b_flow_m3_h: ['Flow in path b', 'Q_b', 'm³/h'],
    path_a_velocity_m_s: ['Velocity in path a', 'V_a', 'm/s'],
    path_b_velocity_m_s: ['Velocity in path b', 'V_b', 'm/s'],
    path_a_velocity_check: ['Velocity check, path a'],
    path_b_velocity_check: ['Velocity check, path b'],
    limit_m_s: ['Velocity limit', 'V_lim', 'm/s'],
    margin_m_s: ['Velocity margin', 'ΔV', 'm/s'],
    'fire_water_demand.head_loss_m': ['Ring head loss, each path', 'h', 'm'],
    hydrant_count: ['Hydrants at once', 'n_h', '—'],
    hydrant_flow_m3_h: ['Hydrant flow', 'Q_h', 'm³/h'],
    remote_pressure_required_kpa: ['Pressure at the remote node', 'p_remote', 'kPa'],
    deluge_flow_m3_h: ['Deluge flow', 'Q_d', 'm³/h'],
    demand_m3_h: ['Fire-water demand', 'Q', 'm³/h'],
    pump_discharge_pressure_kpa: ['Pump discharge pressure', 'p_pump', 'kPa'],
    pump_head_m: ['Pump head', 'H', 'm'],
  },
  plot: () => ({
    checked: () => 'Fire-water demand of the design fire area and the pump head on a two-path ring main',
    still: 'the application rates against the governing standard, other fire areas, sectioning valves and pump redundancy with fire_pump_redundancy',
    limit: { none: 'No limit is an input: the tool returns a demand and a pump head, not a verdict.' },
    sweep: { input: 'remote_pressure_required_kpa', span: [0.5, 1.5], y: 'pump_discharge_pressure_kpa' },
  }),
  answer: (i, r, n) => `The demand is ${n(r.demand_m3_h)} m³/h`
    + (r.pump_discharge_pressure_kpa === null ? '.' : `; the pump must deliver ${n(r.pump_discharge_pressure_kpa)} kPa `
      + `(${n(r.pump_head_m)} m head) at the ring main.`),
};
