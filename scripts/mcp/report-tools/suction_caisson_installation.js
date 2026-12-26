'use strict';

// Report entries for suction_caisson_installation (format in README.md).
module.exports = {
  labels: {
    penetration_m: ['Skirt penetration depth', 'z', 'm'],
    su_dss_avg_kpa: ['Average DSS shear strength over z', 's_u,D', 'kPa'],
    su_tip_avg_kpa: ['Average shear strength at skirt tip', 's_u,tip', 'kPa'],
    nc_tip: ['Tip bearing capacity factor', 'N_c', '—'],
    nc_heave: ['Bearing capacity factor in (A-3)', 'N_c,A-3', '—'],
    self_weight_depth_m: ['Penetration by self weight', 'z_sw', 'm'],
    side_shear_kn: ['Side shear on the skirt walls', 'Q_side', 'kN'],
    tip_resistance_kn: ['Skirt tip resistance', 'Q_tip', 'kN'],
    penetration_resistance_kn: ['Penetration resistance', 'Q_tot', 'kN'],
    required_underpressure_kpa: ['Necessary underpressure (A-2)', 'Δu_n', 'kPa'],
    allowable_underpressure_kpa: ['Allowable underpressure (A-3)', 'Δu_a', 'kPa'],
    within_allowable: ['Necessary within allowable', '', '—'],
    plug_heave_m: ['Soil plug heave inside the skirt', 'h_heave', 'm'],
  },
  plot: ({ q }) => ({
    checked: i => `Installation of a ${q(i, 'diameter_m')} suction caisson to ${q(i, 'penetration_m')} in clay`,
    still: 'inside stiffeners, thixotropy after a stop, cavitation in shallow water and wall buckling under suction',
    limit: [{
      name: 'Necessary underpressure', value: (i, r) => r.required_underpressure_kpa,
      limitName: 'allowable underpressure (A-3)', limit: (i, r) => r.allowable_underpressure_kpa, unit: 'kPa',
    }],
    sweep: { input: 'penetration_m', span: [0.3, 1.5], y: 'required_underpressure_kpa' },
  }),
  answer: (i, r, n) => `The necessary underpressure (A-2) is ${n(r.required_underpressure_kpa)} kPa against an allowable `
    + `${n(r.allowable_underpressure_kpa)} kPa (A-3), a ratio of ${n(r.required_underpressure_kpa / r.allowable_underpressure_kpa)}; `
    + `the skirt ${r.within_allowable ? 'reaches' : 'does not reach'} ${n(i.penetration_m)} m within the allowable value.`,
};
