'use strict';

// Report entries for suction_caisson_installation (format in README.md).
module.exports = {
  labels: {
    su_dss_avg_kpa: ['Average DSS shear strength over z', 's_u,D', 'kPa'],
    su_tip_avg_kpa: ['Average shear strength at skirt tip', 's_u,tip', 'kPa'],
    nc_tip: ['Tip bearing capacity factor', 'N_c', '—'],
    nc_heave: ['Bearing capacity factor for plug heave', 'N_c,heave', '—'],
    self_weight_depth_m: ['Penetration by self weight', 'z_sw', 'm'],
    stiffeners: ['Inside ring stiffeners (A2.2)', '', '—'],
    heights_m: ['Stiffener heights above the skirt tip', 'h_s', 'm'],
    nc_stiffener: ['Stiffener bearing capacity factor', 'N_c,s', '—'],
    plug_stand_depth_m: ['Plug stand depth', 'z_stand', 'm'],
    su_remoulded_upper_kpa: ['Remoulded strength of trapped clay', 's_u,r', 'kPa'],
    su_dss_mudline_kpa: ['DSS shear strength at the mudline', 's_u,D0', 'kPa'],
    su_dss_gradient_kpa_m: ['DSS shear strength gradient', 'k_D', 'kPa/m'],
    su_av_mudline_kpa: ['Average shear strength at the mudline', 's_u,av0', 'kPa'],
    su_av_gradient_kpa_m: ['Average shear strength gradient', 'k_av', 'kPa/m'],
    not_established: ['Not established', '', '—'],
    side_shear_kn: ['Side shear on the skirt walls', 'Q_side', 'kN'],
    tip_resistance_kn: ['Skirt tip resistance', 'Q_tip', 'kN'],
    penetration_resistance_kn: ['Penetration resistance', 'Q_tot', 'kN'],
    required_underpressure_kpa: ['Necessary underpressure', 'Δu_n', 'kPa'],
    allowable_underpressure_kpa: ['Allowable underpressure', 'Δu_a', 'kPa'],
    within_allowable: ['Necessary within allowable', '', '—'],
    plug_heave_m: ['Soil plug heave inside the skirt', 'h_heave', 'm'],
    outside_shear_kn: ['Shear on the outside skirt wall', 'Q_out', 'kN'],
    inside_shear_kn: ['Shear on the inside skirt wall (A2.2)', 'Q_in', 'kN'],
    stiffener_bearing_kn: ['Bearing on the inside stiffeners (A2.2)', 'Q_stiff', 'kN'],
    inside_wall_condition: ['Inside wall condition (A2.2)', '', '—'],
  },
  plot: ({ q }) => ({
    checked: i => `Underpressure check for a ${q(i, 'diameter_m')} suction caisson at ${q(i, 'penetration_m')} in clay`,
    still: 'pressures at intermediate depths, interaction between rings, thixotropy after a stop, cavitation in shallow water and wall buckling under suction',
    limit: [{
      name: 'Necessary underpressure', value: (i, r) => r.required_underpressure_kpa,
      limitName: 'allowable underpressure', limit: (i, r) => r.allowable_underpressure_kpa, unit: 'kPa',
    }],
    sweep: { input: 'penetration_m', span: [0.3, 1.5], y: 'required_underpressure_kpa' },
  }),
  answer: (i, r, n) => {
    const depth = n(i.penetration_m);
    if (r.within_allowable === null) return `The verdict at ${depth} m is withheld until the input units are confirmed.`;
    const required = r.required_underpressure_kpa;
    const allowable = r.allowable_underpressure_kpa;
    return `At ${depth} m, the required underpressure of ${n(required, allowable)} kPa `
      + `${r.within_allowable ? 'is within' : 'exceeds'} the allowable ${n(allowable, required)} kPa `
      + `(ratio ${n(required / allowable)}). Check intermediate depths separately.`;
  },
};
