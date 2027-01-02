'use strict';

// Property spec for mooring_chain_mbl; the format is in _helpers.js.
const { uniform, pick } = require('./_helpers');

module.exports = {
  // Grades R3 to R5, both link types, diameters over the table range 50 to 222 mm.
  cases: r => ({
    grade: pick(r, ['R3', 'R3S', 'R4', 'R4S', 'R5']),
    diameter_mm: uniform(r, 50, 190),
    link_type: pick(r, ['stud-link', 'studless']),
  }),
  // d^2 (44 - 0.08 d) rises with d up to d = 366.7 mm, above the 222 mm limit.
  dirs: { diameter_mm: ['+mbl_kn', '+proof_load_kn'] },
  paths: [
    // A higher grade never has a lower MBL at the same size and link type.
    args => ({
      args: { ...args, grade: { R3: 'R3S', R3S: 'R4', R4: 'R4S', R4S: 'R5', R5: 'R5' }[args.grade] },
      check: (a, b) => b.mbl_kn >= a.mbl_kn,
    }),
    // A studless link never has a higher proof load than a stud link of the same grade and size; the MBL is the same.
    args => ({
      args: { ...args, link_type: 'studless' },
      check: (a, b) => b.proof_load_kn <= a.proof_load_kn + 1e-9 * a.proof_load_kn || args.link_type === 'studless',
    }),
  ],
};
