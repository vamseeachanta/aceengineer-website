'use strict';

// Report entries for riser_top_tension (format in README.md).
module.exports = {
  labels: {
    riser_type: ['Riser type'],
    submerged_weight_kn: ['Riser weight in water below the slip ring, to the point of consideration', 'W_s', 'kN'],
    buoyancy_kn: ['Net buoyancy lift', 'B_n', 'kN'],
    buoyancy_uplift_kn: ['Net buoyancy lift', 'B_n', 'kN'],
    bore_area_m2: ['Bore area', 'A_i', 'm²'],
    mud_kn_m3: ['Drilling fluid weight density', 'd_m', 'kN/m³'],
    mud_column_m: ['Drilling fluid column', 'H_m', 'm'],
    water_kn_m3: ['Seawater weight density', 'd_w', 'kN/m³'],
    water_column_m: ['Seawater column', 'H_w', 'm'],
    tensioners: ['Tensioner units', 'N'],
    n_lost: ['Units lost', 'n'],
    efficiency: ['Tensioner mechanical efficiency', 'R_f'],
    fleet_factor: ['Fleet-angle factor', 'f_fa'],
    fleet_angle_factor: ['Fleet-angle factor', 'f_fa'],
    f_wt: ['Weight tolerance factor', 'f_wt'],
    f_bt: ['Buoyancy loss and tolerance factor', 'f_bt'],
    weight_tolerance_kn: ['Weight tolerance', 'W_s (f_wt - 1)', 'kN'],
    submerged_weight_term_kn: ['Factored riser weight', 'W_s f_wt', 'kN'],
    buoyancy_loss_kn: ['Buoyancy loss', 'B_n (1 - f_bt)', 'kN'],
    buoyancy_term_kn: ['Factored buoyancy', '-B_n f_bt', 'kN'],
    contents_term_kn: ['Bore contents', 'A_i (d_m H_m - d_w H_w)', 'kN'],
    slip_ring_tension_kn: ['Minimum slip-ring tension', 'T_SRmin', 'kN'],
    tensioner_system_factor: ['Tensioner-system factor', 'N / (R_f (N - n))'],
    minimum_top_tension_kn: ['Minimum top tension', 'T_min', 'kN'],
    minimum_top_tension_no_unit_lost_kn: ['Minimum top tension, no unit lost', 'T_min,0', 'kN'],
    efficiency_and_fleet_angle_kn: ['Efficiency and fleet-angle allowance', 'T_min,0 - T_SRmin', 'kN'],
    tensioners_lost_kn: ['Allowance for units lost', 'T_min - T_min,0', 'kN'],
    minimum_top_tension_one_unit_lost_kn: ['Minimum top tension, one unit lost', 'T_min,1', 'kN'],
  },
  plot: ({ q }) => ({
    checked: i => `Minimum top tension of a drilling riser of ${q(i, 'weight_kn')} in water with ${q(i, 'n_lost')} of ${q(i, 'tensioners')} tensioners lost`,
    still: 'the weights and lift against the stack-up, the factors against the edition that applies, the tensioner capacity, stroke and the dynamic tension',
    limit: { none: 'No limit is an input: the result is a required tension, not a check against capacity.' },
    sweep: { input: 'mud_kn_m3', span: [0.8, 1.2], y: 'minimum_top_tension_kn' },
  }),
  answer: (i, r, n) => `The minimum top tension is ${n(r.minimum_top_tension_kn)} kN with ${i.n_lost} of ${i.tensioners} `
    + `tensioners lost, from a slip-ring tension of ${n(r.slip_ring_tension_kn)} kN.`,
};
