'use strict';

// Report entries for package_warpage_screen (format in README.md).
module.exports = {
  labels: {
    die_dims_mm: ['Die length and width', 'L x W die', 'mm'],
    substrate_dims_mm: ['Substrate length and width', 'L x W substrate', 'mm'],
    layer_cte_ppm_per_k: ['Layer CTE, bottom to top', 'alpha', 'ppm/K'],
    layer_moduli_gpa: ['Layer modulus, bottom to top', 'E', 'GPa'],
    layer_thicknesses_mm: ['Layer thickness, bottom to top', 't', 'mm'],
    reflow_delta_t_c: ['Temperature change from stress-free', 'dT', 'K'],
    warpage_limit_um: ['Warpage limit', 'w_max', 'um'],
    convex_side: ['Convex side', '—', '—'],
    mid_plane_strain: ['Mid-plane strain', 'eps_mid', '—'],
    total_thickness_mm: ['Stack thickness', 'h', 'mm'],
    warpage: ['Warpage over the diagonals', 'w', '—'],
    die: ['Over the die diagonal', '—', '—'],
    substrate: ['Over the substrate diagonal', '—', '—'],
    diagonal_mm: ['Diagonal', 'L', 'mm'],
    warpage_um: ['Warpage (arc sagitta)', 'w', 'um'],
    cte_mismatch_strain: ['CTE-mismatch strain', 'd-alpha |dT|', '—'],
    limit: ['Limit check', '—', '—'],
    gap: ['Missing basis', '—', '—'],
    limit_um: ['Warpage limit', 'w_max', 'um'],
    governing_warpage_um: ['Substrate-diagonal warpage', 'w_sub', 'um'],
  },
  plot: ({ q }) => ({
    checked: i => `Warpage of the package stack for a temperature change of ${q(i, 'reflow_delta_t_c')}`,
    still: 'warpage limits by package size (JEDEC JESD22-B112), a die smaller than its substrate, and temperature-dependent material data',
    limit: [{ name: 'Substrate-diagonal warpage', value: (i, r) => r.warpage.substrate.warpage_um, limitName: 'caller warpage limit', limit: i => i.warpage_limit_um, unit: 'um' }],
    sweep: { input: 'reflow_delta_t_c', span: [0.5, 1.5], y: 'curvature_1_m' },
  }),
  answer: (i, r, n) => `Stack curvature is ${n(r.curvature_1_m)} 1/m with the ${r.convex_side} convex; warpage is `
    + `${n(r.warpage.die.warpage_um)} um over the die diagonal and ${n(r.warpage.substrate.warpage_um)} um over the substrate diagonal; `
    + `limit check: ${r.limit.status}.`,
};
