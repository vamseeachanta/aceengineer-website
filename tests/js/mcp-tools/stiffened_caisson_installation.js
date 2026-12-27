'use strict';

// Refused inputs and overflow fields for stiffened_caisson_installation (read by tests/js/mcp-server.test.js).

module.exports = {
  badInputs: [
    ['missing plug stand depth', a => { delete a.plug_stand_m; }, /plug_stand_m: field required/],
    ['alpha above 1', a => { a.alpha = 1.2; }, /alpha: must be at most 1/],
    ['Nc in (A-3) below 6.2', a => { a.nc_heave = 6; }, /nc_heave: must be at least 6.2/],
    ['wall thicker than half the diameter', a => { a.diameter_m = 1; a.wall_thickness_m = 0.5; }, /wall_thickness_m must be less than half of diameter_m/],
    ['a repeated stiffener height', a => { a.ring_heights_m = [3, 3]; }, /must not repeat a height/],
    ['a stiffener wider than half the inside diameter', a => { a.ring_width_m = 2.5; }, /ring_width_m must be less than half the inside diameter/],
    ['clay trapped without a remoulded strength', a => { a.ring_heights_m = [6, 3]; }, /su_r_kpa is needed/],
    ['water and clay in different compartments', a => { a.ring_heights_m = [1, 4, 5]; a.su_r_kpa = 4; }, /mixed compartment conditions/],
    ['self-weight depth beyond the penetration', a => { a.self_weight_depth_m = 11; }, /self_weight_depth_m must be at most penetration_m/],
  ],
  // Uniform wall clay (su_dss_k 0) and one stiffener: outside Ko s0 and inside Ki s0 with Ko = pi D alpha z,
  // Ki = pi Di alpha (z - zp). The necessary underpressure is s times the allowable one when
  // s0 = (s C Ain - B - T + W') / (Ko + (1 - s) Ki), C = Nc (2/3) su_av(z), B the stiffener bearing, T the tip (A-1 to A-3, A2.2).
  limitCases: [
    ['underpressure (A-3)', (s, tool) => {
      const a = { ...tool.example, su_dss_k_kpa_m: 0 };
      const z = a.penetration_m;
      const inner = a.diameter_m - 2 * a.wall_thickness_m;
      const ring = inner - 2 * a.ring_width_m;
      const aIn = Math.PI / 4 * inner * inner;
      const aTip = Math.PI / 4 * (a.diameter_m ** 2 - inner * inner);
      const aRing = Math.PI / 4 * (inner * inner - ring * ring);
      const suAv = d => a.su_av_0_kpa + a.su_av_k_kpa_m * d;
      const first = z - a.ring_heights_m[0];
      const bearing = a.nc_ring * suAv(first) * aRing;
      const tip = (a.nc_tip * suAv(z) + a.gamma_kn_m3 * z) * aTip;
      const c = a.nc_heave * (2 / 3) * suAv(z);
      const ko = Math.PI * a.diameter_m * a.alpha * z;
      const ki = Math.PI * inner * a.alpha * (z - Math.min(a.plug_stand_m, first));
      return { ...a, su_dss_0_kpa: (s * c * aIn - bearing - tip + a.weight_kn) / (ko + (1 - s) * ki) };
    }, 'within_allowable', true, false],
  ],
  overflowFields: ['weight_kn', 'penetration_m'],
  unitSlips: [
    [{ su_dss_0_kpa: 0.005, su_dss_k_kpa_m: 0.0015 }, 'su_dss_0_kpa + 10 su_dss_k_kpa_m', 'within_allowable', 'strength in MPa typed where kPa is read'],
  ],
};
