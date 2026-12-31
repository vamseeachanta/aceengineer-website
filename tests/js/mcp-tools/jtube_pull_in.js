'use strict';

// Refused inputs and overflow fields for jtube_pull_in (read by tests/js/mcp-server.test.js).
const { SENTINEL } = require('./_sentinel');

const declared = ['friction_coefficient', 'friction_basis', 'back_tension_kn', 'back_tension_basis', 'radial_clearance_m', 'radial_clearance_basis'];

module.exports = {
  badInputs: [
    ...declared.map(field => [`missing ${field}`, a => { delete a[field]; }, new RegExp(`${field}: field required`)]),
    ['blank basis', a => { a.back_tension_basis = '  '; }, /back_tension_basis: must match the pattern/],
    ['allowable without its basis', a => { delete a.allowable_basis; }, /allowable_bending_stress_mpa and allowable_basis must be given together/],
    ['basis without an allowable', a => { delete a.allowable_bending_stress_mpa; }, /must be given together/],
    ['zero allowable', a => { a.allowable_bending_stress_mpa = 0; }, /allowable_bending_stress_mpa: must be greater than 0/],
    ['no path', a => { a.path = []; }, /path: must have at least 1 items/],
    ['no line', a => { a.line = []; }, /line: must have at least 1 items/],
    ['unknown piece', a => { a.path[0].kind = 'arc'; }, /path\.0\.kind: must be one of/],
    ['straight without a length', a => { delete a.path[0].length_m; }, /path\.0\.length_m: field required for a straight/],
    ['bend without its end', a => { delete a.path[1].end_inclination_deg; }, /path\.1\.end_inclination_deg: field required for a bend/],
    ['bend with a length', a => { a.path[1].length_m = 5; }, /path\.1\.length_m: not a field of a bend/],
    ['bend without a turn', a => { a.path[1].end_inclination_deg = 30; }, /path\.1: a bend must turn through an angle/],
    ['kink', a => { a.path[2].inclination_deg = 89; }, /inclinations of pieces 1 and 2 differ/],
    ['inclination above range', a => { a.path[2].inclination_deg = SENTINEL; }, /path\.2\.inclination_deg: must be at most 180/],
    ['radius in mm', a => { a.path[1].radius_m = 5001; }, /path\.1\.radius_m: must be at most 5000/],
    ['short line', a => { a.line[0].length_m = 35; }, /the sections must fill the J-tube path/],
    ['diameter without EI', a => { delete a.line[0].bending_stiffness_kn_m2; }, /line\.0: give outer_diameter_m, inner_diameter_m, bending_stiffness_kn_m2 together/],
    ['solid wall turned inside out', a => { a.line[0].inner_diameter_m = 0.3; }, /line\.0\.inner_diameter_m must be less than outer_diameter_m/],
    ['diameter in mm', a => { a.line[0].outer_diameter_m = 300; }, /line\.0\.outer_diameter_m: must be at most 3/],
    ['weight in kg/m', a => { a.line[0].submerged_weight_kn_m = 102; }, /line\.0\.submerged_weight_kn_m: must be at most 100/],
    ['markup in a name', a => { a.line[0].name = '<b>'; }, /line\.0\.name: must match the pattern/],
    ['clearance as large as the bend radius', a => { a.radial_clearance_m = 5; }, /radial_clearance_m must be less than path\.1\.radius_m/],
    ['negative friction', a => { a.friction_coefficient = -0.1; }, /friction_coefficient: must be at least 0/],
    ['friction in percent', a => { a.friction_coefficient = 25; }, /friction_coefficient: must be at most 2/],
    ['negative back tension', a => { a.back_tension_kn = -1; }, /back_tension_kn: must be at least 0/],
    ['line in compression', a => { a.line[0].submerged_weight_kn_m = -5; a.back_tension_kn = 5; }, /would have to carry compression/],
    ['text friction', a => { a.friction_coefficient = 'about 0.25'; }, /friction_coefficient: must be a number/],
    ['a wall too thin for binary64', a => { a.line[0].outer_diameter_m = 1e-300; a.line[0].inner_diameter_m = 0; }, /numeric range/],
  ],
  overflowFields: ['back_tension_kn', 'friction_coefficient', 'allowable_bending_stress_mpa'],
};
