'use strict';

// Property spec for semisub_heave; the format is in _helpers.js.
const { uniform, close } = require('./_helpers');

module.exports = {
  // Four square columns on a ring pontoon of random proportions; mass from the displaced volume.
  cases: r => {
    const [c, half, w, draft, h] = [uniform(r, 6, 15), uniform(r, 20, 40), uniform(r, 6, 14), uniform(r, 15, 25), uniform(r, 5, 10)];
    const span = 2 * half + w;
    const box = (x, y, z0, z1, length, width) => ({ x_m: x, y_m: y, z_bottom_m: z0, z_top_m: z1, length_m: length, width_m: width });
    const members = [
      box(0, -half, -draft, h - draft, span, w), box(0, half, -draft, h - draft, span, w),
      box(-half, 0, -draft, h - draft, w, span - 2 * w), box(half, 0, -draft, h - draft, w, span - 2 * w),
      ...[-half, half].flatMap(x => [-half, half].map(y => box(x, y, h - draft, 15, c, c))),
    ];
    const volume = members.reduce((v, m) => v + m.length_m * m.width_m * (Math.min(m.z_top_m, 0) - m.z_bottom_m), 0);
    const args = { members, mass_t: 1.025 * volume, added_mass_t: 1.025 * volume * uniform(r, 0.2, 0.6), heading_deg: uniform(r, 0, 90) };
    if (r() < 0.7) args.damping_kn_s_m = uniform(r, 50, 2000);
    if (r() < 0.5) args.water_depth_m = uniform(r, 100, 2000);
    return args;
  },
  dirs: { mass_t: ['+natural_period_s'], added_mass_t: ['+natural_period_s'] },
  // Froude scaling: lengths x 2, masses x 8, stiffness x 4, natural period x sqrt 2 at any depth;
  // with the water depth doubled too, the cancellation period scales by sqrt 2 as well.
  paths: [
    args => ({
      args: {
        ...args,
        members: args.members.map(m => Object.fromEntries(Object.entries(m).map(([k, v]) => [k, 2 * v]))),
        mass_t: 8 * args.mass_t,
        added_mass_t: 8 * args.added_mass_t,
        ...(args.water_depth_m === undefined ? {} : { water_depth_m: 2 * args.water_depth_m }),
      },
      check: (a, b) => close(b.stiffness_kn_m, 4 * a.stiffness_kn_m) && close(b.natural_period_s, Math.SQRT2 * a.natural_period_s)
        && (a.cancellation_period_s === null || b.cancellation_period_s === null || a.cancellation_period_s * Math.SQRT2 > 60
          || close(b.cancellation_period_s, Math.SQRT2 * a.cancellation_period_s, 1e-6)),
    }),
  ],
};
