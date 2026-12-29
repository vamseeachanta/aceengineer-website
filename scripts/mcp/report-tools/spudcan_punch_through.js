'use strict';

// Report entries for spudcan_punch_through (format in README.md).
module.exports = {
  labels: {
    spudcan_diameter_m: ['Spudcan equivalent diameter', 'D', 'm'],
    spudcan_area_m2: ['Spudcan bearing area', 'A', 'm²'],
    sand_thickness_m: ['Sand layer thickness', 'H', 'm'],
    interface_su_kpa: ['Clay undrained shear strength at the interface', 's_u0', 'kPa'],
    clay_gradient_kpa_m: ['Clay strength gradient', 'k', 'kPa/m'],
    sand_weight_kn_m3: ['Sand submerged unit weight', "γ'_s", 'kN/m³'],
    clay_weight_kn_m3: ['Clay submerged unit weight', "γ'_c", 'kN/m³'],
    relative_density: ['Sand relative density', 'I_D', '—'],
    preload_kn: ['Leg preload', 'V_p', 'kN'],
    critical_state_friction_deg: ['Critical-state friction angle', "φ'_cv", '°'],
    log_crushing_strength_kpa: ['Natural log of crushing strength in kPa', 'Q', '—'],
    base_cone_angle_deg: ['Spudcan base cone angle', 'β', '°'],
    peak_load_kn: ['Peak sand reaction', 'V_peak', 'kN'],
    peak_depth_m: ['Depth of the peak', '0.12 H', 'm'],
    peak_pressure_kpa: ['Peak sand pressure', 'q_peak', 'kPa'],
    interface_load_kn: ['Clay reaction at the interface', 'V_int', 'kN'],
    interface_depth_m: ['Interface depth', 'H', 'm'],
    interface_pressure_kpa: ['Clay pressure at the interface', 'q_int', 'kPa'],
    post_peak_drop_kn: ['Drop of reaction after the peak', 'V_peak - V_int', 'kN'],
    capacity_drop: ['Resistance falls after the peak', '—', '—'],
    preload_utilisation_of_peak: ['Preload share of the peak', 'V_p / V_peak', '—'],
    preload_reaches_peak: ['Preload reaches the peak', '—', '—'],
    punch_through_flag: ['Punch-through flagged', '—', '—'],
    curve: ['Load-penetration curve', '—', '—'],
    bearing_depth_m: ['Bearing-plane depth below mudline', 'z', 'm'],
    pressure_kpa: ['Bearing pressure', 'q', 'kPa'],
    reaction_kn: ['Leg reaction', 'V', 'kN'],
    curve_branch: ['Curve segment', '—', '—'],
    peak_recovery_depth_m: ['Depth where the clay carries the peak again', 'z_rec', 'm'],
    preload_equilibrium_depth_m: ['Static equilibrium depth under the preload', 'z_eq', 'm'],
  },
  plot: ({ q }) => ({
    checked: i => `Punch-through screen of a ${q(i, 'spudcan_diameter_m')} spudcan on ${q(i, 'sand_thickness_m')} of sand over clay under ${q(i, 'preload_kn')}`,
    still: 'the soil profile against the site investigation, the friction angle and crushing strength of the sand, the spudcan shape, and the dynamic and factored checks',
    limit: { none: 'No limit is an input: the flag compares the preload with the peak reaction, without a safety factor.' },
    sweep: { input: 'interface_su_kpa', span: [0.8, 1.2], y: 'peak_load_kn' },
  }),
  answer: (i, r, n) => {
    const change = r.capacity_drop ? 'falling to' : r.interface_load_kn > r.peak_load_kn ? 'rising to' : 'remaining at';
    return `The peak sand reaction is ${n(r.peak_load_kn)} kN at ${n(r.peak_depth_m)} m, ${change} `
      + `${n(r.interface_load_kn)} kN at the clay interface. Punch-through is ${r.punch_through_flag ? '' : 'not '}flagged for `
      + `${n(i.preload_kn)} kN.`
      + (r.preload_equilibrium_depth_m === null ? ' There is no finite equilibrium depth under this preload.' : '');
  },
};
