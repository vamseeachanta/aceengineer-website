'use strict';

const { validate } = require('../../../mcp-server/validate');
const { inputSchema, crossCheck } = require('../../../mcp-server/tools/hole-stress-concentration');

// Saved replies always carry the infinite-plate pair. Width results can be
// null when inapplicable, or absent in replies saved before #569.
const optionalNumber = { type: ['number', 'null'] };
const answerSchema = {
  type: 'object',
  required: ['kt', 'peak_stress_mpa'],
  properties: {
    kt: { type: 'number' },
    peak_stress_mpa: { type: 'number' },
    width_ratio: optionalNumber,
    kt_finite_width: optionalNumber,
    peak_stress_finite_width_mpa: optionalNumber,
  },
};

// Report entries for hole_stress_concentration (format in README.md).
module.exports = {
  labels: {
    shape: ['Hole shape', '—', '—'],
    semi_axis_a_mm: ['Semi-axis along x', 'a', 'mm'],
    semi_axis_b_mm: ['Semi-axis along y', 'b', 'mm'],
    load_angle_deg: ['Load direction from the a-axis', 'β', 'deg'],
    remote_stress_mpa: ['Remote uniaxial stress', 'S', 'MPa'],
    plate_width_mm: ['Plate width across the load', 'W', 'mm'],
    kt: ['Stress concentration factor at the hole edge', 'Kt', '—'],
    kt_min: ['Lowest edge stress ratio', 'σt,min / S', '—'],
    peak_stress_mpa: ['Edge stress at the Kt point', 'Kt S', 'MPa'],
    max_tensile_stress_mpa: ['Largest edge stress', 'σt,max', 'MPa'],
    max_compressive_stress_mpa: ['Smallest edge stress', 'σt,min', 'MPa'],
    peak_eccentric_angle_deg: ['Eccentric angle of the Kt point', 't', 'deg'],
    peak_point_x_mm: ['Kt point, x', 'x', 'mm'],
    peak_point_y_mm: ['Kt point, y', 'y', 'mm'],
    peak_polar_angle_deg: ['Polar angle of the Kt point', 'θ', 'deg'],
    hole_width_across_load_mm: ['Hole width across the load', 'w', 'mm'],
    width_ratio: ['Plate width over hole width', 'W / w', '—'],
    kt_finite_width: ['Finite-width Kt on the remote stress, circle (Heywood)', 'Kt,W', '—'],
    kt_net_finite_width: ['Finite-width Kt on the net-section stress, circle (Heywood)', 'Kt,net', '—'],
    peak_stress_finite_width_mpa: ['Finite-width edge stress, circle', 'Kt,W S', 'MPa'],
  },
  plot: ({ q }) => ({
    checked: i => `Stress concentration at a ${i.shape} hole of semi-axis ${q(i, 'semi_axis_a_mm')} under ${q(i, 'remote_stress_mpa')}`,
    still: 'the finite-width correction of an elliptical hole, neighbouring holes and edges, and the notch sensitivity for fatigue',
    limit: { none: 'No limit is an input: the result is an elastic stress concentration, not a pass or fail.' },
    sweep: { input: 'semi_axis_a_mm', span: [0.5, 2], y: 'peak_stress_mpa' },
  }),
  answer: (i, r, n) => {
    const problem = validate(inputSchema, i) || crossCheck(i) || validate(answerSchema, r);
    if (problem) throw new Error(problem);
    let text = `For an infinite plate, Kt is ${n(r.kt)} and the peak edge stress is ${n(r.peak_stress_mpa)} MPa.`;
    if (r.width_ratio != null) text += ` The plate is ${n(r.width_ratio)} hole widths wide.`;
    if (r.kt_finite_width != null && r.peak_stress_finite_width_mpa != null) {
      text += ` The Heywood finite-width Kt is ${n(r.kt_finite_width)} and the peak edge stress is ${n(r.peak_stress_finite_width_mpa)} MPa.`;
    }
    return text;
  },
};
