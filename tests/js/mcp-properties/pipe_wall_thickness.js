'use strict';

// Property spec for pipe_wall_thickness; the format is in _helpers.js.
const { TOOLS, uniform } = require('./_helpers');

module.exports = {
  cases: r => {
    const ex = TOOLS.find(t => t.name === 'pipe_wall_thickness').example;
    return { ...ex, design_pressure_mpa: uniform(r, 1, 20), outside_diameter_mm: uniform(r, 100, 900), corrosion_allowance_mm: uniform(r, 0, 6), mill_undertolerance_fraction: uniform(r, 0, 0.15) };
  },
  dirs: {
    design_pressure_mpa: ['+governing_nominal_thickness_mm', '+thinnest_nominal_thickness_mm'],
    outside_diameter_mm: ['+governing_nominal_thickness_mm', '+thinnest_nominal_thickness_mm'],
    corrosion_allowance_mm: ['+governing_nominal_thickness_mm', '+thinnest_nominal_thickness_mm'],
    mill_undertolerance_fraction: ['+governing_nominal_thickness_mm', '+thinnest_nominal_thickness_mm'],
    smys_mpa: ['-governing_nominal_thickness_mm', '-thinnest_nominal_thickness_mm'],
  },
};
