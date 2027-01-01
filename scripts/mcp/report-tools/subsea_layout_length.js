'use strict';

// Report entries for subsea_layout_length (format in README.md).
module.exports = {
  labels: {
    x_km: ['East coordinate', 'x', 'km'],
    y_km: ['North coordinate', 'y', 'km'],
    n_manifolds: ['Manifolds placed', 'k', '—'],
    host: ['Host position', '—', 'km'],
    assignment: ['Manifold of each well', '—', '—'],
    well_id: ['Well', '—', '—'],
    manifold_id: ['Manifold', '—', '—'],
    total_length_km: ['Total jumper and flowline length', 'L', 'km'],
    simple_layout_length_km: ['Length with one manifold', 'L_1', 'km'],
    reduction_vs_simple_fraction: ['Reduction against one manifold', '(L_1 - L) / L_1', '—'],
  },
  plot: () => ({
    checked: () => 'Straight-line length of jumpers and flowlines for manifold and host positions found by a local search',
    still: 'routes, seabed slope and obstacles, water depth, riser and tie-in lengths, well limits per manifold and cost',
    limit: { none: 'No limit is an input: the length is compared only with the one-manifold layout.' },
    sweep: { none: 'No input is swept; give another n_manifolds to compare layouts.' },
  }),
  answer: (i, r, n) => `With ${n(r.n_manifolds)} manifold${r.n_manifolds === 1 ? '' : 's'} the total straight length is `
    + `${n(r.total_length_km)} km, against ${n(r.simple_layout_length_km)} km with one manifold, `
    + `${i.host ? 'with the host at the position given' : 'with the host placed by the search'}.`,
};
