'use strict';

// Static shape of a steel lazy-wave riser: five catenary segments, bend radii and hang-off forces (screening).
// Port of digitalmodel.marine_ops.marine_analysis.catenary.lazy_wave.LazyWaveSolver.solve (issue #842):
//   a   = d1 cos(90 - q) / (1 - cos(90 - q)),  d1 = hang-off to seabed - sag bend elevation
//   a_b = a w / |w_b|                          (hog bend radius, same H = w a; |w_b| = buoyed_net_uplift_n_m)
//   spans: d2 = (hog - sag)|w_b|/(|w_b| + w), d3 = (hog - sag) w/(|w_b| + w),
//          d4 = hog w/(|w_b| + w),            d5 = hog |w_b|/(|w_b| + w)
//   hang-off segment S = a tan(90 - q), X = a asinh(tan(90 - q));
//   other segments  X = r acosh(d/r + 1), S = r sinh(X/r)
//   Fh = w a, Fv = w S1, T = hypot(Fh, Fv)
// The engine's hangoff_below_msl is a reporting datum that does not enter the geometry; the tool does not take it.
const { RefusedInput } = require('./common');
const { validate } = require('../validate');

const ENGINE = 'digitalmodel.marine_ops.marine_analysis.catenary.lazy_wave.LazyWaveSolver.solve';

const REFERENCES = [
  'Multi-segment closed-form catenary: sag, buoyed (hog) and touchdown segments sharing one horizontal force '
    + `(${ENGINE}, ported from the legacy catenaryMethods sagHogEquation and lazyWaveCatenaryEquation)`,
];

// Closure residual allowed by the engine (CLOSURE_ABS_TOL) [m].
const CLOSURE_ABS_TOL = 1e-6;

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['hangoff_angle_deg', 'hangoff_to_seabed_m', 'sag_bend_above_seabed_m', 'hog_bend_above_seabed_m',
    'bare_weight_n_m', 'buoyed_net_uplift_n_m'],
  properties: {
    hangoff_angle_deg: { type: 'number', exclusiveMinimum: 0, exclusiveMaximum: 90, description: 'Departure angle from vertical [deg]' },
    hangoff_to_seabed_m: { type: 'number', exclusiveMinimum: 0, maximum: 4000, description: 'Hang-off to seabed, vertical [m]' },
    sag_bend_above_seabed_m: { type: 'number', exclusiveMinimum: 0, maximum: 4000, description: 'Sag bend elevation [m]' },
    hog_bend_above_seabed_m: { type: 'number', exclusiveMinimum: 0, maximum: 4000, description: 'Hog bend elevation, strictly above the sag bend and below the hang-off [m]' },
    bare_weight_n_m: { type: 'number', exclusiveMinimum: 0, maximum: 50000, description: 'Submerged weight, bare riser [N/m]' },
    buoyed_net_uplift_n_m: { type: 'number', exclusiveMinimum: 0, maximum: 50000, description: 'Net uplift over buoyed length, = -w_b [N/m]' },
  },
};

const unitChecks = [
  {
    field: 'bare_weight_n_m', unit: 'N/m', low: 50, high: 20000,
    basis: 'steel risers of 6 in to 20 in weigh from about a hundred to a few thousand N/m submerged',
    hint: 'A weight in kg/m must be multiplied by 9.81; one in kN/m by 1000.',
  },
];

const SEGMENTS = ['hangoff_to_sag_bend', 'sag_bend_to_buoyancy_start', 'buoyancy_start_to_hog_bend',
  'hog_bend_to_buoyancy_end', 'buoyancy_end_to_touchdown'];

