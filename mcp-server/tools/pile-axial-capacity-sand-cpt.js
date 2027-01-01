'use strict';

// Driven pile axial capacity in siliceous sand from a CPT profile by the Unified CPT-based method
// (Lehane et al. 2020, Tables 4 and 5). Port of digitalmodel.geotechnical.pile_axial_cpt.unified_axial_capacity
// (digitalmodel#8823, part of #7316), with linear interpolation of qc and s_v on the refined shaft grid.
const { RefusedInput } = require('./common');

const D_CPT_M = 0.0357; // standard cone diameter, Table 4
const DELTA_F_DEG = 29.0; // constant-volume interface friction angle, Table 4
const MAX_POINTS = 400;
const SHAFT_GRID_INTERVALS = 4000;

const REFERENCES = [
  'Lehane et al. (2020), Unified CPT-based method, Proc. 4th ISFOG pp. 462-477, Table 4 (shaft) and Table 5 (base)',
  'PLR = tanh[0.3 (Di / dCPT)^0.5], dCPT = 35.7 mm; Are = 1 - PLR (Di / D)^2 (Table 4)',
  'tau_f = (ft/fc) [(qc / 44) Are^0.3 max(1, h / D)^-0.4 + (qc / 10) (qc / s_v)^-0.33 (dCPT / D)] tan 29 deg (Table 4)',
  'q_b0.1 = (0.12 + 0.38 Are) qp, qp the mean qc within 1.5 D of the tip (Table 5)',
];

