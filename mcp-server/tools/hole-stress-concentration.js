'use strict';

// Elastic stress concentration at a circular or elliptical hole in an infinite plate under remote uniaxial stress.
// Port of digitalmodel.structural.stress.hole_stress_concentration.hole_stress_concentration (digitalmodel #7641):
// the same edge-stress expression, the same 3600-cell grid and golden-section refinement, and the same refusals;
// the Heywood finite-width Kt for a circle from digitalmodel #7691.
const { RefusedInput } = require('./common');
const { atLeast, atMost } = require('../limits');
const { validate } = require('../validate');

const DIGITALMODEL_REVISION = 'ae027c439826e8e6f9d1b6ac1b45928f73906243';
const FINITE_WIDTH_RATIO_LIMIT = 5;
const ELLIPSE_LIMIT = 'This tool does not calculate the finite-width correction for elliptical holes. A separate analysis is required for that correction.';
// Upper d/W of the stated ~2 % agreement of the Heywood fit with Howland (HK PolyU AAE Virtual Lab).
const HEYWOOD_ACCURACY_LIMIT_D_OVER_W = 0.7;
const GRID_CELLS = 3600;
const GOLDEN_ITERATIONS = 100;
const INV_PHI = (Math.sqrt(5) - 1) / 2;

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['shape', 'semi_axis_a_mm', 'load_angle_deg', 'remote_stress_mpa'],
  properties: {
    shape: { enum: ['circle', 'ellipse'], description: 'Hole shape' },
    semi_axis_a_mm: { type: 'number', exclusiveMinimum: 0, maximum: 10000, title: 'x or radius [mm]', description: 'Semi-axis along x; the radius of a circle [mm]' },
    semi_axis_b_mm: { type: 'number', exclusiveMinimum: 0, maximum: 10000, title: 'Ellipse y [mm]', description: 'Semi-axis along y; ellipse only [mm]' },
    load_angle_deg: { type: 'number', minimum: 0, maximum: 180, title: 'Load from a [deg]', description: 'From the a-axis to the load; 90 = load normal to a [deg]' },
    remote_stress_mpa: { type: 'number', minimum: -10000, maximum: 10000, title: 'Uniaxial, + tension [MPa]', description: 'Remote uniaxial stress, tension positive [MPa]' },
    plate_width_mm: { type: 'number', exclusiveMinimum: 0, maximum: 1e6, title: 'Across load. Heywood for circle, warn below 5 ellipse widths [mm]', description: 'Plate width across the load: a circle gets the Heywood finite-width Kt, an ellipse a warning under 5 hole widths [mm]' },
  },
};

function crossCheck(args) {
  if (args.shape === 'ellipse' && !('semi_axis_b_mm' in args)) return 'an ellipse needs semi_axis_b_mm';
  if (args.shape === 'circle' && 'semi_axis_b_mm' in args && args.semi_axis_b_mm !== args.semi_axis_a_mm) {
    return 'a circle takes one radius: semi_axis_b_mm must be omitted or equal to semi_axis_a_mm';
  }
  return null;
}

// hole_stress_concentration.tangential_stress_ratio: sigma_t / S at the eccentric angle t.
function tangentialStressRatio(t, a, b, beta) {
  const m = (a - b) / (a + b);
  const num = 1 - m * m + 2 * m * Math.cos(2 * beta) - 2 * Math.cos(2 * (t - beta));
  const den = 1 + m * m - 2 * m * Math.cos(2 * t);
  return num / den;
}

