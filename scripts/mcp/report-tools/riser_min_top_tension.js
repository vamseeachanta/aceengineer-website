'use strict';

// Report entries for riser_min_top_tension (format in README.md).
module.exports = {
  labels: {
    riser_type: ['Riser type'],
    steel_submerged_weight_kn: ['Submerged steel weight, flooded', 'W_s', 'kN'],
    buoyancy_uplift_kn: ['Buoyancy lift', 'B_n', 'kN'],
    internal_diameter_m: ['Riser bore', 'd_i', 'm'],
    mud_density_kg_m3: ['Mud density', 'ρ_m', 'kg/m³'],
    mud_column_m: ['Mud column', 'H_m', 'm'],
    seawater_column_m: ['Seawater column', 'H_w', 'm'],
    f_wt: ['Submerged weight tolerance factor', 'f_wt'],
    f_bt: ['Buoyancy loss and tolerance factor', 'f_bt'],
    n_tensioners: ['Tensioners', 'N', 'units'],
    efficiency: ['Tensioner system efficiency', 'R_f'],
    fleet_angle_factor: ['Fleet-angle factor', 'f_fa'],
    minimum_top_tension_kn: ['Minimum top tension, one tensioner lost', 'T_min', 'kN'],
    top_tension_none_lost_kn: ['Top tension, no tensioner lost', 'T_0', 'kN'],
    slip_ring_tension_kn: ['Minimum slip-ring tension', 'T_SRmin', 'kN'],
    pipe_weight_kn: ['Pipe weight part', 'W_s', 'kN'],
    buoyancy_kn: ['Buoyancy part', '-B_n', 'kN'],
    contents_kn: ['Contents part', 'A_i(γ_m H_m - γ_w H_w)', 'kN'],
    weight_tolerance_kn: ['Weight tolerance part', 'W_s(f_wt - 1)', 'kN'],
    buoyancy_loss_kn: ['Buoyancy loss part', 'B_n(1 - f_bt)', 'kN'],
    tensioner_lost_kn: ['Tensioner lost and efficiency part', 'ΔT_n', 'kN'],
    fleet_angle_kn: ['Fleet-angle part', 'ΔT_fa', 'kN'],
    tensioner_system_factor: ['Tensioner system factor', 'N/(R_f(N-1))'],
    internal_area_m2: ['Bore area', 'A_i', 'm²'],
  },
  plot: ({ q }) => ({
    checked: i => `Minimum top tension of a drilling riser with one of ${i.n_tensioners} tensioners lost and ${q(i, 'mud_density_kg_m3')} mud`,
    still: 'the tensioner capacity, stroke and recoil, the riser stresses, the dynamic response and the disconnect conditions',
    limit: { none: 'No tensioner capacity is an input.' },
    sweep: { input: 'mud_density_kg_m3', span: [0.8, 1.2], y: 'minimum_top_tension_kn' },
  }),
  answer: (i, r, n) => `The minimum top tension with one of ${n(i.n_tensioners)} tensioners lost is ${n(r.minimum_top_tension_kn)} kN; `
    + `the minimum slip-ring tension is ${n(r.slip_ring_tension_kn)} kN.`,
};
