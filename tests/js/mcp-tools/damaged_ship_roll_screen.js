'use strict';

// Refused inputs and overflow fields for damaged_ship_roll_screen (read by tests/js/mcp-server.test.js).

module.exports = {
  badInputs: [
    ['no damaged GM', a => { delete a.damaged_gm_m; }, /damaged_gm_m: field required/],
    ['no verified linear limit', a => { delete a.linear_limit_deg; }, /linear_limit_deg: field required/],
    ['both an effective radius and an inertia', a => { a.effective_inertia_kg_m2 = 4.9e6; }, /supply exactly one effective inertia or radius/],
    ['neither an effective radius nor an inertia', a => { delete a.effective_radius_m; }, /supply exactly one effective inertia or radius/],
    ['a heading beyond head seas', a => { a.heading_deg = 200; }, /heading_deg: must be at most 180/],
    ['a damping ratio in percent', a => { a.damping_ratio = 8; }, /damping_ratio: must be at most 1/],
    ['a floodwater density in t/m3 range of zero', a => { a.floodwater.density_kg_m3 = 0; }, /density_kg_m3: must be greater than 0/],
    ['a GZ curve, which this tool does not take', a => { a.gz_curve = [[0, 0], [5, 0.1]]; }, /unknown field/],
    ['a roll above the verified linear limit', a => { a.linear_limit_deg = 0.5; }, /linear roll over restoring 0.9 to 1.1 x GM reaches/],
    ['a wave near resonance', a => { a.wave_period_s = 10.5; }, /near resonance: the energy bound/],
    ['a wave slope above 0.1', a => { a.wave_height_m = 30; }, /wave_height_m: wave slope kH\/2 exceeds 0.1/],
  ],
  overflowFields: ['displacement_t', 'effective_radius_m'],
  // No code clause is applied: textbook and journal relations (EN400 4.8.3.1, JMSE 14 (2026) 1829), named in references.
  uncited: true,
};
