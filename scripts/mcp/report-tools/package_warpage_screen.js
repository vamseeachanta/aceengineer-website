'use strict';

// Report entries for package_warpage_screen (format in README.md).
module.exports = {
  labels: {
    die_dims_mm: ['Die length and width', 'die', 'mm'],
    substrate_dims_mm: ['Substrate length and width', 'substrate', 'mm'],
    stack_layers: ['Layer stack from the bottom up', 'layers', '—'],
    cte_ppm_per_k: ['Coefficient of thermal expansion', 'alpha', 'ppm/K'],
    modulus_gpa: ['Elastic modulus', 'E', 'GPa'],
    reflow_delta_t_c: ['Temperature change from stress-free', 'dT', 'K'],
    warpage_limit_um: ['Warpage limit', 'w_max', 'um'],
    convex_side: ['Convex side', 'convex', '—'],
    mid_plane_strain: ['Mid-plane strain', 'eps_mid', '—'],
    total_thickness_mm: ['Total stack thickness', 'h', 'mm'],
    warpage: ['Warpage over each diagonal', 'w', '—'],
    die: ['Over the die diagonal', 'die', '—'],
    substrate: ['Over the substrate diagonal', 'substrate', '—'],
    diagonal_mm: ['Diagonal', 'L', 'mm'],
    warpage_um: ['Warpage (arc sagitta)', 'w', 'um'],
    cte_mismatch_strain: ['CTE-mismatch strain', 'd_alpha dT', '—'],
    limit: ['Limit check', 'limit', '—'],
    limit_um: ['Warpage limit', 'w_max', 'um'],
    governing_warpage_um: ['Substrate-diagonal warpage', 'w_sub', 'um'],
    gap: ['Gap', 'gap', '—'],
    die_layers: ['Top layers covering only the die', 'n_die', 'layers'],
    die_footprint: ['Die smaller than its substrate', 'footprint', '—'],
    curvature_outside_die_1_m: ['Curvature beyond the die edge', 'κ_out', '1/m'],
  },
  plot: ({ q }) => ({
    checked: i => `Warpage of the package stack after a temperature change of ${q(i, 'reflow_delta_t_c')}`,
    still: 'the JEDEC JESD22-B112 limits by package size, a die smaller than its substrate unless die_layers is given, the shear build-up zone at the die edge and temperature-dependent properties',
    limit: [{ name: 'Substrate-diagonal warpage', value: (i, r) => r.warpage.substrate.warpage_um, limitName: 'warpage limit', limit: i => i.warpage_limit_um, unit: 'um' }],
    sweep: { input: 'reflow_delta_t_c', span: [0.5, 1.5], y: 'curvature_1_m' },
  }),
  answer: (i, r, n) => `Stack curvature is ${n(r.curvature_1_m)} 1/m (${r.convex_side} convex); warpage is `
    + `${n(r.warpage.die.warpage_um)} um over the die diagonal and ${n(r.warpage.substrate.warpage_um)} um over the `
    + `substrate diagonal; limit: ${r.limit.status}.`,
};
