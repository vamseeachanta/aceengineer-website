'use strict';

// Report entries for buried_pipe_cover_screen (format in README.md).
module.exports = {
  labels: {
    pipe_outer_diameter_m: ['Pipe outside diameter with coating', 'D', 'm'],
    pipe_submerged_weight_n_per_m: ['Pipe submerged weight', 'w_s', 'N/m'],
    pipe_specific_gravity: ['Pipe specific gravity', 'SG_p', '—'],
    trench_depth_m: ['Trench depth below the seabed', 'H_t', 'm'],
    trench_bottom_width_m: ['Trench bottom width', 'w', 'm'],
    trench_side_slope_h_per_v: ['Trench side slope, H:V', 's', '—'],
    bedding_thickness_m: ['Bedding under the pipe', 't_b', 'm'],
    material: ['Material'],
    submerged_unit_weight_n_per_m3: ['Submerged unit weight', "γ'", 'N/m³'],
    flotation_safety_factor: ['Required specific gravity ratio', 'γ_f', '—'],
    required_download_n_per_m: ['Required download', 'w_req', 'N/m'],
    cover_over_crown_m: ['Cover over the pipe crown', 'H', 'm'],
    overburden_block_n_per_m: ['Overburden of the vertical block', 'W_soil', 'N/m'],
    quantities_per_km: ['Quantities per km'],
    volume_per_km_m3: ['Volume per km', 'V', 'm³'],
    berm: ['Berm above the seabed'],
    liquefied_backfill: ['Flotation in liquefied backfill'],
    layer: ['Layer at the springline'],
    soil_specific_gravity: ['Specific gravity of the saturated layer', 'SG_s', '—'],
    ratio: ['Pipe over soil specific gravity', 'SG_p/SG_s', '—'],
    required_ratio: ['Required ratio', 'γ_f', '—'],
    f109_minimum_ratio: ['DNV-RP-F109 Sec. 3.3 minimum ratio', 'SG_p/SG_s,min', '—'],
    f109_status: ['DNV-RP-F109 Sec. 3.3 flotation check'],
    vertical_stability_in_water: ['Flotation in water, DNV-RP-F109 Sec. 3.2'],
    safety_factor: ['Safety factor on flotation in water', 'γ_W', '—'],
    sinking: ['Sinking in liquefied backfill'],
    uplift_shear_resistance: ['Uplift shear term'],
    download: ['Download against upheaval buckling'],
    available_n_per_m: ['Available download', 'w_avail', 'N/m'],
    required_n_per_m: ['Required download', 'w_req', 'N/m'],
    margin_n_per_m: ['Download margin', 'Δw', 'N/m'],
  },
  plot: ({ q }) => ({
    checked: i => `Cover screen of a ${q(i, 'pipe_outer_diameter_m')} pipe in a ${q(i, 'trench_depth_m')} deep trench`,
    still: 'the uplift shear term of the cover, the sinking depth of a pipe heavier than the liquefied layer, the '
      + 'required download from the pipe '
      + 'configuration and the as-built cover survey',
    limit: { none: 'The flotation factor and the required download are inputs; the DNV-RP-F109 (October 2010) '
      + 'Sec. 3.2 factor 1.1 and Sec. 3.3 minimum ratio 1.00 are applied beside them.' },
    sweep: { input: 'pipe_outer_diameter_m', span: [0.9, 1.1], y: 'overburden_block_n_per_m' },
  }),
  answer: (i, r, n) => `The cover over the crown is ${n(r.cover_over_crown_m)} m and the block overburden `
    + `${n(r.overburden_block_n_per_m)} N/m; the available download is ${n(r.download.available_n_per_m)} N/m `
    + `(download check: ${r.download.status}).`,
};