// hole_stress_concentration._extreme: [t, f(t)] maximising sign * f over t in [0, pi).
function extreme(f, sign) {
  const h = Math.PI / GRID_CELLS;
  let bestI = 0;
  let bestV = sign * f(0);
  for (let i = 1; i < GRID_CELLS; i += 1) {
    const v = sign * f(i * h);
    if (v > bestV) { bestI = i; bestV = v; }
  }
  let lo = (bestI - 1) * h;
  let hi = (bestI + 1) * h;
  let x1 = hi - INV_PHI * (hi - lo);
  let x2 = lo + INV_PHI * (hi - lo);
  let f1 = sign * f(x1);
  let f2 = sign * f(x2);
  for (let k = 0; k < GOLDEN_ITERATIONS; k += 1) {
    if (f1 >= f2) {
      hi = x2; x2 = x1; f2 = f1;
      x1 = hi - INV_PHI * (hi - lo);
      f1 = sign * f(x1);
    } else {
      lo = x1; x1 = x2; f1 = f2;
      x2 = lo + INV_PHI * (hi - lo);
      f2 = sign * f(x2);
    }
  }
  let [tRef, vRef] = f1 >= f2 ? [x1, f1] : [x2, f2];
  // Keep the grid point when the refinement gains nothing beyond rounding (symmetric load cases).
  if (vRef <= bestV + 1e-14 * Math.max(1, Math.abs(bestV))) { tRef = bestI * h; vRef = bestV; }
  // Python's % takes the sign of the divisor; tRef can be just below 0 when the best cell is the first.
  const t = ((tRef % Math.PI) + Math.PI) % Math.PI;
  return [t, sign * vRef];
}

// hole_stress_concentration.heywood_finite_width_kt: [Kt on the gross stress, Kt,net], d/W in (0, 1).
function heywoodFiniteWidthKt(q) {
  const ktNet = 2 + (1 - q) ** 3;
  return [ktNet / (1 - q), ktNet];
}

const g3 = v => String(Number(v.toPrecision(3)));
const g6 = v => String(Number(v.toPrecision(6)));
const degrees = r => (r * 180) / Math.PI;

