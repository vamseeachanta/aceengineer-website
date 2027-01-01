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
    soil_specific_gravity: ['Specific gravity of displaced saturated backfill', 'SG_s', '—'],
    ratio: ['Pipe over soil specific gravity', 'SG_p/SG_s', '—'],
    required_ratio: ['Required ratio', 'γ_f', '—'],
    f109_minimum_ratio: ['Assumed F109 Sec. 3.3 minimum ratio', 'SG_p/SG_s,min', '—'],
    f109_status: ['Flotation against assumed F109 minimum'],
    vertical_stability_in_water: ['Flotation in water, assumed F109 Sec. 3.2'],
    safety_factor: ['Assumed safety factor on flotation in water', 'γ_W', '—'],
    sinking: ['Sinking in liquefied backfill, assumed F109 exemption'],
    uplift_shear_resistance: ['Uplift resistance (assumed F110 attributions)'],
    source_status: ['Source verification'],
    mobilisation_note: ['Sand mobilisation assumption'],
    global_basis: ['Global model basis'],
    uplift_remoulded_shear_strength_n_per_m2: ['Remoulded shear strength of the clay', 's_ur', 'N/m²'],
    uplift_clay_roughness: ['Roughness of the pipe in clay', 'r', '—'],
    bearing_factor_nc: ['Bearing factor, Eq. (B.23)', 'N_c', '—'],
    h_over_d: ['Cover over diameter', 'H/D', '—'],
    local_n_per_m: ['Local model, Eq. (B.22)'],
    best_estimate: ['Best estimate'],
    global_n_per_m: ['Global model', 'R_global', 'N/m'],
    drained_n_per_m: ['Drained model'],
    n_per_m: ['Uplift resistance', 'R', 'N/m'],
    eta: ['Local model factors, Table B-8', 'η', '—'],
    drained_f: ['Drained model uplift factors, Table B-8', 'f', '—'],
    warnings: ['Warnings of the ploughed clay model', '—', '—'],
    uplift_friction_angle_deg: ['Sand friction angle for uplift', 'φ', '°'],
    uplift_roughness: ['Roughness of the KP model', 'r', '—'],
    models: ['Uplift factor models'],
    k0: ['K0 model, Eq. (B.5)'],
    kp: ['KP model, Eq. (B.6)'],
    lower_bound: ['Lower bound, Eq. (B.8)'],
    upper_bound: ['Upper bound, Eq. (B.10)'],
    schaminee_lower_bound: ['Schaminee lower bound, Eq. (B.7)'],
    weight_term_n_per_m: ['Weight term', 'R_w', 'N/m'],
    shear_term_n_per_m: ['Shear term', 'R_s', 'N/m'],
    eq_b1_n_per_m: ['Uplift resistance, Eq. (B.1)', 'R', 'N/m'],
    eq_b3_n_per_m: ['Uplift resistance, Eq. (B.3)', 'R_max', 'N/m'],
    mobilisation_displacement_m: ['Mobilisation displacement', 'δ_f', 'm'],
    uplift_factor: ['Uplift factor', 'f', '—'],
    max_over_min: ['Highest over lowest resistance', 'R_max/R_min', '—'],
    download: ['Download against upheaval buckling'],
    available_n_per_m: ['Available download', 'w_avail', 'N/m'],
    required_n_per_m: ['Required download', 'w_req', 'N/m'],
    margin_n_per_m: ['Download margin', 'Δw', 'N/m'],
  },
  plot: ({ q }) => ({
    checked: i => `Cover screen of a ${q(i, 'pipe_outer_diameter_m')} pipe in a ${q(i, 'trench_depth_m')} deep trench`,
    still: 'the assumed F109 water factor, soil minimum and sinking exemption, uplift in jetted or intact clay, rock '
      + 'and layered covers, sinking depth for a heavier pipe, required download and the as-built cover survey',
    limit: [
      { name: 'Water utilisation', value: (i, r) => r.vertical_stability_in_water?.utilisation,
        verdict: (i, r) => r.vertical_stability_in_water.status,
        limitName: 'maximum', limit: () => 1, unit: '' },
      { name: 'Pipe to soil SG ratio', value: (i, r) => r.liquefied_backfill.ratio,
        limitName: 'minimum', limit: (i, r) => Math.max(r.liquefied_backfill.f109_minimum_ratio ?? 0, i.flotation_safety_factor ?? 0),
        verdict: (i, r) => i.flotation_safety_factor >= (r.liquefied_backfill.f109_minimum_ratio ?? 0)
          ? r.liquefied_backfill.status : r.liquefied_backfill.f109_status,
        unit: '', minimum: true },
      { name: 'Available download', value: (i, r) => r.download.available_n_per_m,
        verdict: (i, r) => r.download.status,
        limitName: 'demand', limit: i => i.required_download_n_per_m, unit: 'N/m', minimum: true },
    ],
    sweep: { input: 'pipe_outer_diameter_m', span: [0.9, 1.1], y: 'overburden_block_n_per_m',
      vary: (i, d, base) => ({ ...i, pipe_outer_diameter_m: d,
        pipe_submerged_weight_n_per_m: i.pipe_submerged_weight_n_per_m * (d / base) ** 2 }) },
  }),
  // Saved cover inputs, the report view of the verified result and the
  // report number formatter. A withheld ratio is absent from the limit plot.
  answer: (i, r, n) => (r.liquefied_backfill.status === 'withheld'
    ? 'Soil flotation and sinking withheld. ' + r.liquefied_backfill.reason + ' '
    : `The pipe to soil SG ratio is ${n(r.liquefied_backfill.ratio)}. `)
    + `The cover is ${n(r.cover_over_crown_m)} m and the block overburden is ${n(r.overburden_block_n_per_m)} N/m. `
    + (r.download.status === 'withheld' ? 'Download withheld. ' + r.download.reason
      : r.download.available_n_per_m === undefined ? `The available download is not established. ${r.download.reason}.`
        : `The available download is ${n(r.download.available_n_per_m)} N/m.`)
    + ([r.liquefied_backfill.status, r.liquefied_backfill.f109_status, r.sinking.status, r.download.status]
      .includes('CHECK_UNITS') ? ' Affected verdicts withheld. Check the input units.' : ''),
};
