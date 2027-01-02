'use strict';

// Property spec for buried_pipe_cover_screen; the format is in _helpers.js.
const { uniform, close } = require('./_helpers');

module.exports = {
  // Invented trenches: a pipe on bedding under sand and rock, the stack inside the trench.
  cases: r => {
    const d = uniform(r, 0.2, 1.0);
    const bedding = uniform(r, 0, 0.3);
    const sand = uniform(r, 1.0, 1.5) * d + uniform(r, 0.1, 0.5);
    const sg = uniform(r, 1.1, 3.0);
    const rock = uniform(r, 0.3, 1.5);
    return {
      pipe_outer_diameter_m: d,
      pipe_submerged_weight_n_per_m: (sg - 1) * 1025 * 9.80665 * Math.PI * (d / 2) ** 2,
      pipe_specific_gravity: sg,
      trench_depth_m: bedding + sand + rock + uniform(r, 0, 0.5),
      trench_bottom_width_m: d + uniform(r, 0.2, 2.0),
      trench_side_slope_h_per_v: uniform(r, 0, 3),
      bedding_thickness_m: bedding,
      layers: [
        { name: 'sand', material: 'sand', thickness_m: sand, submerged_unit_weight_n_per_m3: uniform(r, 7000, 11000) },
        { name: 'rock', material: 'rock', thickness_m: rock, submerged_unit_weight_n_per_m3: uniform(r, 9000, 13000) },
      ],
      flotation_safety_factor: uniform(r, 0.8, 1.5),
      required_download_n_per_m: uniform(r, 1000, 20000),
    };
  },
  // A heavier pipe raises the available download and its margin; a wider trench adds trench volume.
  dirs: {
    trench_bottom_width_m: ['+quantities_per_km.0.volume_per_km_m3'],
    flotation_safety_factor: ['v-liquefied_backfill.status'],
  },
  paths: [
    args => ({
      args: { ...args, pipe_submerged_weight_n_per_m: args.pipe_submerged_weight_n_per_m * 1.15,
        pipe_specific_gravity: 1 + (args.pipe_specific_gravity - 1) * 1.15 },
      check: (a, b) => b.download.available_n_per_m > a.download.available_n_per_m
        && b.download.margin_n_per_m > a.download.margin_n_per_m
        && b.liquefied_backfill.ratio > a.liquefied_backfill.ratio
        && (a.liquefied_backfill.status !== 'pass' || b.liquefied_backfill.status === 'pass')
        && (a.liquefied_backfill.f109_status !== 'pass' || b.liquefied_backfill.f109_status === 'pass')
        && (a.vertical_stability_in_water.status !== 'pass' || b.vertical_stability_in_water.status === 'pass')
        && (a.sinking.status === 'pass' || b.sinking.status !== 'pass'),
    }),
    // Doubling the rock unit weight adds its block weight once more and leaves the sand quantities as they were.
    args => ({
      args: { ...args, layers: [args.layers[0], { ...args.layers[1],
        submerged_unit_weight_n_per_m3: 2 * args.layers[1].submerged_unit_weight_n_per_m3 }] },
      check: (a, b) => close(b.overburden_block_n_per_m - a.overburden_block_n_per_m,
        args.layers[1].submerged_unit_weight_n_per_m3 * args.layers[1].thickness_m * args.pipe_outer_diameter_m, 1e-7)
        && close(b.quantities_per_km[3].volume_per_km_m3, a.quantities_per_km[3].volume_per_km_m3),
    }),
    // The parts fill the trench: pipe, bedding, layers and open trench add up to the trench volume.
    args => ({
      args,
      check: a => close(a.quantities_per_km.slice(1).reduce((s, q) => s + q.volume_per_km_m3, 0),
        a.quantities_per_km[0].volume_per_km_m3, 1e-9),
    }),
  ],
};
