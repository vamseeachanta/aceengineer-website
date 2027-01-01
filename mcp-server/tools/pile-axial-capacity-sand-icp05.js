'use strict';

// Driven pile axial capacity in siliceous sand from a CPT profile by ICP-05 (Jardine et al. 2005, as restated in
// Gandina 2018, TU Delft MSc thesis, Tables 2.1 and 2.2). Port of digitalmodel.geotechnical.pile_axial_icp05.
// icp05_axial_capacity (#8601, part of digitalmodel#7316), with the same order of arithmetic: the shaft grid of
// pile_axial_uwa05._shaft_grid (CPT nodes above L, L, 4000 uniform steps and the h/R* = 8 kink), linear
// interpolation of qc and s'v and the trapezoidal rule, as np.interp and np.trapezoid.
const { RefusedInput } = require('./common');

const P_REF_KPA = 100.0; // pref, Table 2.1 notes
const D_CPT_M = 0.036; // cone diameter, Table 2.2 notes
const RADIAL_DISPLACEMENT_M = 0.02e-3; // dy = 0.02 mm, Table 2.1 notes
const SHAFT_GRID_INTERVALS = 4000; // digitalmodel pile_axial_uwa05.SHAFT_GRID_INTERVALS
const MAX_POINTS = 400;

const REFERENCES = [
  'ICP-05, Jardine et al. (2005), as restated in Gandina (2018), TU Delft MSc thesis, Table 2.1 (shaft, p. 13) and Table 2.2 (base, p. 15)',
  "tau_f = a (0.029 b qc (s'v / pref)^0.13 max(h / R*, 8)^-0.38 + ds'rd) tan delta_f; a = 0.9 open-ended in tension, b = 0.8 in tension (Table 2.1)",
  "ds'rd = 4 G0 dy / D, dy = 0.02 mm, G0 = 185 qc qc1N^-0.7, qc1N = (qc / pref) / (s'v / pref)^0.5, pref = 100 kPa (Table 2.1 notes)",
  'Closed-ended qb0.1 / qc,avg = max(1 - 0.5 log(D / D_CPT), 0.3), D_CPT = 0.036 m; open-ended unplugged qb0.1 / qc,avg = Ar, '
    + 'plugged max(0.5 - 0.25 log(D / D_CPT), 0.15, Ar) (Table 2.2)',
];

const profile = (max, description) => ({
  type: 'array', minItems: 2, maxItems: MAX_POINTS, items: { type: 'number', minimum: 0, maximum: max }, description,
});

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['depth_m', 'qc_kpa', 'sigma_v_kpa', 'outer_diameter_m', 'inner_diameter_m', 'penetration_m', 'delta_f_deg'],
  properties: {
    depth_m: profile(300, 'From 0, increasing, to L + 1.5 D [m]'),
    qc_kpa: profile(200000, 'Cone qc per depth [kPa]'),
    sigma_v_kpa: profile(10000, "s'v per depth [kPa]"),
    outer_diameter_m: { type: 'number', exclusiveMinimum: 0, maximum: 3, description: '[m]' },
    inner_diameter_m: { type: 'number', minimum: 0, maximum: 3, description: '0 for closed-ended [m]' },
    penetration_m: { type: 'number', exclusiveMinimum: 0, maximum: 200, description: '[m]' },
    delta_f_deg: { type: 'number', exclusiveMinimum: 0, exclusiveMaximum: 90, description: 'Constant-volume pile-sand interface friction angle. Exclude peak values [deg]' },
    relative_density: { type: 'number', minimum: 0, maximum: 1, description: 'Dr for the plug test; open-ended only [-]' },
    load_direction: { enum: ['compression', 'tension'], description: 'Default compression' },
  },
};