// Direct calls take finite JSON numbers only, with the ranges and shape constraints of tools/call.
// tools/call reads a plain-number text as that number first (coerce.js, #925); compute does not.
// An optional plate width must leave a positive net section.
function compute(args) {
  const problem = validate(inputSchema, args) || crossCheck(args);
  if (problem) throw new RefusedInput(problem);
  const a = args.semi_axis_a_mm;
  const b = args.shape === 'circle' ? a : args.semi_axis_b_mm;
  const stress = args.remote_stress_mpa;
  const beta = (args.load_angle_deg * Math.PI) / 180;
  const ratio = t => tangentialStressRatio(t, a, b, beta);

  const [tMax, kt] = extreme(ratio, 1);
  const [, ktMin] = extreme(ratio, -1);
  const holeWidth = args.shape === 'circle' ? 2 * a
    : 2 * Math.sqrt((a * Math.sin(beta)) ** 2 + (b * Math.cos(beta)) ** 2);

  const warnings = [];
  let widthRatio = null;
  let ktFw = null;
  let ktNetFw = null;
  let peakFw = null;
  if ('plate_width_mm' in args) {
    const width = args.plate_width_mm;
    // Projection roundoff must not turn a zero ligament into a load-bearing section.
    if (width - holeWidth <= 4 * Number.EPSILON * width) {
      throw new RefusedInput(`plate_width_mm (${g6(width)}) must exceed the hole width across the load (${g6(holeWidth)} mm)`);
    }
    widthRatio = width / holeWidth;
    if (args.shape === 'circle') {
      const dOverW = holeWidth / width;
      [ktFw, ktNetFw] = heywoodFiniteWidthKt(dOverW);
      peakFw = ktFw * stress;
      if (!atLeast(widthRatio, FINITE_WIDTH_RATIO_LIMIT)) {
        warnings.push(`Plate width is ${g3(widthRatio)} hole widths across the load (under ${FINITE_WIDTH_RATIO_LIMIT}): `
          + 'kt is the infinite-plate value; the Heywood finite-width value is kt_finite_width.');
      }
      if (!atMost(dOverW, HEYWOOD_ACCURACY_LIMIT_D_OVER_W)) {
        warnings.push(`d/W is ${dOverW}, above ${HEYWOOD_ACCURACY_LIMIT_D_OVER_W}: the Heywood `
          + "finite-width fit's stated agreement with Howland (about 2 %) does not cover it.");
      }
    } else if (!atLeast(widthRatio, FINITE_WIDTH_RATIO_LIMIT)) {
      warnings.push(`Plate width is ${g3(widthRatio)} hole widths across the load (under ${FINITE_WIDTH_RATIO_LIMIT}). `
        + `The infinite-plate assumption does not hold. ${ELLIPSE_LIMIT}`);
    }
  }

  const x = a * Math.cos(tMax);
  const y = b * Math.sin(tMax);
  const sHi = kt * stress;
  const sLo = ktMin * stress;
  const result = {
    kt,
    kt_min: ktMin,
    peak_stress_mpa: sHi,
    max_tensile_stress_mpa: Math.max(sHi, sLo),
    max_compressive_stress_mpa: Math.min(sHi, sLo),
    peak_eccentric_angle_deg: degrees(tMax),
    peak_point_x_mm: x,
    peak_point_y_mm: y,
    peak_polar_angle_deg: degrees(Math.atan2(y, x)),
    hole_width_across_load_mm: holeWidth,
    width_ratio: widthRatio,
    kt_finite_width: ktFw,
    kt_net_finite_width: ktNetFw,
    peak_stress_finite_width_mpa: peakFw,
  };
  if (!Object.values(result).filter(v => v !== null).every(Number.isFinite)) {
    throw new RefusedInput('The stress concentration falls outside the numeric range of this screen');
  }

  return {
    result,
    method: 'Tangential edge stress of a traction-free elliptical hole (semi-axes a along x, b along y) in an infinite '
      + 'linear-elastic plate under remote uniaxial stress S at angle β from the a-axis, with the edge point (a cos t, b sin t) '
      + 'and m = (a - b)/(a + b): σt/S = (1 - m² + 2m cos 2β - 2 cos 2(t - β)) / (1 + m² - 2m cos 2t) (Inglis 1913, '
      + 'conformal-mapping form). Kt is the largest σt/S over the edge, found on a 3600-cell grid with golden-section '
      + 'refinement, referred to the remote (gross) stress. Limits: Kt = 1 + 2a/b for β = 90°; Kt = 3 for a circle (Kirsch 1898). '
      + 'For a circle of diameter d in a plate of width W, the Heywood (1952) fit Kt,net = 2 + (1 - d/W)³ on the net-section '
      + 'stress and kt_finite_width = Kt,net / (1 - d/W) on the remote stress are given beside the infinite-plate kt.',
    references: [
      'Inglis, C.E. (1913). Stresses in a plate due to the presence of cracks and sharp corners. '
        + 'Transactions of the Institution of Naval Architects 55, 219-241.',
      'Kirsch, G. (1898). Die Theorie der Elastizitaet und die Beduerfnisse der Festigkeitslehre. '
        + 'Zeitschrift des Vereines deutscher Ingenieure 42, 797-807.',
      'Heywood, R.B. (1952). Designing by Photoelasticity. Finite-width fit Kt,net = 2 + (1 - d/W)^3, as given by the '
        + "Hong Kong Polytechnic University AAE Virtual Lab page 'Stress concentration' (section 'Why the edge works hardest', "
        + 'item 3), https://www.polyu.edu.hk/aae/AAEVirtualLab/modules/fatigue-crack-growth/stress-concentration.html, retrieved 25 Dec 2026.',
    ],
    citations: [{
      code_id: 'digitalmodel', publisher: 'digitalmodel', revision: DIGITALMODEL_REVISION,
      section: 'structural.stress.hole_stress_concentration.hole_stress_concentration',
      note: 'Closed forms of Inglis (1913) and Kirsch (1898) and the Heywood (1952) finite-width fit; no design code is cited. '
        + 'Equation numbers in the papers are not established; Heywood and Howland were not read from the source.',
    }],
    assumptions: [
      'Infinite, isotropic, linear-elastic plate; the hole edge is traction-free; plane stress.',
      'One remote in-plane uniaxial stress; a biaxial or shear state needs superposition by the caller.',
      'kt and kt_finite_width are referred to the remote gross stress; kt_net_finite_width to the net-section stress.',
      'kt_finite_width is for a central circular hole in a strip loaded along its length.',
    ],
    validity_range: [
      `${ELLIPSE_LIMIT} The tool warns when the plate spans fewer than 5 hole widths across the load.`,
      'The Heywood fit is stated to agree with Howland within about 2 % up to d/W = 0.7; above 0.7 it is warned. '
        + 'The comparison with Howland values is not established here.',
      'Elastic only: local yielding at the edge, notch sensitivity for fatigue and holes near other holes or edges are excluded.',
      'The result is a screen and approves no design. No pass or fail is given.',
    ],
    warnings,
  };
}

