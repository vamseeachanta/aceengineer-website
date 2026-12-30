'use strict';

// Report entries for surface_pressure_masp (format in README.md).
module.exports = {
  labels: {
    water_depth_ft: ['Water depth', 'WD', 'ft'],
    air_gap_ft: ['Datum above sea level', 'air gap', 'ft'],
    total_depth_ft: ['Total depth', 'TD', 'ft'],
    mud_ppg: ['Mud weight', 'MW', 'ppg'],
    shoe_fracture_ppg: ['Fracture gradient at the shoe', 'FG', 'ppg'],
    influx_ppg: ['Influx density', 'rho_i', 'ppg'],
    seawater_ppg: ['Sea-water density', 'rho_sw', 'ppg'],
    overbalance_ppg: ['Overbalance of mud on pore pressure', 'dMW_ob', 'ppg'],
    fg_offset_ppg: ['Offset added to the fracture gradient', 'dFG', 'ppg'],
    hc_fraction: ['Hydrocarbon fraction, partial evacuation', 'f_hc', '-'],
    applied_psi: ['Pressure applied at surface', 'P_app', 'psi'],
    hole_in: ['Hole diameter', 'D_h', 'in'],
    pipe_od_in: ['Pipe outside diameter', 'D_p', 'in'],
    bottom_hole_psi: ['Pore pressure at TD', 'P_bh', 'psi'],
    shut_in_surface_psi: ['Shut-in surface pressure', 'P_s', 'psi'],
    mud_column_holds_well: ['Mud column holds the well'],
    mudline_differential_psi: ['Mudline differential', 'P_ml', 'psi'],
    masp_partial_psi: ['Surface pressure, partial evacuation', 'P_pe', 'psi'],
    masp_full_psi: ['Surface pressure, full evacuation', 'P_fe', 'psi'],
    masp_shoe_psi: ['Shoe-limited pressure', 'P_shoe', 'psi'],
    shoe_broken_down: ['Shoe broken down by the mud'],
    influx_volume_bbl: ['Influx volume', 'V_i', 'bbl'],
    annulus_below_mudline_bbl: ['Annulus volume below the mudline', 'V_ann', 'bbl'],
    masp_psi: ['Maximum anticipated surface pressure', 'MASP', 'psi'],
  },
  plot: () => ({
    checked: () => 'Static surface pressure of a vertical well for the shut-in and evacuation cases',
    still: 'gas expansion and migration, temperature, circulation and the rating of casing, wellhead, riser and BOP',
    limit: { none: 'No limit is an input: MASP is not compared with an equipment rating.' },
    sweep: { input: 'influx_ppg', span: [0.5, 1.5], y: 'masp_psi' },
  }),
  answer: (i, r, n) => `MASP ${n(r.masp_psi)} psi (${r.governing_case.replace(/_/g, ' ')}); shut-in `
    + `${n(r.shut_in_surface_psi)} psi, partial evacuation ${n(r.masp_partial_psi)} psi, full evacuation `
    + `${n(r.masp_full_psi)} psi; shoe-limited pressure ${n(r.masp_shoe_psi)} psi.`,
};
