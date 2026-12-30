'use strict';

module.exports = {
  badInputs: [
    ['missing loading', a => { delete a.strips; }, /strips: field required/],
    ['empty loading', a => { a.strips = []; }, /strips: must have at least 1/],
    ['missing weight', a => { delete a.strips[1].weight_t_per_m; }, /strips\.1\.weight_t_per_m: field required/],
    ['missing buoyancy', a => { delete a.strips[2].buoyancy_t_per_m; }, /strips\.2\.buoyancy_t_per_m: field required/],
    ['negative weight', a => { a.strips[0].weight_t_per_m = -1; }, /weight_t_per_m: must be at least 0/],
    ['negative buoyancy', a => { a.strips[0].buoyancy_t_per_m = -1; }, /buoyancy_t_per_m: must be at least 0/],
    ['zero weight', a => { a.strips.forEach(s => { s.weight_t_per_m = 0; }); }, /positive total weight.*-1216 t/],
    ['zero buoyancy', a => { a.strips.forEach(s => { s.buoyancy_t_per_m = 0; }); }, /Weight minus buoyancy is 1216 t/],
    ['repeated strip end', a => { a.strips[1].x_end_m = 8; }, /strictly increasing x_end_m/],
    ['incomplete span', a => { a.length_m = 35; }, /last x_end_m is 32 m.*length_m/],
    ['missing section', a => { a.section_elements = []; }, /section_elements: must have at least 1/],
    ['outside deck', a => { a.section_elements[1].z_m = 5; }, /z_m.*barge_depth_m/],
    ['no section inertia', a => { a.section_elements = [{ name: 'web', z_m: 2, area_m2: 1 }]; }, /positive section inertia/],
    ['missing allowable', a => { delete a.allowable_stress_mpa; }, /allowable_stress_mpa: field required/],
    ['zero allowable', a => { a.allowable_stress_mpa = 0; }, /allowable_stress_mpa: must be greater than 0/],
    ['missing edition', a => { delete a.rule_edition; }, /rule_edition: field required/],
    ['blank edition', a => { a.rule_edition = '  '; }, /rule_edition: must match/],
    // Wave inputs act only with wave_case (digitalmodel#9477), and the box buoyancy is then solved.
    ['wave height alone', a => { a.wave_height_m = 2; }, /Give wave_case with wave_height_m/],
    ['wave case without density', a => { a.wave_case = 'hogging'; }, /Give water_density_t_m3 with wave_case/],
    ['unknown wave case', a => { a.wave_case = 'quartering'; a.water_density_t_m3 = 1.025; }, /wave_case: must be one of/],
  ],
  overflowFields: ['length_m', 'barge_breadth_m', 'barge_depth_m', 'allowable_stress_mpa'],
  // Textbook mechanics and the caller's own allowable. No code clause is applied.
  uncited: true,
};