// Direct callers supply the same six finite JSON numbers as the server after input conversion.
// The schema sets the bounds. Elevations above the seabed must satisfy sag < hog < hang-off.
function compute(args) {
  const invalid = validate(inputSchema, args);
  if (invalid) throw new RefusedInput(invalid.replace(/^Input refused\. /, ''));
  const q = args.hangoff_angle_deg;
  const depth = args.hangoff_to_seabed_m;
  const sag = args.sag_bend_above_seabed_m;
  const hog = args.hog_bend_above_seabed_m;
  const w = args.bare_weight_n_m;
  // The engine's weight_with_buoyancy is negative (net upward); the tool takes its magnitude.
  const wb = -args.buoyed_net_uplift_n_m;
  if (!(hog > sag)) {
    throw new RefusedInput('hog_bend_above_seabed_m must exceed sag_bend_above_seabed_m: the hog bend is the crest '
      + 'of the wave and the sag bend its trough');
  }
  const d1 = depth - sag;
  if (!(d1 > 0)) {
    throw new RefusedInput('hangoff_to_seabed_m must exceed sag_bend_above_seabed_m: the hang-off point must sit '
      + 'above the sag bend');
  }
  // Stricter than LazyWaveSolver: without a hang-off depth we cannot verify submergence of a higher crest.
  if (hog >= depth) {
    throw new RefusedInput('hog_bend_above_seabed_m must be less than hangoff_to_seabed_m');
  }
  const b = -wb;
  const angle = (90 - q) * Math.PI / 180;
  const cosAngle = Math.cos(angle);
  const a = d1 * cosAngle / (1 - cosAngle);
  const tanq = Math.tan(angle);
  const s1 = a * tanq;
  const x1 = a * Math.asinh(tanq);
  const ab = a * w / b;
  const arc = (d, r) => {
    const x = r * Math.acosh(d / r + 1);
    return [r * Math.sinh(x / r), x];
  };
  const d2 = (hog - sag) * b / (b + w);
  const d3 = (hog - sag) * w / (b + w);
  const d4 = hog * w / (b + w);
  const d5 = hog * b / (b + w);
  const parts = [[s1, x1, d1, a, w], [...arc(d2, a), d2, a, w], [...arc(d3, ab), d3, ab, wb],
    [...arc(d4, ab), d4, ab, wb], [...arc(d5, a), d5, a, w]];
  const segments = parts.map(([s, x, d, r, weight], i) => ({
    segment: SEGMENTS[i], arc_length_m: s, horizontal_distance_m: x, vertical_distance_m: d,
    bend_radius_m: r, weight_n_m: weight,
  }));
  const fh = a * w;
  const fv = w * s1;
  const top = Math.hypot(fh, fv);
  // Same summation order as the engine: hang-off to buoyancy, buoyed length, buoyancy to touchdown.
  const toBuoyancyS = s1 + parts[1][0];
  const toBuoyancyX = x1 + parts[1][1];
  const buoyedS = parts[2][0] + parts[3][0];
  const buoyedX = parts[2][1] + parts[3][1];
  const totalS = toBuoyancyS + buoyedS + parts[4][0];
  const totalX = toBuoyancyX + buoyedX + parts[4][1];
  const closure = (d1 - d2 - d3 + d4 + d5) - depth;
  if (!(Math.abs(closure) <= CLOSURE_ABS_TOL)) {
    throw new RefusedInput('the lazy-wave geometry does not close on the seabed for these inputs');
  }
  const result = {
    sag_bend_radius_m: a,
    hog_bend_radius_m: ab,
    hangoff_to_buoyancy_arc_m: toBuoyancyS,
    hangoff_to_buoyancy_horizontal_m: toBuoyancyX,
    buoyed_length_m: buoyedS,
    buoyed_horizontal_m: buoyedX,
    touchdown_arc_m: parts[4][0],
    touchdown_horizontal_m: parts[4][1],
    total_arc_length_m: totalS,
    total_horizontal_distance_m: totalX,
    horizontal_force_n: fh,
    vertical_force_n: fv,
    top_tension_n: top,
    vertical_closure_error_m: closure,
    segments,
  };
  const numbers = Object.values(result).filter(v => typeof v === 'number');
  if (!numbers.every(Number.isFinite) || !segments.every(s => Object.values(s).every(v => typeof v === 'string' || Number.isFinite(v)))) {
    throw new RefusedInput('The lazy-wave shape falls outside the numeric range of this screen');
  }
  return {
    result,
    method: 'Five catenary segments share the horizontal force H = w a, where w is the bare submerged weight per metre. '
      + 'S1 is the arc length from hang-off to the sag bend. The vertical drop over this first segment is d1. '
      + 'For departure angle q from vertical in degrees, a = d1 cos(90 - q) / (1 - cos(90 - q)). '
      + 'Top tension T = hypot(w a, w S1). The hog bend radius is H divided by the net uplift per metre. '
      + 'The weight ratio splits the spans so the net descent equals the hang-off height above the seabed.',
    references: REFERENCES,
    assumptions: [
      'Static, two-dimensional shape in still water: no current, vessel offset, wave loads or dynamics.',
      'The riser is perfectly flexible and inextensible. The radius at each vertex is H / |wᵢ|, '
        + 'where wᵢ is the local section weight per metre, including buoyancy.',
      'The touchdown point is the vertex of the last segment: the seabed is flat and rigid, with no soil contact or '
        + 'friction, and the line on the seabed is not modelled.',
      'Each weight is uniform over its section; the buoyed length is one continuous net-buoyant section.',
    ],
    validity_range: [
      'The sag and hog bend elevations are inputs: the tool returns the shape that passes through them, not the '
        + 'buoyancy length that sets them.',
      'Top tension, sag and hog bend radii are static screening values; curvature from bending stiffness near '
        + 'the touchdown and at the buoyancy ends is not established by this tool.',
      'The sag bend must lie above the seabed and below the hog bend. The hog bend must lie below the hang-off.',
      'The departure angle must be strictly between 0 and 90 deg from vertical. The hang-off height is at most '
        + '4,000 m. Bare weight and net uplift must each be positive and at most 50,000 N/m.',
    ],
    warnings: [
      'static catenary screen: dynamic tension, vessel offset, current and bending stiffness are not included',
    ],
  };
}