const profile = (max, description) => ({
  type: 'array', minItems: 2, maxItems: MAX_POINTS, items: { type: 'number', minimum: 0, maximum: max }, description,
});

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['depth_m', 'qc_kpa', 'sigma_v_kpa', 'outer_diameter_m', 'inner_diameter_m', 'penetration_m'],
  properties: {
    depth_m: profile(300, 'From 0, increasing, to L + 1.5 D [m]'),
    qc_kpa: profile(200000, 'Cone qc per depth [kPa]'),
    sigma_v_kpa: profile(10000, "s'v per depth [kPa]"),
    outer_diameter_m: { type: 'number', exclusiveMinimum: 0, maximum: 3, description: 'No data above 3 m [m]' },
    inner_diameter_m: { type: 'number', minimum: 0, maximum: 3, description: '0 for closed-ended [m]' },
    penetration_m: { type: 'number', exclusiveMinimum: 0, maximum: 200, description: '[m]' },
    load_direction: { enum: ['compression', 'tension'], description: 'Default compression' },
    plug_length_ratio: { type: 'number', minimum: 0, maximum: 1, description: 'Measured PLR; default Table 4 [-]' },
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

// np.interp for xp strictly increasing, x within [xp[0], xp[n-1]] (values outside are held at the end values).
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

function effectiveAreaRatio(diameter, inner, givenPlr) {
  const plr = givenPlr === undefined ? Math.tanh(0.3 * Math.sqrt(inner / D_CPT_M)) : givenPlr;
  if (inner === 0.0) return [0.0, 1.0];
  return [plr, 1.0 - plr * (inner / diameter) ** 2];
}

function compute(a) {
  const depth = a.depth_m;
  const qc = a.qc_kpa;
  const sigmaV = a.sigma_v_kpa;
  const diameter = a.outer_diameter_m;
  const length = a.penetration_m;
  const direction = a.load_direction || 'compression';
  const [plr, are] = effectiveAreaRatio(diameter, a.inner_diameter_m, a.plug_length_ratio);
  const halfWindow = 1.5 * diameter;
  let bottom = length + halfWindow;
  const last = depth[depth.length - 1];
  if (last < bottom && !isClose(last, bottom, 1e-9)) {
    throw new RefusedInput(`depth_m: CPT ends at ${g(last)} m, above L + 1.5 D = ${g(bottom)} m. `
      + 'Extend the profile to 1.5 D below the tip or shorten the penetration');
  }
  bottom = Math.min(bottom, last);

  const tension = direction === 'tension';
  const shallow = length < halfWindow && !isClose(length, halfWindow, Number.EPSILON);
  if (shallow && !tension) {
    throw new RefusedInput('penetration_m must be at least 1.5 D in compression for the full base averaging window');
  }

  // Match digitalmodel's _shaft_grid. Retain layer boundaries and the h/D = 1 break in the friction law.
  const nodes = new Set(depth.filter(z => z < length));
  nodes.add(length);
  if (length > diameter) nodes.add(length - diameter);
  const step = length / SHAFT_GRID_INTERVALS;
  for (let i = 1; i < SHAFT_GRID_INTERVALS; i += 1) nodes.add(i * step);
  const shaftZ = [...nodes].sort((a, b) => a - b);
  const ratio = tension ? 0.75 : 1.0;
  const tanDelta = Math.tan((DELTA_F_DEG * Math.PI) / 180);
  const tau = shaftZ.map(z => {
    const q = interp(z, depth, qc);
    const s = interp(z, depth, sigmaV);
    const h = length - z;
    const sigmaRc = (q / 44.0) * are ** 0.3 * Math.max(1.0, h / diameter) ** -0.4;
    const dilation = (0.1 * q ** 0.67 * s ** 0.33 * D_CPT_M) / diameter;
    return ratio * (sigmaRc + dilation) * tanDelta;
  });
  const shaft = Math.PI * diameter * trapezoid(tau, shaftZ);

  const top = Math.max(0.0, length - halfWindow);
  const z = [top, ...depth.filter(d => d > top && d < bottom), bottom];
  const qpProfile = z.map(v => interp(v, depth, qc));
  const qp = trapezoid(qpProfile, z) / (bottom - top);
  const base = tension ? 0.0 : ((0.12 + 0.38 * are) * qp * Math.PI * diameter ** 2) / 4.0;
  const warnings = tension ? ['tension: no base resistance; pile and plug weight not added'] : [];
  if (shallow) warnings.push('qp is a partial mean from the mudline to L + 1.5 D. Do not use it for base resistance.');

  return {
    result: {
      load_direction: direction,
      shaft_kn: shaft,
      base_kn: base,
      total_kn: shaft + base,
      plug_length_ratio: plr,
      effective_area_ratio: are,
      qp_kpa: qp,
    },
    method: 'Unified CPT-based method (Lehane et al. 2020): shaft friction of Table 4 integrated by the trapezoidal '
      + 'rule on 4000 equal intervals plus CPT depths and h/D = 1, with linear interpolation of qc and s_v. '
      + 'ft/fc = 1.0 in compression and 0.75 in tension. Base resistance at 0.1 D of Table 5, '
      + 'q_b0.1 = (0.12 + 0.38 Are) qp requires mean qc over the full 1.5 D above and below the tip. '
      + 'Tension uses shaft resistance alone.',
    references: [...REFERENCES],
    citations: [{
      code_id: 'Lehane et al. (2020)', publisher: 'Proc. 4th International Symposium on Frontiers in Offshore Geotechnics',
      revision: '2020', section: 'Table 4 (shaft) and Table 5 (base), pp. 462-477',
      note: 'Equations as ported by digitalmodel geotechnical.pile_axial_cpt (#8098); database source S06.',
    }],
    assumptions: [
      'Clean siliceous sand, conventionally driven pile, set-up of about 2 weeks.',
      'qp is the mean qc within 1.5 D of the tip, the paper\'s rule for relatively homogeneous sand.',
    ],
    validity_range: [
      'Pile diameter up to 3 m: the database holds no data above it.',
      'Filtered qp for layered sand, ICP-05, UWA-05, Fugro-05 and NGI-05 are not established here.',
    ],
    warnings,
  };
}

// Synthetic uniform sand on a 1 m grid: qc 10 MPa, s_v = 10 z kPa, closed-ended 1 m pile driven 20 m.
const DEPTHS = Array.from({ length: 23 }, (_, i) => i);
const EXAMPLE = {
  depth_m: DEPTHS,
  qc_kpa: DEPTHS.map(() => 10000),
  sigma_v_kpa: DEPTHS.map(d => 10 * d),
  outer_diameter_m: 1,
  inner_diameter_m: 0,
  penetration_m: 20,
};

module.exports = {
  name: 'pile_axial_capacity_sand_cpt',
  listTitle: 'Unified CPT pile',
  title: 'Pile axial capacity in sand from a CPT (Unified method)',
  description: 'Driven pile shaft, base and total capacity in sand from a qc profile, Unified CPT method (Lehane 2020).',
  inputSchema,
  crossCheck,
  compute,
  portedFrom: ['digitalmodel.geotechnical.pile_axial_cpt.unified_axial_capacity'],
  source: 'mcp-server/tools/pile-axial-capacity-sand-cpt.js',
  links: {},
  example: EXAMPLE,
  evidence: {
    checked_against: {
      check_kind: 'independent code',
      comparator: 'digitalmodel geotechnical.pile_axial_cpt.unified_axial_capacity (main 20d7c463, every parity value), and a closed '
        + 'form for the tool example (closed-ended 1 m pile, 20 m in uniform sand, qc 10 MPa, s_v = 10 z kPa): Are = 1, the shaft '
        + 'integral of Lehane et al. (2020) Table 4 gives 3973.54 kN, and the base (0.12 + 0.38) x 10 000 x pi / 4 = 3926.99 kN '
        + '(Table 5); a 0.1 m grid agrees with the closed form within 1e-4.',
    },
    known_limits: [
      'No comparison with a measured pile load test is made: the check is of the equations, not of the method.',
      'qp is the mean qc within 1.5 D of the tip; the filtered qp for layered sand is not established, so layered sand near the tip is outside this check.',
      'Pile diameter up to 3 m: the paper database holds no data above it.',
      'Clean siliceous sand, conventionally driven pile with set-up of about 2 weeks; ICP-05, UWA-05, Fugro-05 and NGI-05 are not given for comparison here.',
    ],
  },
  catalog: {
    label: { text: 'pile capacity in sand from a CPT', intro: 'size a driven pile in sand from a cone profile' },
    page: {
      summary: 'Static axial capacity of a driven open- or closed-ended pile in siliceous sand from a CPT profile, '
        + 'by the Unified CPT-based method of Lehane et al. (2020): shaft friction of Table 4 and base resistance of '
        + 'Table 5, in compression or tension.',
      basis: 'Lehane et al. (2020) Tables 4 and 5, as ported by digitalmodel',
      example: 'A closed-ended pile of 1 m outside diameter (inner diameter 0 m) is driven 20 m into uniform sand with qc 10 MPa and a submerged unit weight '
        + 'of 10 kN/m3. What are its shaft, base and total compression capacity by the Unified CPT method?',
    },
  },
};
