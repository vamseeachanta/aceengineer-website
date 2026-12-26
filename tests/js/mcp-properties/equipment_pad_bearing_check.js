'use strict';

// Property spec for equipment_pad_bearing_check; the format is in _helpers.js.
const { uniform, pick, notBelow, close } = require('./_helpers');

module.exports = {
  // Invented pads across IBC Table 1806.2 classes, seismic and wind.
  cases: r => {
    const seismic = r() < 0.5;
    const length = uniform(r, 1, 8);
    return {
      equipment_weight_kn: uniform(r, 5, 3000), pad_length_m: length, pad_width_m: uniform(r, 1, 8),
      soil_class: pick(r, [1, 2, 3, 4, 5]), lateral_load: seismic ? 'seismic' : 'wind',
      lateral_force_kn: uniform(r, 0, 500), ...(seismic ? { sds: uniform(r, 0, 2.5) } : {}),
      force_height_m: uniform(r, 0, 5), eccentricity_m: uniform(r, -0.2, 0.2) * length,
      pad_weight_kn: uniform(r, 0, 500),
    };
  },
  paths: [
    // A larger lateral force cannot lower the overturning moment or the sliding demand.
    args => ({
      args: { ...args, lateral_force_kn: args.lateral_force_kn * 1.2 + 1 },
      check: (a, b) => notBelow(b.overturning_moment_knm, a.overturning_moment_knm) && notBelow(b.sliding_demand_kn, a.sliding_demand_kn),
    }),
    // A stated allowable changes the utilisation, not the pressures.
    args => ({
      args: { ...args, soil_allowable_bearing_kpa: 5000 },
      check: (a, b) => a.bearing_q_max_kpa === null || close(b.bearing_q_max_kpa, a.bearing_q_max_kpa, 1e-12),
    }),
    // A failing bearing, overturning or sliding check gives within_limits false.
    args => ({ args, check: (a, b) => (b.failed_checks.length > 0) === (b.within_limits === false) }),
  ],
};