function crossCheck(a) {
  const n = a.depth_m.length;
  if (a.qc_kpa.length !== n || a.sigma_v_kpa.length !== n) {
    return 'depth_m, qc_kpa and sigma_v_kpa must have one value per depth';
  }
  if (a.depth_m[0] !== 0) return 'depth_m must start at 0 (the mudline)';
  for (let i = 1; i < n; i += 1) {
    if (!(a.depth_m[i] > a.depth_m[i - 1])) return `depth_m must strictly increase (point ${i})`;
  }
  if (!(a.inner_diameter_m < a.outer_diameter_m)) return 'inner_diameter_m must be below outer_diameter_m';
  if (a.inner_diameter_m > 0 && a.relative_density === undefined) {
    return 'relative_density is required for an open-ended pile (inner_diameter_m > 0), for the ICP-05 plug test';
  }
  return null;
}

const isClose = (x, y, rel) => x === y || Math.abs(x - y) <= rel * Math.max(Math.abs(x), Math.abs(y));

// Python format(x, 'g'): six significant digits, trailing zeros removed.
function g(x) {
  if (x === 0) return '0';
  const exp = Math.floor(Math.log10(Math.abs(Number(x.toPrecision(6)))));
  if (exp < -4 || exp >= 6) {
    const [m, e] = x.toExponential(5).split('e');
    const mant = m.includes('.') ? m.replace(/0+$/, '').replace(/\.$/, '') : m;
    const ev = Number(e);
    return `${mant}e${ev < 0 ? '-' : '+'}${String(Math.abs(ev)).padStart(2, '0')}`;
  }
  const s = x.toFixed(Math.max(0, 5 - exp));
  return s.includes('.') ? s.replace(/0+$/, '').replace(/\.$/, '') : s;
}

// np.interp for xp strictly increasing (values outside are held at the end values).
function interp(x, xp, fp) {
  const n = xp.length;
  if (x <= xp[0]) return fp[0];
  if (x >= xp[n - 1]) return fp[n - 1];
  let lo = 0;
  let hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (xp[mid] <= x) lo = mid;
    else hi = mid;
  }
  if (x === xp[lo]) return fp[lo];
  const slope = (fp[lo + 1] - fp[lo]) / (xp[lo + 1] - xp[lo]);
  return slope * (x - xp[lo]) + fp[lo];
}

function trapezoid(y, x) {
  let s = 0.0;
  for (let i = 1; i < x.length; i += 1) s += ((x[i] - x[i - 1]) * (y[i] + y[i - 1])) / 2.0;
  return s;
}

// pile_axial_uwa05._shaft_grid: np.unique of the CPT nodes above L, L, np.linspace(0, L, 4001) and the kinks in (0, L).
function shaftGrid(depth, length, kinks) {
  const step = length / SHAFT_GRID_INTERVALS;
  const z = [
    ...depth.filter(d => d < length), length,
    ...Array.from({ length: SHAFT_GRID_INTERVALS + 1 }, (_, i) => (i === SHAFT_GRID_INTERVALS ? length : i * step)),
    ...kinks.filter(k => k > 0 && k < length),
  ].sort((p, q) => p - q);
  return z.filter((v, i) => i === 0 || v !== z[i - 1]);
}

function isPlugged(inner, dr, qcAvg) {
  // Equality at either limit means unplugged, including roundoff in Dr or the CPT average.
  const below = limit => inner < limit && !isClose(inner, limit, 1e-12);
  return below(2.0 * (dr - 0.3)) && below(((0.083 * qcAvg) / P_REF_KPA) * D_CPT_M);
}

function baseResistanceKpa(qcAvg, diameter, inner, dr) {
  const scale = Math.log10(diameter / D_CPT_M);
  if (inner === 0.0) return qcAvg * Math.max(1.0 - 0.5 * scale, 0.3);
  const areaRatio = 1.0 - (inner / diameter) ** 2;
  if (!isPlugged(inner, dr, qcAvg)) return qcAvg * areaRatio;
  return qcAvg * Math.max(0.5 - 0.25 * scale, 0.15, areaRatio);
}

