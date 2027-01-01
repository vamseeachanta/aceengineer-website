'use strict';

// Refused inputs, overflow fields, limit cases and unit slips for mudmat_vhm_capacity (read by the shared MCP tests).

// Uniform clay, 5 m x 5 m surface base, central 1000 kN: bearing utilisation 1000 / (25 x 20 x (2 + pi) x 1.2).
const CLAY5 = { width_b_m: 5, length_l_m: 5, embedment_depth_m: 0, submerged_unit_weight_kn_m3: 6,
  undrained_shear_strength_kpa: 20, vertical_load_kn: 1000 };
const U0 = 1000 / (25 * 20 * (2 + Math.PI) * 1.2);
const FACTORS = { bearing: 2, sliding: 1.5, source: 'caller example, not a code value' };

module.exports = {
  badInputs: [
    ['no vertical load', a => { delete a.vertical_load_kn; }, /vertical_load_kn: field required/],
    ['width above length', a => { a.width_b_m = 12; }, /width_b_m must be at most length_l_m/],
    ['no soil strength', a => { delete a.undrained_shear_strength_kpa; }, /give exactly one of undrained_shear_strength_kpa/],
    ['clay strength and friction angle', a => { a.friction_angle_deg = 30; }, /give exactly one of/],
    ['gradient on sand', a => { delete a.undrained_shear_strength_kpa; a.friction_angle_deg = 30; a.submerged_unit_weight_kn_m3 = 9; },
      /su_gradient_kpa_per_m applies only with undrained_shear_strength_kpa/],
    ['uniform su without unit weight', a => { delete a.su_gradient_kpa_per_m; }, /submerged_unit_weight_kn_m3 is required/],
    ['zero gradient', a => { a.su_gradient_kpa_per_m = 0; }, /su_gradient_kpa_per_m: must be greater than 0/],
    ['negative embedment', a => { a.embedment_depth_m = -1; }, /embedment_depth_m must be at least 0/],
    ['negative horizontal load', a => { a.horizontal_load_kn = -5; }, /horizontal_load_kn must be at least 0/],
    ['skirts on a surface base', a => { a.skirt_side_resistance = true; }, /give embedment_depth_m above 0/],
    ['factors without a source', a => { a.resistance_factors = { bearing: 2, sliding: 1.5 }; }, /source/],
    ['factors with an empty source', a => { a.resistance_factors = { bearing: 2, sliding: 1.5, source: ' ' }; }, /must name the code and clause/],
    ['factor below 1', a => { a.resistance_factors = { bearing: 0.8, sliding: 1.5, source: 'x' }; }, /bearing: must be at least 1/],
    ['load as text', a => { a.vertical_load_kn = 'about 800'; }, /vertical_load_kn: must be a number/],
    ['zero strength', a => { a.undrained_shear_strength_kpa = 0; }, /undrained_shear_strength_kpa: must be at least 0.1/],
    ['gradient outside the F fit range', a => { a.undrained_shear_strength_kpa = 1; a.su_gradient_kpa_per_m = 30; a.horizontal_load_kn = 0; }, /capacity not established/],
    ['a drainage condition is not an input', a => { a.condition = 'undrained'; }, /unknown field/],
    ['a roughness is not offered', a => { a.roughness = 0.5; }, /unknown field/],
  ],
  overflowFields: ['vertical_load_kn', 'horizontal_load_kn', 'undrained_shear_strength_kpa'],
  limitCases: [
    ['factored bearing utilisation', s => ({ ...CLAY5, resistance_factors: { bearing: s / U0, sliding: 1, source: 'limit case' } }),
      'factored_pass_fail', 'pass', 'fail'],
    // 200 kN against A su = 25 x 20 = 500 kN: unfactored sliding 0.4, so a sliding factor of 2.5 s puts it at s. Uniform
    // clay: since digitalmodel #8096 the factored bearing is taken under the factored H, and on the su gradient form a
    // factored H above A' su_base gives zero vertical capacity at once (strict, as in the engine).
    ['factored sliding utilisation', s => ({ ...CLAY5, vertical_load_kn: 300, horizontal_load_kn: 200,
      resistance_factors: { bearing: 1, sliding: 2.5 * s, source: 'limit case' } }), 'factored_pass_fail', 'pass', 'fail'],
  ],
  unitSlips: [
    [{ vertical_load_kn: 0.8, moment_knm: 0, moment_other_axis_knm: 0, horizontal_load_kn: 0, resistance_factors: FACTORS },
      'vertical_load_kn', 'factored_pass_fail', 'load in MN'],
  ],
};
