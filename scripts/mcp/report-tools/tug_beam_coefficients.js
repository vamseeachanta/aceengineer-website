'use strict';

// Report entries for tug_beam_coefficients (format in README.md).
module.exports = {
  labels: {
    wind_ship_type: ['Ship type for the empirical C (Table 4-2)', 'type', '—'],
    wind_yaw_row: ['Wind yaw row (Table 4-5)', 'row', '—'],
    current_hull: ['Hull for the current eccentricity (Table 4-10)', 'hull', '—'],
    super_height_m: ['Superstructure height above the waterline', 'h_s', 'm'],
    hull_height_m: ['Hull height above the waterline', 'h_h', 'm'],
    super_area_m2: ['Superstructure side area', 'A_S', 'm²'],
    hull_area_m2: ['Hull side area', 'A_H', 'm²'],
    side_area_m2: ['Side area above water', 'A_y', 'm²'],
    lwl_m: ['Waterline length', 'L_wL', 'm'],
    midship_coef: ['Midship coefficient', 'C_m', '—'],
    wind_cy_low: ['Beam wind force coefficient, C = 0.82', 'C_yw,low', '—'],
    wind_cy_high: ['Beam wind force coefficient, C = 1.02', 'C_yw,high', '—'],
    cur_cy_low: ['Minimum beam current force coefficient over K = 2, 3 and 5', 'C_yc,low', '—'],
    cur_cy_high: ['Maximum beam current force coefficient over K = 2, 3 and 5', 'C_yc,high', '—'],
    t_over_d: ['Draft over water depth', 'T/d', '—'],
    chi: ['Ship parameter', 'χ', '—'],
    eccentricity_ratio: ['Current yaw eccentricity over waterline length', 'e_c/L_wL', '—'],
  },
  plot: ({ q }) => ({
    checked: i => `Beam wind and current coefficients of a ${q(i, 'lwl_m')} ship in ${q(i, 'water_depth_m')} of water`,
    still: 'the yaw sign convention against tug_push_alongside, the ROM 3.1 coefficients and the spread between sources',
    limit: { none: 'No limit is an input: the tool returns coefficients for tug_push_alongside, not a check.' },
    sweep: { input: 'water_depth_m', span: [0.5, 2], y: 'cur_cy' },
  }),
  answer: (i, r, n) => `The beam wind force coefficient is ${n(r.wind_cy)} on ${n(r.wind_area_m2)} m² and the beam current `
    + `force coefficient is ${n(r.cur_cy)} on ${n(r.cur_area_m2)} m² at T/d ${n(r.t_over_d)}.`,
};