function compute(a) {
  const depth = a.depth_m;
  const qc = a.qc_kpa;
  const sigmaV = a.sigma_v_kpa;
  const diameter = a.outer_diameter_m;
  const inner = a.inner_diameter_m;
  const length = a.penetration_m;
  const direction = a.load_direction || 'compression';
  const dr = inner > 0 ? a.relative_density : undefined;
  let bottom = length + 1.5 * diameter;
  const last = depth[depth.length - 1];
  if (last < bottom && !isClose(last, bottom, 1e-9)) {
    throw new RefusedInput(`depth_m: CPT ends at ${g(last)} m, above L + 1.5 D = ${g(bottom)} m. `
      + 'Extend the profile to 1.5 D below the tip or shorten the penetration');
  }
  bottom = Math.min(bottom, last);

  const tension = direction === 'tension';
  const radius = Math.sqrt((diameter / 2.0) ** 2 - (inner / 2.0) ** 2);
  const shaftZ = shaftGrid(depth, length, [length - 8.0 * radius]);
  const aFactor = tension && inner > 0.0 ? 0.9 : 1.0;
  const bFactor = tension ? 0.8 : 1.0;
  const tanDelta = Math.tan((a.delta_f_deg * Math.PI) / 180);
  const tau = shaftZ.map(z => {
    const q = interp(z, depth, qc);
    const s = interp(z, depth, sigmaV);
    const h = length - z;
    const sigmaRc = 0.029 * bFactor * q * (s / P_REF_KPA) ** 0.13 * Math.max(h / radius, 8.0) ** -0.38;
    // G0 = 185 qc qc1N^-0.7 = 185 qc^0.3 (pref s'v)^0.35; 0 at s'v = 0 or qc = 0
    const shearModulus = 185.0 * q ** 0.3 * (P_REF_KPA * s) ** 0.35;
    const dilation = (4.0 * shearModulus * RADIAL_DISPLACEMENT_M) / diameter;
    return aFactor * (sigmaRc + dilation) * tanDelta;
  });
  const shaft = Math.PI * diameter * trapezoid(tau, shaftZ);

  const top = Math.max(0.0, length - 1.5 * diameter);
  const z = [top, ...depth.filter(d => d > top && d < bottom), bottom];
  const qcAvg = trapezoid(z.map(v => interp(v, depth, qc)), z) / (bottom - top);
  const plugged = inner === 0.0 ? null : isPlugged(inner, dr, qcAvg);
  const base = tension ? 0.0 : (baseResistanceKpa(qcAvg, diameter, inner, dr) * Math.PI * diameter ** 2) / 4.0;

  const warnings = [];
  if (tension) warnings.push('tension: no base resistance; pile and plug weight not added');
  if (inner === 0.0 && a.relative_density !== undefined) {
    warnings.push('relative_density is not used for a closed-ended pile (no plug test)');
  }
  return {
    result: {
      load_direction: direction,
      shaft_kn: shaft,
      base_kn: base,
      total_kn: shaft + base,
      plugged,
      equivalent_radius_m: radius,
      qc_avg_kpa: qcAvg,
      delta_f_deg: a.delta_f_deg,
    },
    method: 'ICP-05 (Jardine et al. 2005) as restated in Gandina (2018): shaft friction of Table 2.1 with friction '
      + "fatigue on max(h / R*, 8), R* = (R^2 - Ri^2)^0.5, and dilation ds'rd = 4 G0 dy / D, integrated by the "
      + "trapezoidal rule over the CPT depths, 4000 uniform steps and the h / R* = 8 point, with qc and s'v "
      + 'interpolated linearly. Base resistance at 0.1 D of Table 2.2 from qc,avg, the mean qc within 1.5 D of the '
      + 'tip, with the plug test for open-ended piles; no base in tension.',
    references: [...REFERENCES],
    citations: [{
      code_id: 'ICP-05 (Jardine et al. 2005)', publisher: 'Gandina (2018), MSc thesis, Delft University of Technology',
      revision: '2018', section: 'Table 2.1 (shaft, p. 13) and Table 2.2 (base, p. 15)',
      note: 'Open restatement; the primary text is named, not read. Equations as ported by digitalmodel '
        + 'geotechnical.pile_axial_icp05 (#8601).',
    }],
    assumptions: [
      'Siliceous sand, conventionally driven pile; the method\'s own calibration range applies.',
      'log in the base expressions is read as log10.',
      "s'v (in-situ effective vertical stress) is used where the restatements print delta s'v0 in the s'rc term.",
      "ds'rd uses the Table 2.1 notes form (G0 = 185 qc qc1N^-0.7); the primary ICP-05 shear-modulus expression is not read.",
      'Relative density Dr for the plug test is a caller input: the printed Dr expression in the Table 2.2 notes cannot be read unambiguously.',
      'Supply the constant-volume pile-sand interface friction angle for delta_f_deg. Exclude peak values.',
    ],
    validity_range: [
      'Pile diameter up to 3 m, the tool\'s input limit.',
      'Tension: no base resistance; pile and plug weight not added.',
      'NGI-05, the non-circular base value 0.7 and filtered qc,avg for layered sand are not established here.',
    ],
    warnings,
  };
}

