'use strict';

// Property spec for well_path; the format is in _helpers.js.
const { uniform } = require('./_helpers');

module.exports = {
  // Invented build-and-hold wells: kick-off 100 m to 1,000 m, build over 200 m to 800 m to 5 to 85 deg, hold to
  // 200 m to 3,000 m further, with a turn of up to 30 deg in the hold; tie-in TVD 0 to 500 m, course length 10 m to
  // 100 m.
  cases: r => {
    const kop = uniform(r, 100, 1000);
    const eob = kop + uniform(r, 200, 800);
    const td = eob + uniform(r, 200, 3000);
    const azi = uniform(r, 0, 360);
    return {
      survey: [
        { measured_depth_m: 0, inclination_deg: 0, azimuth_deg: 0 },
        { measured_depth_m: kop, inclination_deg: 0, azimuth_deg: azi },
        { measured_depth_m: eob, inclination_deg: uniform(r, 5, 85), azimuth_deg: azi },
        { measured_depth_m: td, inclination_deg: uniform(r, 5, 85), azimuth_deg: azi + uniform(r, -30, 30) },
      ],
      vertical_section_azimuth_deg: azi,
      tie_in_tvd_m: uniform(r, 0, 500),
      dls_course_length_m: uniform(r, 10, 100),
    };
  },
  // Dogleg severity is the dogleg per course length, so it scales with the course length; positions do not.
  scale: [{ by: { dls_course_length_m: 2 }, expect: { max_dls_deg_per_course: 2 } }],
  dirs: {
    dls_course_length_m: ['+max_dls_deg_per_course'],
    tie_in_tvd_m: ['+total_tvd_m'],
  },
};
