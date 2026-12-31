'use strict';

// Refused inputs, overflow fields, limits and unit slips for riser_viv_screen (read by tests/js/mcp-server.test.js,
// mcp-limits.test.js and mcp-unit-check.test.js).
const { SENTINEL } = require('./_sentinel');

// The invented cantilever conductor of the golden cases: mode 1 at Vr 6, mode 2 below both bands, short path.
const CANTILEVER = {
  length_m: 30, od_m: 0.3239, bore_m: 0.2985, youngs_modulus_mpa: 207000, mass_kg_m: 200,
  tension_kn: 0, boundary: 'fixed_free', current_speed_m_s: 0.477, nu_m2_s: 1.19e-6, mass_ratio: 1.5,
  damping: 0.15, exposure: 0.2, design_life_years: 25, dff: 10, n_modes: 2, modal_stress_mpa: 10,
  sn_class: 'D', sn_env: 'seawater_cp',
};

// The design life at which the required life (design life x DFF) equals the computed life, times s.
const atLife = (s, tool) => {
  const life = tool.compute(CANTILEVER).result.life_years;
  return { ...CANTILEVER, dff: 50, design_life_years: life / 50 * s };
};
// The design life at which the dominant long-riser mode uses 10 % of the allowable damage, times s.
const atShare = (s, tool) => {
  const rate = tool.compute(tool.example).result.long_riser.damage_rate_per_year;
  return { ...tool.example, design_life_years: 0.1 / (rate * tool.example.dff) * s };
};

module.exports = {
  CANTILEVER,
  badInputs: [
    ['no current', a => { delete a.current_profile; }, /current_speed_m_s, current_profile: give one of the two/],
    ['a current given twice', a => { a.current_speed_m_s = 1; }, /current_speed_m_s, current_profile: give one of the two/],
    ['an empty profile', a => { a.current_profile = []; }, /current_profile: give at least one point/],
    ['still water', a => { a.current_profile = [{ depth_m: 0, speed_m_s: 0 }]; }, /current speeds cannot all be zero/],
    ['bore equal to the outside diameter', a => { a.bore_m = a.od_m; }, /bore_m: must be below od_m/],
    ['buoyancy smaller than the pipe', a => { a.hydro_diameter_m = 0.5; }, /hydro_diameter_m: must be at least od_m/],
    ['tension with fixed ends', a => { a.boundary = 'fixed_fixed'; delete a.power_in; }, /tension_kn: must be zero for a boundary other than pinned_pinned/],
    ['long-riser path with fixed ends', a => { a.boundary = 'fixed_fixed'; a.tension_kn = 0; }, /boundary: the long-riser path needs pinned_pinned/],
    ['unit modal stress on the long-riser path', a => { a.modal_stress_mpa = 50; }, /modal_stress_mpa: the long-riser path computes the unit modal stress/],
    ['long-riser path on 77 diameters', a => { a.length_m = 100; }, /longer than 100 diameters; this one is 76\.92 hydrodynamic diameters long/],
    ['the same depth twice', a => { a.current_profile = [{ depth_m: 0, speed_m_s: 1 }, { depth_m: 0, speed_m_s: 0.5 }, { depth_m: 1000, speed_m_s: 0 }]; },
      /current_profile: the long-riser path needs distinct depths/],
    ['cut-off as a percentage', a => { a.power_in = 10; }, /power_in: must be less than 1/],
    ['compression', a => { a.tension_kn = -100; }, /tension_kn: must be at least 0/],
    ['viscosity in cSt', a => { a.nu_m2_s = 1.19; }, /nu_m2_s: must be at most 0\.001/],
    ['an unknown S-N class', a => { a.sn_class = 'X'; }, /sn_class: must be one of/],
    ['modes as text', a => { a.n_modes = 'about 25'; }, /n_modes: must be a whole number/],
    ['modes above range', a => { a.n_modes = SENTINEL; }, /n_modes: must be/],
  ],
  overflowFields: ['length_m', 'mass_kg_m', 'design_life_years', 'nu_m2_s'],
  limitCases: [
    ['cantilever life against design life x DFF', atLife, 'screening_pass_fail', 'pass', 'fail'],
    ['long-riser damage share of 10 %', atShare, 'long_riser_pass_fail', 'pass', 'escalate'],
    ['long-riser damage share of 10 %, cut-off 0.05', atShare, 'long_riser_pass_fail_at_5_percent', 'pass', 'escalate'],
    ['long-riser damage share of 10 %, cut-off 0.20', atShare, 'long_riser_pass_fail_at_20_percent', 'pass', 'escalate'],
  ],
  unitSlips: [
    [{ damping: 1 }, 'damping', 'long_riser_pass_fail', 'damping in percent'],
    [{ nu_m2_s: 1.19e-5 }, 'nu_m2_s', 'long_riser_pass_fail', 'viscosity ten times too large'],
  ],
};
