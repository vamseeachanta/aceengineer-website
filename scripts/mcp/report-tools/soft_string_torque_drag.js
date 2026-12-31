'use strict';

// Report entries for soft_string_torque_drag (format in README.md).
module.exports = {
  labels: {
    survey: ['Survey stations', '—', '—'],
    measured_depth_m: ['Measured depth', 'MD', 'm'],
    azimuth_deg: ['Azimuth', 'A', 'deg'],
    weight_in_air_n_per_m: ['Linear weight in air', 'w', 'N/m'],
    tool_joint_od_m: ['Tool-joint outside diameter', 'OD_tj', 'm'],
    mud_density_kg_m3: ['Mud density', 'rho_mud', 'kg/m3'],
    friction_cased: ['Friction factor in casing', 'mu_c', '-'],
    friction_open: ['Friction factor in open hole', 'mu_o', '-'],
    casing_shoe_md_m: ['Casing shoe measured depth', 'MD_shoe', 'm'],
    bit_weight_kn: ['Weight on bit', 'WOB', 'kN'],
    bit_torque_knm: ['Torque at the bit', 'TOB', 'kN.m'],
    max_element_length_m: ['Largest element length', 'dL', 'm'],
    hook_load_pull_out_kn: ['Hook load pulling out', 'HL_POOH', 'kN'],
    hook_load_run_in_kn: ['Hook load running in', 'HL_RIH', 'kN'],
    hook_load_rotate_off_bottom_kn: ['Hook load rotating off bottom', 'HL_ROB', 'kN'],
    hook_load_rotate_on_bottom_kn: ['Hook load rotating on bottom', 'HL_drill', 'kN'],
    surface_torque_off_bottom_knm: ['Surface torque off bottom', 'M_off', 'kN.m'],
    surface_torque_on_bottom_knm: ['Surface torque on bottom', 'M_on', 'kN.m'],
    buoyed_string_weight_kn: ['Buoyed string weight', 'W_b', 'kN'],
    buoyancy_factor: ['Buoyancy factor', 'BF', '-'],
    bit_depth_m: ['Bit measured depth', 'MD_bit', 'm'],
  },
  plot: () => ({
    checked: () => 'Hook loads and surface torque of a soft string on the surveyed path',
    still: 'string stiffness, buckling in compression, hydraulic drag and the block weight',
    limit: { none: 'No limit is an input: the hook loads are not compared with a rig or string rating.' },
    sweep: { none: 'The inputs are a survey and string sections, so no single input is swept.' },
  }),
  answer: (i, r, n) => `Hook load ${n(r.hook_load_pull_out_kn)} kN pulling out, ${n(r.hook_load_run_in_kn)} kN `
    + `running in and ${n(r.hook_load_rotate_off_bottom_kn)} kN rotating off bottom; surface torque `
    + `${n(r.surface_torque_off_bottom_knm)} kN.m off bottom and ${n(r.surface_torque_on_bottom_knm)} kN.m on bottom.`,
};