const EXAMPLE = {
  hangoff_angle_deg: 10,
  hangoff_to_seabed_m: 1500,
  sag_bend_above_seabed_m: 300,
  hog_bend_above_seabed_m: 500,
  bare_weight_n_m: 1000,
  buoyed_net_uplift_n_m: 500,
};

module.exports = {
  name: 'lazy_wave_riser_shape',
  title: 'Lazy-wave riser static shape',
  description: 'Static lazy-wave riser shape: sag and hog bend radii, segment lengths, top tension; closed-form catenary.',
  inputSchema,
  crossCheck: () => null,
  compute,
  unitChecks,
  portedFrom: [ENGINE],
  source: 'mcp-server/tools/lazy-wave-riser-shape.js',
  links: {},
  example: EXAMPLE,
  evidence: {
    checked_against: {
      check_kind: 'hand calculation only',
      comparator: 'In the tool example the sag radius is a = 1,200 cos 80° / (1 − cos 80°) ≈ 252.166 m and the hog '
        + 'radius is 504.332 m. Top tension T = w (a + d1) ≈ 1,000 × 1,452.166 = 1,452,166 N. '
        + 'For each segment of vertical span d, the arc check is S = √(d(d + 2r)), where r = H / |wᵢ|. '
        + 'H = w a is the common horizontal force and wᵢ is the local submerged weight per metre including buoyancy. '
        + 'No published worked example is pinned.',
    },
    known_limits: [
      'Static, inextensible catenary with no bending stiffness, current, offset or dynamics.',
      'Prescribe the bend elevations above the seabed with the sag below the hog and the hog below the hang-off.',
      'No seabed contact: the touchdown is the vertex of the last segment.',
    ],
  },
  catalog: {
    label: { text: 'lazy-wave riser shape', intro: 'find the static shape of a steel lazy-wave riser' },
    page: {
      summary: 'Enter the departure angle, hang-off height above the seabed, sag and hog bend elevations, bare '
        + 'weight and net uplift. The static calculation gives both bend radii, the length and horizontal reach '
        + 'of each segment and the tension at hang-off.',
      basis: 'closed-form multi-segment catenary, as implemented by digitalmodel',
      example: 'A steel lazy-wave riser leaves the vessel at 10 degrees from vertical, 1,500 m above the seabed, '
        + 'with the sag bend at 300 m and the hog bend at 500 m above the seabed. The bare pipe weighs 1,000 N/m '
        + 'and the buoyed section has a net uplift of 500 N/m. What are the bend radii and the top tension?',
    },
  },
};
