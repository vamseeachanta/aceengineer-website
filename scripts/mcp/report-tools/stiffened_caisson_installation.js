'use strict';

// Report entries for stiffened_caisson_installation (format in README.md).
module.exports = {
  labels: {
    su_dss_0_kpa: ['DSS shear strength at the mudline', 's_u,D0', 'kPa'],
    su_dss_k_kpa_m: ['DSS shear strength gradient', 'k_D', 'kPa/m'],
    su_av_0_kpa: ['Average shear strength at the mudline', 's_u,av0', 'kPa'],
    su_av_k_kpa_m: ['Average shear strength gradient', 'k_av', 'kPa/m'],
    nc_tip: ['Tip bearing capacity factor', 'N_c', '—'],
    nc_heave: ['Bearing capacity factor in (A-3)', 'N_c,A-3', '—'],
    ring_heights_m: ['Stiffener heights above the skirt tip', 'h_s,i', 'm'],
    ring_width_m: ['Stiffener width', 'b_s', 'm'],
    ring_height_m: ['Stiffener height', 't_s', 'm'],
    nc_ring: ['Stiffener bearing capacity factor', 'N_c,s', '—'],
    plug_stand_m: ['Plug stand depth above the first stiffener', 'z_p', 'm'],
    su_r_kpa: ['Remoulded strength of trapped clay', 's_u,r', 'kPa'],
    self_weight_depth_m: ['Penetration by self weight', 'z_sw', 'm'],
    outside_shear_kn: ['Shear on the outside wall', 'Q_out', 'kN'],
    inside_shear_kn: ['Shear on the inside wall (A2.2)', 'Q_in', 'kN'],
    stiffener_bearing_kn: ['Stiffener bearing', 'Q_s', 'kN'],
    tip_resistance_kn: ['Skirt tip resistance', 'Q_tip', 'kN'],
    penetration_resistance_kn: ['Penetration resistance', 'Q_tot', 'kN'],
    required_underpressure_kpa: ['Necessary underpressure (A-2)', 'Δu_n', 'kPa'],
    allowable_underpressure_kpa: ['Allowable underpressure (A-3)', 'Δu_a', 'kPa'],
    within_allowable: ['Necessary within allowable', '', '—'],
    plug_heave_m: ['Soil plug heave inside the skirt', 'h_heave', 'm'],
    inside_wall_condition: ['Inside wall condition (A2.2)', '', '—'],
  },
  plot: ({ q }) => ({
    checked: i => `Installation of a ${q(i, 'diameter_m')} suction caisson with inside stiffeners to ${q(i, 'penetration_m')} in clay`,
    still: 'plug stand depth and stiffener bearing factor from tests, thixotropy after a stop, cavitation and wall buckling under suction',
    limit: [{
      name: 'Necessary underpressure', value: (i, r) => r.required_underpressure_kpa,
      limitName: 'allowable underpressure (A-3)', limit: (i, r) => r.allowable_underpressure_kpa, unit: 'kPa',
    }],
    sweep: { input: 'plug_stand_m', span: [0.5, 1.5], y: 'required_underpressure_kpa' },
  }),
  answer: (i, r, n) => `The necessary underpressure (A-2) is ${n(r.required_underpressure_kpa)} kPa against an allowable `
    + `${n(r.allowable_underpressure_kpa)} kPa (A-3), a ratio of ${n(r.required_underpressure_kpa / r.allowable_underpressure_kpa)}, `
    + `with the inside wall as "${r.inside_wall_condition}"; the skirt ${r.within_allowable ? 'reaches' : 'does not reach'} `
    + `${n(i.penetration_m)} m within the allowable value.`,
};
