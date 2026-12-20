'use strict';

// Report entries for drilling_riser_top_tension (format in README.md).
module.exports = {
  labels: {
    riser_type: ['Riser type'],
    flooded_weight_kn: ['Flooded submerged weight', 'W_s', 'kN'],
    buoyancy_kn: ['Net buoyancy uplift', 'B_n', 'kN'],
    bore_m: ['Riser bore', 'ID', 'm'],
    mud_kg_m3: ['Mud density', 'ρ_m', 'kg/m³'],
    mud_column_m: ['Mud column height', 'H_m', 'm'],
    seawater_kg_m3: ['Seawater density', 'ρ_w', 'kg/m³'],
    sea_column_m: ['Seawater column height', 'H_w', 'm'],
    tensioners: ['Number of tensioners', 'N', 'units'],
    efficiency: ['Tensioner mechanical efficiency', 'R_f'],
    fleet_factor: ['Fleet-angle factor', 'f_fa'],
    f_wt: ['Submerged weight tolerance factor', 'f_wt'],
    f_bt: ['Buoyancy loss and tolerance factor', 'f_bt'],
    weight_term_kn: ['Factored weight', 'W_s f_wt', 'kN'],
    weight_tolerance_kn: ['Weight tolerance', 'W_s (f_wt - 1)', 'kN'],
    buoyancy_term_kn: ['Factored buoyancy', '-B_n f_bt', 'kN'],
    buoyancy_loss_kn: ['Buoyancy loss and tolerance', 'B_n (1 - f_bt)', 'kN'],
    contents_term_kn: ['Mud less seawater over the bore', 'A_i Δp', 'kN'],
    slip_ring_tension_min_kn: ['Minimum slip-ring tension', 'T_SRmin', 'kN'],
    tensioner_factor_all_units: ['Tensioner factor, all units', 'N/(R_f N)'],
    tensioner_factor_one_lost: ['Tensioner factor, one lost', 'N/(R_f (N-1))'],
    top_tension_all_units_kn: ['Minimum top tension, all units', 'T_0', 'kN'],
    tensioner_lost_allowance_kn: ['Allowance for one tensioner lost', 'ΔT', 'kN'],
    top_tension_one_lost_kn: ['Minimum top tension, one tensioner lost', 'T_min', 'kN'],
  },
  plot: ({ q }) => ({
    checked: i => `Minimum top tension of a drilling riser of ${q(i, 'flooded_weight_kn')} flooded weight with one of ${i.tensioners} tensioners lost`,
    still: 'the tensioner capacity and stroke, riser angles, the clause text of the held API RP 16Q edition and a dynamic analysis',
    limit: { none: 'No tensioner capacity is an input.' },
    sweep: { input: 'mud_kg_m3', span: [0.8, 1.4], y: 'top_tension_one_lost_kn' },
  }),
  primary: 'top_tension_one_lost_kn',
};