const unitChecks = [
  {
    field: 'remote_stress_mpa', unit: 'MPa', low: -1000, high: 1000,
    basis: 'remote stresses in structural steel and aluminium plate, up to about 1000 MPa',
    hint: 'A stress in pascals must be divided by 1e6 and in ksi multiplied by 6.895.',
  },
];

// Invented inputs: the a/b = 2 golden case of digitalmodel test test_hole_stress_concentration.py.
const EXAMPLE = {
  shape: 'ellipse',
  semi_axis_a_mm: 20,
  semi_axis_b_mm: 10,
  load_angle_deg: 90,
  remote_stress_mpa: 100,
  plate_width_mm: 400,
};

module.exports = {
  name: 'hole_stress_concentration',
  title: 'Stress concentration at a circular or elliptical hole',
  description: 'Elastic Kt and peak edge stress at a circular or elliptical hole in an infinite plate (Inglis 1913, Kirsch 1898). Screen, no verdict.',
  inputSchema,
  crossCheck,
  compute,
  unitChecks,
  portedFrom: ['digitalmodel.structural.stress.hole_stress_concentration.hole_stress_concentration'],
  source: 'mcp-server/tools/hole-stress-concentration.js',
  links: {},
  example: EXAMPLE,
  evidence: {
    checked_against: {
      check_kind: 'hand calculation only',
      comparator: 'Hand evaluation of published closed forms in the review basis of the golden case: Kirsch (1898) circle Kt = 3 '
        + 'and minimum -1; Inglis (1913) Kt = 1 + 2a/b, 5 at a/b = 2 and 2 at a/b = 0.5; the Heywood (1952) fit at d/W = 0.5, '
        + 'Kt,net 2.125 and Kt 4.25 (digitalmodel #7691). Equation numbers in the papers are not established; Heywood and Howland were '
        + 'not read from the source.',
    },
    known_limits: [
      'An elliptical hole gets no finite-width increase: in a plate under about 5 hole widths across the load the true Kt is higher than this result.',
      'The Heywood fit is stated to agree with Howland within about 2 % up to d/W = 0.7; above 0.7 the error is not established.',
      'Elastic and uniaxial only: local yielding, fatigue notch sensitivity, biaxial or shear stress and holes near other holes or edges are not covered.',
    ],
  },
  catalog: {
    label: { text: 'hole stress concentration', intro: 'find the stress concentration at a hole in a plate' },
    page: {
      summary: 'Elastic stress concentration factor and peak edge stress of a circular or elliptical hole in an infinite plate '
        + 'under a remote uniaxial stress at any angle, with the location of the peak, the Heywood finite-width Kt for a circle '
        + 'and a warning when a plate with an elliptical hole is under five hole widths wide. Screen, no pass or fail.',
      basis: 'Inglis (1913) elliptical hole and Kirsch (1898) circular hole closed forms, as implemented by digitalmodel',
      example: 'A plate 400 mm wide carries 100 MPa remote tension across an elliptical hole with semi-axes 20 mm and 10 mm, '
        + 'the long axis at 90 degrees to the load. What are Kt and the peak stress at the hole edge?',
    },
  },
};
