'use strict';

// Report entries for swab_surge_screen (format in README.md).
module.exports = {
  labels: {
    pipe_od_in: ['Pipe outside diameter', 'D_p', 'in'],
    pipe_id_in: ['Pipe inside diameter', 'Did', 'in'],
    mud_density_ppg: ['Mud density', 'MW', 'ppg'],
    tvd_ft: ['True vertical depth', 'TVD', 'ft'],
    plastic_viscosity_cp: ['Plastic viscosity', 'PV', 'cP'],
    yield_point_lbf_100ft2: ['Yield point', 'YP', 'lbf/100 ft2'],
    trip_speed_ft_min: ['Trip speed', 'Vp', 'ft/min'],
    pore_pressure_emw_ppg: ['Pore pressure', 'EMW_pore', 'ppg'],
    fracture_emw_ppg: ['Fracture pressure', 'EMW_frac', 'ppg'],
    clinging_constant: ['Clinging constant', 'Kc', '-'],
    pipe_end: ['Pipe end', '—', '—'],
    effective_velocity_ft_min: ['Effective annular mud velocity', 'V_e', 'ft/min'],
    pressure_psi: ['Swab or surge pressure', 'dp', 'psi'],
    surge_emw_ppg: ['EMW running in (surge)', 'EMW_surge', 'ppg'],
    swab_emw_ppg: ['EMW pulling out (swab)', 'EMW_swab', 'ppg'],
    swab_limited_ft_min: ['Pulling-out speed limit', 'V_swab', 'ft/min'],
    surge_limited_ft_min: ['Running-in speed limit', 'V_surge', 'ft/min'],
    governing_ft_min: ['Governing trip speed', 'V_max', 'ft/min'],
    laminar_critical_trip_speed_ft_min: ['Laminar critical trip speed (annular Re 2,100, assumed)', 'V_crit', 'ft/min'],
  },
  plot: () => ({
    checked: () => 'Swab and surge pressure at the trip speed, and the trip speed limits inside the pore/fracture window, capped at the laminar critical trip speed',
    still: 'turbulent friction above the laminar critical trip speed, acceleration and transient surge, gel breaking, the measured-depth friction length and the BHA',
    limit: { none: 'The pore and fracture pressures are the limits; no further trip margin is applied.' },
    sweep: { none: 'The trip speed is one input; the result is linear in it above the yield-point offset.' },
  }),
  answer: (i, r, n) => `Swab or surge pressure ${n(r.pressure_psi)} psi at ${n(i.trip_speed_ft_min)} ft/min: `
    + `${n(r.surge_emw_ppg)} ppg running in and ${n(r.swab_emw_ppg)} ppg pulling out. Speed limits `
    + `${n(r.swab_limited_ft_min)} ft/min pulling out and ${n(r.surge_limited_ft_min)} ft/min running in. `
    + `Neither limit exceeds the laminar critical trip speed of ${n(r.laminar_critical_trip_speed_ft_min)} ft/min.`,
};
