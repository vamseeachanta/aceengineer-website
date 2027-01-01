'use strict';

// Report entries for equipment_pad_bearing_check (format in README.md).
module.exports = {
  labels: {
    equipment_weight_kn: ['Equipment operating weight', 'W_e', 'kN'],
    pad_length_m: ['Pad length along the lateral force', 'L', 'm'],
    pad_width_m: ['Pad width', 'B', 'm'],
    soil_allowable_bearing_kpa: ['Allowable bearing pressure, stated', 'q_a', 'kPa'],
    soil_class: ['IBC Table 1806.2 class of material', 'class', '—'],
    lateral_load: ['Kind of lateral force', 'load', '—'],
    lateral_force_kn: ['Total lateral force', 'F', 'kN'],
    sds: ['Design short-period spectral acceleration', 'S_DS', 'g'],
    force_height_m: ['Height of the lateral force above the pad base', 'h_F', 'm'],
    eccentricity_m: ['Static offset of the equipment weight along L, + in the force direction', 'e_0', 'm'],
    pad_weight_kn: ['Pad self-weight', 'W_pad', 'kN'],
    anchor_spacing_m: ['Spacing of anchor lines symmetric about pad center', 'd', 'm'],
    within_limits: ['All checks within their limits', 'within', '—'],
    failed_checks: ['Checks outside their limits', 'failed', '—'],
    not_established: ['Not established', '—', '—'],
    bearing_combination: ['Governing bearing combination', 'combo', '—'],
    bearing_full_contact: ['Full contact under the pad', 'contact', '—'],
    bearing_allowable_source: ['Source of the allowable bearing pressure', 'source', '—'],
    overturning_combination: ['Overturning combination', 'combo', '—'],
    sliding_basis: ['Basis of the sliding resistance', 'basis', '—'],
    bearing_vertical_kn: ['Vertical load, governing bearing case', 'P', 'kN'],
    bearing_eccentricity_m: ['Load eccentricity, governing bearing case', 'e', 'm'],
    bearing_contact_length_m: ['Contact length', 'L_c', 'm'],
    bearing_q_max_kpa: ['Peak bearing pressure', 'q_max', 'kPa'],
    bearing_q_min_kpa: ['Least bearing pressure', 'q_min', 'kPa'],
    bearing_allowable_kpa: ['Allowable bearing pressure used', 'q_a', 'kPa'],
    bearing_utilisation: ['Bearing utilisation', 'U_b', '1'],
    overturning_resisting_moment_knm: ['Resisting moment about the toe', 'M_R', 'kN m'],
    overturning_moment_knm: ['Overturning moment', 'M_OT', 'kN m'],
    overturning_ratio: ['Overturning ratio', 'M_R/M_OT', '—'],
    sliding_demand_kn: ['Sliding demand', 'H', 'kN'],
    sliding_resistance_kn: ['Sliding resistance', 'R_s', 'kN'],
    sliding_ratio: ['Sliding ratio', 'R_s/H', '—'],
    sliding_contact_area_m2: ['Contact area for sliding', 'A_c', 'm²'],
    anchor_tension_per_side_kn: ['Peak tension on either anchor line', 'T', 'kN'],
    anchor_shear_kn: ['Anchor shear', 'V', 'kN'],
    soil_vertical_kpa: ['Presumptive vertical bearing', 'q_IBC', 'kPa'],
    soil_friction_coefficient: ['Presumptive friction coefficient', 'mu', '—'],
    soil_cohesion_kpa: ['Presumptive cohesion', 'c', 'kPa'],
  },
  plot: ({ q }) => ({
    checked: i => `Bearing, overturning and sliding of a ${q(i, 'pad_length_m')} by ${q(i, 'pad_width_m')} equipment pad`,
    still: 'passive lateral bearing, pad flexure and punching, and anchor design to ASCE 7-16 13.4.2',
    limit: [
      { name: 'Peak bearing pressure', value: (i, r) => r.bearing_q_max_kpa, limitName: 'the allowable bearing pressure',
        limit: (i, r) => r.bearing_allowable_kpa, unit: 'kPa' },
      { name: 'Overturning moment', value: (i, r) => r.overturning_moment_knm, limitName: 'the resisting moment',
        limit: (i, r) => r.overturning_resisting_moment_knm, unit: 'kN m' },
      { name: 'Sliding demand', value: (i, r) => r.sliding_demand_kn, limitName: 'the sliding resistance',
        limit: (i, r) => r.sliding_resistance_kn, unit: 'kN' },
    ],
    sweep: { input: 'lateral_force_kn', span: [0.2, 1.8], y: 'bearing_q_max_kpa' },
  }),
  answer: (i, r, n) => {
    const none = r.sliding_demand_kn === 0 && r.overturning_moment_knm === 0;
    const ratio = v => (none ? 'none (no lateral demand)' : v == null ? 'not established' : n(v));
    return `Peak bearing is ${r.bearing_q_max_kpa == null ? 'not established (resultant outside the pad)' : `${n(r.bearing_q_max_kpa)} kPa`} `
      + `against ${n(r.bearing_allowable_kpa)} kPa (bearing ratio ${r.bearing_utilisation == null ? 'none' : n(r.bearing_utilisation)}); `
      + `overturning ratio M_R/M_OT ${ratio(r.overturning_ratio)}, sliding ratio R_s/H ${ratio(r.sliding_ratio)}.`;
  },
  primary: 'bearing_q_max_kpa',
};
