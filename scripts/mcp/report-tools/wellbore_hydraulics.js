'use strict';

// Report entries for wellbore_hydraulics (format in README.md).
module.exports = {
  labels: {
    pipe_od_in: ['Pipe outside diameter', 'D_p', 'in'],
    hole_in: ['Hole diameter', 'D_h', 'in'],
    mud_ppg: ['Mud weight', 'MW', 'ppg'],
    flow_gpm: ['Pump flow rate', 'q', 'gal/min'],
    tvd_ft: ['True vertical depth', 'TVD', 'ft'],
    measured_depth_ft: ['Measured depth, flow length', 'MD', 'ft'],
    pv_cp: ['Plastic viscosity', 'PV', 'cP'],
    yp_lbf_100ft2: ['Yield point', 'YP', 'lbf/100 ft²'],
    annular_velocity_ft_min: ['Annular velocity', 'AV', 'ft/min'],
    annular_loss_psi: ['Annular friction loss', 'Δp_a', 'psi'],
    ecd_ppg: ['Equivalent circulating density', 'ECD', 'ppg'],
    cuttings_transport_ratio: ['Cuttings transport ratio', 'CTR', '-'],
  },
  plot: () => ({
    checked: () => 'Laminar Bingham-plastic annular loss and ECD of one pipe-in-hole annulus',
    still: 'turbulent flow, string bore and bit losses, cuttings load, temperature effects on the mud and the fracture gradient',
    limit: { none: 'No limit is an input: ECD is not compared with a fracture gradient.' },
    sweep: { input: 'flow_gpm', span: [0.5, 1.5], y: 'ecd_ppg' },
  }),
  answer: (i, r, n) => `ECD ${n(r.ecd_ppg)} ppg from an annular loss of ${n(r.annular_loss_psi)} psi; annular velocity `
    + `${n(r.annular_velocity_ft_min)} ft/min, cuttings transport ratio ${n(r.cuttings_transport_ratio)}.`,
};
