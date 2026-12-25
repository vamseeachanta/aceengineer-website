'use strict';

// Report entries for ttr_static_screen (format in README.md).
module.exports = {
  labels: {
    length_m: ['Length', 'L', 'm'],
    inner: ['Inner strings (weight only)'],
    wt_m: ['Wall thickness', 't', 'm'],
    steel_kg_m3: ['Steel density', 'ρ_s', 'kg/m³'],
    e_gpa: ['Young\'s modulus', 'E', 'GPa'],
    fluid_kg_m3: ['Contents density', 'ρ_c', 'kg/m³'],
    sea_kg_m3: ['Seawater density', 'ρ_w', 'kg/m³'],
    offset_m: ['Host offset', 'X', 'm'],
    current_n_m: ['Uniform current load', 'w', 'N/m'],
    tf_min: ['Minimum tension factor (user criterion)', 'TF_min'],
    stroke_cap_m: ['Stroke capacity', 's_cap', 'm'],
    top_tension_n: ['Top effective tension', 'T_top', 'N'],
    tf: ['Tension factor (input)', 'TF'],
    tension_factor: ['Tension factor', 'TF'],
    base_k_nm_rad: ['Wellhead rotational stiffness', 'k_θ', 'N·m/rad'],
    total_submerged_weight_n: ['Total submerged weight', 'w_s L', 'N'],
    base_tension_n: ['Base effective tension', 'T_base', 'N'],
    tension_factor_over_minimum: ['Tension factor over the minimum', 'TF / TF_min'],
    geometric_stroke_m: ['Geometric stroke', 'X² / (hypot(L, X) + L)', 'm'],
    geometric_stroke_ratio: ['Geometric stroke over capacity', 's / s_cap'],
    bending_stiffness_nm2: ['Bending stiffness of the outer casing', 'EI', 'N·m²'],
    wellhead_end: ['Wellhead end condition'],
    base_moment_nm: ['Wellhead base moment', 'M(0)', 'N·m'],
    angle_lower_rad: ['Lower end angle', 'θ_0', 'rad'],
    angle_upper_rad: ['Upper end angle', 'θ_L', 'rad'],
    angle_lower_deg: ['Lower end angle', 'θ_0', 'deg'],
    angle_upper_deg: ['Upper end angle', 'θ_L', 'deg'],
    shear_lower_n: ['Lateral shear at the wellhead', 'V(0)', 'N'],
    max_bending_moment_nm: ['Peak bending moment', '|M|max', 'N·m'],
    peak_location_m: ['Elevation of the peak moment above the wellhead', 'z_peak', 'm'],
    small_angle_exceeded: ['End angle above the 10 deg small-angle limit'],
    fd_intervals: ['Finite-difference intervals (coarse grid)', 'n'],
    not_established: ['Not established'],
  },
  plot: ({ q }) => ({
    checked: i => `Static screen of a ${q(i, 'length_m')} top-tensioned riser at ${q(i, 'offset_m')} offset`,
    still: 'the minimum tension factor and stroke capacity against the governing edition, the elastic stretch and dynamic '
      + 'stroke, VIV, fatigue and the stress-joint stresses',
    limit: { none: 'The minimum tension factor and the stroke capacity are the user\'s inputs; the result reports ratios to them.' },
    sweep: { input: 'offset_m', span: [0.5, 1.5], y: 'angle_lower_deg' },
  }),
  answer: (i, r, n) => `The tension factor is ${n(r.tension_factor)} against the minimum ${n(r.tf_min)}, `
    + `the geometric stroke ${n(r.geometric_stroke_m)} m against ${n(r.stroke_cap_m)} m, and the lower end angle `
    + `${n(r.angle_lower_deg)} deg.`,
};