// Synthetic uniform sand on a 1 m grid: qc 10 MPa, s'v = 10 z kPa, closed-ended 1 m pile driven 20 m, delta_f 29 deg.
const DEPTHS = Array.from({ length: 23 }, (_, i) => i);
const EXAMPLE = {
  depth_m: DEPTHS,
  qc_kpa: DEPTHS.map(() => 10000),
  sigma_v_kpa: DEPTHS.map(d => 10 * d),
  outer_diameter_m: 1,
  inner_diameter_m: 0,
  penetration_m: 20,
  delta_f_deg: 29,
};

module.exports = {
  name: 'pile_axial_capacity_sand_icp05',
  listTitle: 'ICP-05 pile',
  title: 'Pile axial capacity in sand from a CPT (ICP-05)',
  description: 'Driven pile shaft, base and total capacity in sand from a qc profile, ICP-05 (Jardine 2005).',
  inputSchema,
  crossCheck,
  compute,
  portedFrom: ['digitalmodel.geotechnical.pile_axial_icp05.icp05_axial_capacity'],
  source: 'mcp-server/tools/pile-axial-capacity-sand-icp05.js',
  links: {},
  example: EXAMPLE,
  evidence: {
    checked_against: {
      check_kind: 'independent code',
      comparator: 'digitalmodel geotechnical.pile_axial_icp05.icp05_axial_capacity (main 3a8af295, 9 parity cases, within 1.9e-15 '
        + 'relative), and ICP-05 as restated in Gandina (2018), TU Delft MSc thesis, Table 2.1 (shaft, p. 13) and Table 2.2 '
        + '(base, p. 15), written by hand in the tool test: for the tool example the base is 0.3 x 10 000 x pi / 4 = 2356.19 kN '
        + '(1 - 0.5 log10(1 / 0.036) = 0.278 is below the 0.3 floor), and the shaft agrees within 1e-4 with a Simpson integral '
        + 'of Table 2.1 on 20 000 intervals.',
    },
    known_limits: [
      'No comparison with a measured pile load test is made, and the method is read from a restatement (Gandina 2018), not from the ICP-05 original.',
      "ds'rd uses the Table 2.1 notes form G0 = 185 qc qc1N^-0.7; the primary ICP-05 shear-modulus expression is not read.",
      'Relative density for the plug test is a caller input, because the printed Dr expression in the Table 2.2 notes cannot be read unambiguously.',
      'NGI-05, the non-circular base value 0.7 and a filtered qc,avg for layered sand are not established; in tension no base resistance and no pile or plug weight is counted.',
    ],
  },
  catalog: {
    label: { text: 'pile capacity in sand by ICP-05', intro: 'compare a driven pile in sand by ICP-05' },
    page: {
      summary: 'Static axial capacity of a driven open- or closed-ended pile in siliceous sand from a CPT profile, '
        + 'by ICP-05 (Jardine et al. 2005, as restated in Gandina 2018): shaft friction of Table 2.1 with friction '
        + 'fatigue and dilation, and base resistance of Table 2.2 with the plug test, in compression or tension.',
      basis: 'ICP-05 as restated in Gandina (2018) Tables 2.1 and 2.2, as ported by digitalmodel',
      example: 'A closed-ended pile of 1 m outside diameter (inner diameter 0 m) is driven 20 m into uniform sand with qc 10 MPa and a submerged unit weight '
        + 'of 10 kN/m3, constant-volume pile-sand interface friction angle 29 deg. What are its shaft, base and total compression capacity by ICP-05?',
    },
  },
};
