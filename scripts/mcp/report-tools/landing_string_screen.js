'use strict';

// Report entries for landing_string_screen (format in README.md).
module.exports = {
  labels: {
    sections: ['String sections, top to bottom'],
    od_m: ['Pipe outside diameter', 'OD', 'm'],
    wall_m: ['Wall thickness', 't', 'm'],
    length_m: ['Length', 'L', 'm'],
    steel_kg_m3: ['Steel density', 'ρ_s', 'kg/m³'],
    modulus_pa: ["Young's modulus", 'E', 'Pa'],
    payload_n: ['Payload at the string bottom, effective', 'P', 'N'],
    bore_kg_m3: ['Bore fluid density', 'ρ_i', 'kg/m³'],
    annulus_kg_m3: ['Annulus fluid density', 'ρ_o', 'kg/m³'],
    bore_pressure_pa: ['Bore pressure at the string top', 'p_s', 'Pa'],
    overpull_n: ['Overpull', 'F_op', 'N'],
    g_m_s2: ['Acceleration of gravity', 'g', 'm/s²'],
    depth_top_m: ['Depth of section top', 'z_top', 'm'],
    depth_bottom_m: ['Depth of section bottom', 'z_bot', 'm'],
    wall_area_m2: ['Steel wall area', 'A_s', 'm²'],
    effective_weight_n_per_m: ['Effective weight per metre', 'w_e', 'N/m'],
    effective_tension_top_n: ['Effective tension at section top', 'Te_top', 'N'],
    effective_tension_bottom_n: ['Effective tension at section bottom', 'Te_bot', 'N'],
    wall_tension_top_n: ['Wall tension at section top', 'Tw_top', 'N'],
    wall_tension_bottom_n: ['Wall tension at section bottom', 'Tw_bot', 'N'],
    axial_stress_top_pa: ['Axial wall stress at section top', 'σ_a,top', 'Pa'],
    axial_stress_bottom_pa: ['Axial wall stress at section bottom', 'σ_a,bot', 'Pa'],
    stretch_m: ['Axial-force stretch of the section', 'δ', 'm'],
    hook_load_n: ['Hook load', 'H', 'N'],
    axial_stretch_m: ['Axial-force stretch of the string', 'δ', 'm'],
  },
  plot: ({ q }) => ({
    checked: i => `Force ledger of a landing string of ${i.sections.length} pipe sizes with ${q(i, 'payload_n')} payload and ${q(i, 'overpull_n')} overpull`,
    still: 'the yield and code limits of each pipe, slip-crush, the Poisson strain from pressure, dynamic heave loads and buckling',
    limit: { none: 'No limit is an input: the result is a force ledger, not a check against capacity.' },
    sweep: { input: 'payload_n', span: [0.8, 1.2], y: 'hook_load_n' },
  }),
  answer: (i, r, n) => `The hook load is ${n(r.hook_load_n)} N and the axial-force stretch ${n(r.axial_stretch_m)} m `
    + `for ${i.sections.length} pipe size${i.sections.length === 1 ? '' : 's'} with ${n(i.payload_n)} N payload.`,
};
