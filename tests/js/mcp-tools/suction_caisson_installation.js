'use strict';

// Refused inputs and overflow fields for suction_caisson_installation (read by tests/js/mcp-server.test.js).

module.exports = {
  badInputs: [
    ['missing tip strength', a => { delete a.su_tip_avg_kpa; }, /give su_dss_avg_kpa and su_tip_avg_kpa, or stiffeners/],
    ['stiffeners with the plain averages', a => { a.stiffeners = { heights_m: [3], width_m: 0.1, height_m: 0.02, nc_stiffener: 7.5, plug_stand_depth_m: 2, su_dss_mudline_kpa: 5, su_dss_gradient_kpa_m: 1.5, su_av_mudline_kpa: 5, su_av_gradient_kpa_m: 2 }; }, /not both/],
    ['stiffeners without a field', a => { delete a.su_dss_avg_kpa; delete a.su_tip_avg_kpa; a.stiffeners = {}; }, /stiffeners\.heights_m: field required/],
    ['alpha above 1', a => { a.alpha = 1.2; }, /alpha: must be at most 1/],
    ['Nc in (A-3) below 6.2', a => { a.nc_heave = 6; }, /nc_heave: must be at least 6.2/],
    ['wall thicker than half the diameter', a => { a.diameter_m = 1; a.wall_thickness_m = 0.5; }, /wall_thickness_m must be less than half of diameter_m/],
    ['self-weight depth beyond the penetration', a => { a.self_weight_depth_m = 11; }, /self_weight_depth_m must be at most penetration_m/],
  ],
  overflowFields: ['weight_kn', 'penetration_m'],
  // With W' = 0 the necessary underpressure is s times the allowable one when the wall strength is
  // su_D = (s c A_in - Q_tip) / (A_wall alpha - s A_inside alpha), c = Nc (2/3) su_tip (Eq. A-1 to A-3).
  limitCases: [
    ['underpressure (A-3)', (s, tool) => {
      const a = { ...tool.example, weight_kn: 0 };
      const inner = a.diameter_m - 2 * a.wall_thickness_m;
      const aIn = Math.PI / 4 * inner * inner;
      const aTip = Math.PI / 4 * (a.diameter_m ** 2 - inner * inner);
      const qTip = (a.nc_tip * a.su_tip_avg_kpa + a.gamma_kn_m3 * a.penetration_m) * aTip;
      const c = a.nc_heave * (2 / 3) * a.su_tip_avg_kpa;
      const wall = Math.PI * (a.diameter_m + inner) * a.penetration_m * a.alpha;
      const inside = Math.PI * inner * a.penetration_m * a.alpha;
      return { ...a, su_dss_avg_kpa: (s * c * aIn - qTip) / (wall - s * inside) };
    }, 'within_allowable', true, false],
  ],
  unitSlips: [
    [{ su_dss_avg_kpa: 0.02 }, 'su_dss_avg_kpa', 'within_allowable', 'strength in MPa typed where kPa is read'],
  ],
};
