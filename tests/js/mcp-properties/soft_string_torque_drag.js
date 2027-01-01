'use strict';

// Property spec for soft_string_torque_drag; the format is in _helpers.js.
const { uniform, pick } = require('./_helpers');

module.exports = {
  // Invented build-and-hold wells: kick-off 100 m to 1,000 m, build over 200 m to 800 m to 5 to 85 deg, hold to the
  // bit; one string of 150 to 1,500 N/m; mud 1,000 to 2,000 kg/m3; friction 0.1 to 0.4.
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
      sections: [{ length_m: td, weight_in_air_n_per_m: uniform(r, 150, 1500), od_m: pick(r, [0.1016, 0.127, 0.1397]) }],
      mud_density_kg_m3: uniform(r, 1000, 2000),
      friction_cased: uniform(r, 0.1, 0.4),
      friction_open: uniform(r, 0.1, 0.4),
      casing_shoe_md_m: uniform(r, 0, td),
      max_element_length_m: 20,
    };
  },
  // Rotating, the axial balance has no friction, so the wall force does not depend on the friction factors and the
  // off-bottom torque sum(mu N r) is proportional to them. A heavier mud lowers the buoyancy factor.
  scale: [{ by: { friction_cased: 2, friction_open: 2 }, expect: { surface_torque_off_bottom_knm: 2 } }],
  dirs: {
    mud_density_kg_m3: ['-buoyed_string_weight_kn', '-hook_load_rotate_off_bottom_kn', '-surface_torque_off_bottom_knm'],
    friction_open: ['+surface_torque_off_bottom_knm'],
    friction_cased: ['+surface_torque_off_bottom_knm'],
  },
};
