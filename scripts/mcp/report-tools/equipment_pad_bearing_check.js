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
    mounting_height_m: ['Equipment mounting height above the pad base', 'h_m', 'm'],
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
  plot: ({ n, q }) => {
    // Each row carries the tool's own verdict, so a failed check is never charted as within limit.
    // A withheld or open overall verdict (within_limits null) leaves every row that did not fail withheld.
    const verdict = check => r => (r.failed_checks.includes(check) ? 'FAIL'
      : r.within_limits === null ? null : 'PASS');
    const governs = check => r => r.failed_checks.includes(check);
    // Every failed check by name, including one that has no ratio to chart.
    const why = {
      bearing: r => (r.bearing_q_max_kpa == null ? 'resultant outside the pad' : `bearing ratio ${n(r.bearing_utilisation)}`),
      overturning: r => (r.overturning_resisting_moment_knm <= 0
        ? `resisting moment ${n(r.overturning_resisting_moment_knm)} kN m, not positive`
        : `ratio M_R/M_OT ${n(r.overturning_ratio)}`),
      sliding: r => `ratio R_s/H ${n(r.sliding_ratio)}`,
    };
    const failed = (i, r) => {
      if (!r.failed_checks.length) return null;
      const parts = r.failed_checks.map(c => `${c} (${why[c](r)})`);
      const list = parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)} fail` : `${parts[0]} fails`;
      return list[0].toUpperCase() + list.slice(1);
    };
    return {
      checked: i => `Bearing, overturning and sliding of a ${q(i, 'pad_length_m')} by ${q(i, 'pad_width_m')} equipment pad`,
      still: 'passive lateral bearing, pad flexure and punching, and anchor design to ASCE 7-16 13.4.2',
      governs: (i, r) => {
        const text = failed(i, r);
        return text && `${text}.`;
      },
      limit: {
        rows: [
          { name: 'Peak bearing pressure', value: (i, r) => r.bearing_q_max_kpa, limitName: 'allowable bearing pressure',
            limit: (i, r) => r.bearing_allowable_kpa, unit: 'kPa', verdict: verdict('bearing'), governs: governs('bearing') },
          // A resisting moment of zero or less has no demand-to-resistance ratio, so the row is left out.
          { name: 'Overturning moment', value: (i, r) => r.overturning_moment_knm, limitName: 'resisting moment',
            limit: (i, r) => (r.overturning_resisting_moment_knm > 0 ? r.overturning_resisting_moment_knm : null),
            unit: 'kN m', verdict: verdict('overturning'), governs: governs('overturning') },
          { name: 'Sliding demand', value: (i, r) => r.sliding_demand_kn, limitName: 'sliding resistance',
            limit: (i, r) => r.sliding_resistance_kn, unit: 'kN', verdict: verdict('sliding'), governs: governs('sliding') },
        ],
        failed,
      },
      sweep: { input: 'lateral_force_kn', span: [0.2, 1.8], y: 'bearing_q_max_kpa' },
    };
  },
  answer: (i, r, n) => {
    const overturning = r.overturning_resisting_moment_knm <= 0
      ? `overturning ratio M_R/M_OT none (resisting moment ${n(r.overturning_resisting_moment_knm)} kN m, not positive)`
      : r.overturning_moment_knm === 0 ? 'no overturning moment' : `overturning ratio M_R/M_OT ${n(r.overturning_ratio)}`;
    const sliding = r.sliding_demand_kn === 0 ? 'none (no lateral demand)'
      : r.sliding_ratio == null ? 'not established' : n(r.sliding_ratio);
    return `Peak bearing is ${r.bearing_q_max_kpa == null ? 'not established (resultant outside the pad)' : `${n(r.bearing_q_max_kpa)} kPa`} `
      + `against ${n(r.bearing_allowable_kpa)} kPa (bearing ratio ${r.bearing_utilisation == null ? 'none' : n(r.bearing_utilisation)}); `
      + `${overturning}, sliding ratio R_s/H ${sliding}.`;
  },
  primary: 'bearing_q_max_kpa',
};
