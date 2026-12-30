'use strict';

// Property spec for snapback_energy; the format is in _helpers.js.
const { uniform, logUniform } = require('./_helpers');

module.exports = {
  cases: r => { const mbl = logUniform(r, 5, 1000); return { line_load_t: mbl * uniform(r, 0.05, 1), line_length_m: logUniform(r, 5, 500), line_mbl_t: mbl, elongation_at_break_percent: uniform(r, 2, 40) }; },
  dirs: {
    line_load_t: ['+stored_energy_kj', '+line_stretch_m'], line_length_m: ['+stored_energy_kj', '+line_stretch_m'],
    line_mbl_t: ['-stored_energy_kj'], elongation_at_break_percent: ['+stored_energy_kj'],
  },
  scale: [{ by: { line_length_m: 2 }, expect: { stored_energy_kj: 2, line_stretch_m: 2 } }],
};
