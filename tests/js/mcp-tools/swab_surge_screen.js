'use strict';

// Refused inputs and overflow fields for swab_surge_screen (read by tests/js/mcp-server.test.js).

module.exports = {
  badInputs: [
    ['a hole no larger than the pipe', a => { a.hole_diameter_in = a.pipe_od_in; }, /hole_diameter_in must exceed pipe_od_in/],
    ['a bore as large as the pipe', a => { a.pipe_id_in = a.pipe_od_in; }, /pipe_id_in must be less than pipe_od_in/],
    ['a fracture pressure below the pore pressure', a => { a.fracture_emw_ppg = 10; }, /fracture_emw_ppg must exceed pore_pressure_emw_ppg/],
    ['a clinging constant over 1', a => { a.clinging_constant = 1.2; }, /clinging_constant: must be at most 1/],
    ['zero plastic viscosity (no speed-dependent pressure, so no finite speed limit)', a => { a.plastic_viscosity_cp = 0; }, /plastic_viscosity_cp: must be greater than 0/],
    ['a negative yield point', a => { a.yield_point_lbf_100ft2 = -1; }, /yield_point_lbf_100ft2: must be at least 0/],
    ['no trip speed', a => { delete a.trip_speed_ft_min; }, /trip_speed_ft_min: field required/],
    ['a pipe end that is neither closed nor open', a => { a.pipe_end = 'half'; }, /pipe_end/],
    ['a field the engine does not take', a => { a.wave_speed_ft_s = 4000; }, /unknown field/],
  ],
  overflowFields: ['tvd_ft', 'mud_density_ppg'],
  // No code clause is applied: a published paper (SPE-1546-G), named in references.
  uncited: true,
};
