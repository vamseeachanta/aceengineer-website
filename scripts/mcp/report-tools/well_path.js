'use strict';

// Report entries for well_path (format in README.md).
module.exports = {
  labels: {
    survey: ['Survey stations', '—', '—'],
    measured_depth_m: ['Measured depth', 'MD', 'm'],
    azimuth_deg: ['Azimuth', 'A', 'deg'],
    tie_in_tvd_m: ['Tie-in true vertical depth', 'TVD_0', 'm'],
    tie_in_north_m: ['Tie-in north', 'N_0', 'm'],
    tie_in_east_m: ['Tie-in east', 'E_0', 'm'],
    vertical_section_azimuth_deg: ['Vertical section azimuth', 'A_vs', 'deg'],
    dls_course_length_m: ['Course length for dogleg severity', 'L_c', 'm'],
    stations: ['Station table', '—', '—'],
    tvd_m: ['True vertical depth', 'TVD', 'm'],
    north_m: ['North', 'N', 'm'],
    east_m: ['East', 'E', 'm'],
    vertical_section_m: ['Vertical section', 'VS', 'm'],
    dls_deg_per_course: ['Dogleg severity', 'DLS', 'deg per L_c'],
    max_dls_deg_per_course: ['Largest dogleg severity', 'DLS_max', 'deg per L_c'],
    max_dls_measured_depth_m: ['Depth of the largest dogleg severity', 'MD_DLSmax', 'm'],
    total_tvd_m: ['True vertical depth at the last station', 'TVD_end', 'm'],
    horizontal_displacement_m: ['Horizontal displacement from the tie-in', 'HD', 'm'],
  },
  plot: () => ({
    checked: () => 'Station positions of the surveyed well path by minimum curvature',
    still: 'position uncertainty, anti-collision separation and azimuth reference corrections',
    limit: { none: 'No limit is an input: the dogleg severity is not compared with a casing or tool limit.' },
    sweep: { none: 'The input is a survey table, so no single input is swept.' },
  }),
  answer: (i, r, n) => `True vertical depth ${n(r.total_tvd_m)} m and horizontal displacement `
    + `${n(r.horizontal_displacement_m)} m at the last station; largest dogleg severity ${n(r.max_dls_deg_per_course)} deg `
    + `per ${n(r.dls_course_length_m)} m at ${n(r.max_dls_measured_depth_m)} m measured depth.`,
};
