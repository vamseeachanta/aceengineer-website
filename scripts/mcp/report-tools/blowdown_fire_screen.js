'use strict';

// Report entries for blowdown_fire_screen (format in README.md).
module.exports = {
  labels: {
    q_kw_m2: ['Incident fire heat flux', 'q', 'kW/m²'],
    rho_kg_m3: ['Wall density', 'ρ', 'kg/m³'],
    cp_j_kg_k: ['Wall specific heat', 'c', 'J/(kg·K)'],
    k_w_m_k: ['Wall thermal conductivity', 'k', 'W/(m·K)'],
    wt_m: ['Wall thickness', 't', 'm'],
    od_m: ['Pipe outside diameter', 'OD', 'm'],
    'blowdown_fire_screen.alpha': ['Absorptivity of the fire flux', 'α', '—'],
    eps: ['Wall emissivity', 'ε', '—'],
    h_w_m2_k: ['Convection coefficient to the sink', 'h', 'W/(m²·K)'],
    wall_c: ['Wall temperature at fire start', 'T0', '°C'],
    sink_c: ['Sink temperature', 'Ts', '°C'],
    p0_mpa: ['Initial gauge pressure', 'p0', 'MPa'],
    p_curve: ['Depressuring curve (s, MPa)'],
    s_curve: ['Strength against temperature (°C, MPa)'],
    delay_s: ['Detection to blowdown start', 't_d', 's'],
    fire_s: ['Fire duration screened', 't_f', 's'],
    'blowdown_fire_screen.status': ['Outcome'],
    time_to_rupture_s: ['Time to rupture', 't_r', 's'],
    stop_time_s: ['Time the run stopped', 't_stop', 's'],
    peak_wall_temperature_c: ['Peak wall temperature', 'T_max', '°C'],
    biot_number: ['Biot number', 'Bi', '—'],
    lumped_model_valid: ['Lumped model holds (Bi < 0.1)'],
    samples: ['Samples of the history', 'n', '—'],
    at_stop: ['At the stop'],
    wall_temperature_c: ['Wall temperature', 'T', '°C'],
    pressure_mpa: ['Gauge pressure', 'p', 'MPa'],
    hoop_stress_mpa: ['Hoop stress', 'σ_h', 'MPa'],
    strength_mpa: ['Strength at temperature', 'S', 'MPa'],
  },
  plot: () => ({
    checked: i => `Heat-up and rupture of a ${Number((i.wt_m * 1000).toPrecision(6))} mm wall in a ${i.q_kw_m2} kW/m² fire`,
    still: 'the fire flux and its duration, the heat taken by liquid contents, longitudinal and local stresses, creep, '
      + 'and the blowdown hydraulics behind the depressuring curve',
    limit: { none: 'The strength curve is the user\'s; the tool reports the first time the hoop stress reaches it.' },
    sweep: { input: 'delay_s', span: [0.5, 1.5], y: 'stop_time_s' },
  }),
  answer: (i, r, n) => (r.status === 'rupture'
    ? `The wall reaches its strength after ${n(r.time_to_rupture_s)} s at ${n(r.at_stop.wall_temperature_c)} °C.`
    : r.status === 'no_rupture'
      ? `The wall does not reach its strength within ${n(r.stop_time_s)} s (peak ${n(r.peak_wall_temperature_c)} °C).`
      : `The wall leaves the range of the strength curve after ${n(r.stop_time_s)} s; the rupture time is not established.`),
};
