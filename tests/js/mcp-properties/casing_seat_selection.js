'use strict';

// Property spec for casing_seat_selection; the format is in _helpers.js.
const { close, uniform } = require('./_helpers');

const scaled = (a, k) => ({ ...a, depths_ft: a.depths_ft.map(d => d * k), td_ft: a.td_ft * k });

module.exports = {
  // Invented profiles: five knots to 15,000 to 25,000 ft, pore rising from 8.6 ppg, fracture 1 to 3 ppg above pore.
  cases: r => {
    const bottom = uniform(r, 15000, 25000);
    const depths_ft = [0, 0.25, 0.5, 0.75, 1].map(f => f * bottom);
    let pore = 8.6;
    const pore_ppg = depths_ft.map((d, i) => (i === 0 ? pore : (pore += uniform(r, 0.3, 1.5))));
    const fracture_ppg = pore_ppg.map(p => p + uniform(r, 1, 3));
    return { depths_ft, pore_ppg, fracture_ppg, td_ft: bottom * uniform(r, 0.8, 1), trip_margin_ppg: uniform(r, 0, 0.5),
      kick_margin_ppg: uniform(r, 0, 0.5) };
  },
  paths: [
    // Interpolation is linear in depth, so doubling every depth doubles every seat and keeps every mud weight.
    a => ({
      args: scaled(a, 2),
      check: (before, after) => before.section_count === after.section_count
        && before.seat_depths_ft.every((d, i) => close(2 * d, after.seat_depths_ft[i]))
        && before.casing_sections.every((s, i) => close(s.mud_weight_ppg, after.casing_sections[i].mud_weight_ppg)),
    }),
    // A larger kick margin needs a stronger shoe, so the deepest seat does not move up.
    a => ({
      args: { ...a, kick_margin_ppg: a.kick_margin_ppg + 0.2 },
      check: (before, after) => !before.seat_depths_ft.length || !after.seat_depths_ft.length
        || after.seat_depths_ft[0] >= before.seat_depths_ft[0] - 1e-6,
    }),
  ],
};
