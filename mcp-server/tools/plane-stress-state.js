'use strict';

// Plane stress state at a point: stresses on a turned element, principal stresses, largest shear in plane and overall,
// von Mises and Tresca equivalent stresses, and their utilisation against an allowable the caller gives.
// Port of digitalmodel.structural.stress.plane_stress.plane_stress_state (digitalmodel #8360, aceengineer-website #649),
// with the engine's boundary checks. No code allowable is held.
const { RefusedInput } = require('./common');
const { ulp } = require('../numeric');
const { validate } = require('../validate');

const DIGITALMODEL_REVISION = '8a4db1c47dfc515dad0965274d57651b9335ff9b';

const REFERENCES = [
  "Lord, J.K., Richardson, A., Davison, S. and Dillard, D.A. Strength of Materials, Engineering LibreTexts (CC BY-NC-SA 4.0), "
    + "Chapter 12 'Stress Transformation': Sec. 12.2 Stress Transformation Equations, Sec. 12.3 Principal Stresses and Max/Min "
    + "Shear Stress, Sec. 12.4 Mohr's Circle, Sec. 12.5 Mohr's Circle in 3D and Absolute Maximum Shear Stress. "
    + 'https://eng.libretexts.org/Bookshelves/Mechanical_Engineering/Strength_of_Materials/12%3A_Stress_Transformation, '
    + 'retrieved 26 Dec 2026.',
];

const THICK_WALL_WARNING = 'Plane stress assumes the through-thickness stress is small: it does not hold for thick walls, '
  + 'where the radial stress must be included.';
const ISOTROPIC_WARNING = 'Equal in-plane normal stresses and no shear: every direction is principal; principal_angle_deg '
  + 'is reported as 0.';
const SAME_SIGN_WARNING = 'Both in-plane principal stresses have the same sign: the largest shear overall acts out of plane '
  + '(with the zero through-thickness stress) and exceeds the largest in-plane shear.';

const RAD_TO_DEG = 180.0 / Math.PI;
const DEG_TO_RAD = Math.PI / 180.0;
const MIN_EXPONENT = Math.log2(Number.MIN_VALUE);

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['sigma_x_mpa', 'sigma_y_mpa', 'tau_xy_mpa'],
  properties: {
    sigma_x_mpa: { type: 'number', minimum: -10000, maximum: 10000, description: 'Normal stress on x faces, tension positive [MPa]' },
    sigma_y_mpa: { type: 'number', minimum: -10000, maximum: 10000, description: 'Normal stress on y faces, tension positive [MPa]' },
    tau_xy_mpa: { type: 'number', minimum: -10000, maximum: 10000, description: 'In-plane shear stress [MPa]' },
    element_angle_deg: { type: 'number', minimum: -360, maximum: 360, description: 'Optional counter-clockwise turn of the element from x [deg]' },
    allowable_mpa: { type: 'number', exclusiveMinimum: 0, maximum: 10000, description: 'Optional allowable stress you supply [MPa]' },
  },
};

// digitalmodel VonMisesStressCalculator.calculate_from_principal_stresses.
function vonMisesFromPrincipal(s1, s2, s3) {
  return Math.sqrt(0.5 * ((s1 - s2) ** 2 + (s2 - s3) ** 2 + (s3 - s1) ** 2));
}

// Express a finite stress in units of the smallest binary64 number. Its spacing
// is a power of two, so dividing by that spacing gives the exact significand.
function stressUnits(value) {
  const spacing = ulp(value);
  const shift = Math.log2(spacing) - MIN_EXPONENT;
  return BigInt(value / spacing) << BigInt(shift);
}

// Exact determinant in squared stress units and a nonzero finite principal in MPa.
// Round the quotient once, as Python does for float(Fraction), even for subnormals.
function smallPrincipal(det, large) {
  if (det === 0n) return 0;
  const numerator = det < 0n ? -det : det;
  const denominator = stressUnits(Math.abs(large));
  // Keep the leading 53 bits, or all bits for a subnormal. Break ties to even.
  const bits = (numerator / denominator).toString(2).length;
  const shift = Math.max(0, bits - 53);
  const divisor = denominator << BigInt(shift);
  let significand = numerator / divisor;
  const twiceRemainder = 2n * (numerator % divisor);
  if (twiceRemainder > divisor || (twiceRemainder === divisor && significand % 2n === 1n)) {
    significand += 1n;
  }
  const magnitude = Number(significand) * 2 ** (MIN_EXPONENT + shift);
  return (det < 0n) !== (large < 0) ? -magnitude : magnitude;
}

// Finite JSON numbers only. The server reads plain numeric text such as "20" as its
// number before this runs (coerce.js); compute() itself refuses text. Stresses are
// within ±10000 MPa, optional turn within ±360 degrees and optional allowable in
// (0, 10000] MPa. Omit unused fields.
function compute(args) {
  const invalid = validate(inputSchema, args);
  if (invalid) throw new RefusedInput(invalid.replace(/^Input refused\. /, ''));
  const sx = args.sigma_x_mpa;
  const sy = args.sigma_y_mpa;
  const txy = args.tau_xy_mpa;
  const thetaDeg = args.element_angle_deg ?? null;
  const allow = args.allowable_mpa ?? null;

  const centre = 0.5 * (sx + sy);
  const halfDiff = 0.5 * (sx - sy);
  let radius = Math.hypot(halfDiff, txy);
  let s1 = centre + radius;
  let s2 = centre - radius;
  // Near cancellation use σ1 σ2 = σx σy − τxy². A tolerance on the
  // determinant itself would erase real loads on either side of zero.
  if (centre !== 0 && Math.abs(Math.abs(centre) - radius) <= 4 * ulp(radius)) {
    const det = stressUnits(sx) * stressUnits(sy) - stressUnits(txy) ** 2n;
    if (centre > 0) s2 = smallPrincipal(det, s1);
    else s1 = smallPrincipal(det, s2);
    if (det === 0n) radius = Math.abs(centre);
  }

  const warnings = [THICK_WALL_WARNING];
  let thetaP;
  if (radius === 0) {
    thetaP = 0.0;
    warnings.push(ISOTROPIC_WARNING);
  } else {
    thetaP = 0.5 * (Math.atan2(2.0 * txy, sx - sy) * RAD_TO_DEG);
  }

  let sxT = null;
  let syT = null;
  let tT = null;
  if (thetaDeg !== null) {
    const two = (2.0 * thetaDeg) * DEG_TO_RAD;
    const c2 = Math.cos(two);
    const s2t = Math.sin(two);
    sxT = centre + halfDiff * c2 + txy * s2t;
    syT = centre - halfDiff * c2 - txy * s2t;
    tT = -halfDiff * s2t + txy * c2;
  }

  const tresca = Math.max(Math.abs(s1 - s2), Math.abs(s1), Math.abs(s2));
  const maxShear = 0.5 * tresca;
  if (s1 * s2 > 0.0) warnings.push(SAME_SIGN_WARNING);
  const vonMises = vonMisesFromPrincipal(s1, s2, 0.0);

  const result = {
    sigma_x_mpa: sx,
    sigma_y_mpa: sy,
    tau_xy_mpa: txy,
    element_angle_deg: thetaDeg,
    sigma_x_turned_mpa: sxT,
    sigma_y_turned_mpa: syT,
    tau_turned_mpa: tT,
    mohr_centre_mpa: centre,
    mohr_radius_mpa: radius,
    sigma_1_mpa: s1,
    sigma_2_mpa: s2,
    principal_angle_deg: thetaP,
    max_in_plane_shear_mpa: radius,
    max_shear_overall_mpa: maxShear,
    von_mises_mpa: vonMises,
    tresca_mpa: tresca,
    allowable_mpa: allow,
    von_mises_utilisation: allow === null ? null : vonMises / allow,
    tresca_utilisation: allow === null ? null : tresca / allow,
  };
  if (!Object.values(result).filter(v => v !== null).every(Number.isFinite)) {
    throw new RefusedInput('The stress state falls outside the numeric range of this screen');
  }

  return {
    result,
    method: "Plane stress transformation and Mohr's circle (closed form). With c = (σx + σy)/2 and d = (σx - σy)/2, the element "
      + 'turned counter-clockwise by θ carries σx\' = c + d cos 2θ + τxy sin 2θ, σy\' = c - d cos 2θ - τxy sin 2θ and '
      + 'τx\'y\' = -d sin 2θ + τxy cos 2θ (Sec. 12.2). The principal stresses are σ1,2 = c ± R with R = √(d² + τxy²), the largest '
      + 'in-plane shear is R, and σ1 acts on the plane turned by θp = ½ atan2(2τxy, σx - σy) (Sec. 12.3, 12.4). With the third '
      + 'principal stress zero (Sec. 12.5), the largest shear overall is max(|σ1 - σ2|, |σ1|, |σ2|)/2. Digitalmodel also '
      + 'calculates Tresca as twice that shear and von Mises as √(½((σ1 - σ2)² + σ2² + σ1²)). Utilisation is the equivalent '
      + 'stress over the allowable the caller gives.',
    references: [...REFERENCES],
    citations: [{
      code_id: 'digitalmodel', publisher: 'digitalmodel', revision: DIGITALMODEL_REVISION,
      section: 'structural.stress.plane_stress.plane_stress_state',
      note: 'Lord et al., Chapter 12 covers transformation and shear. Digitalmodel adds the equivalent stresses. The caller supplies any allowable.',
    }],
    assumptions: [
      'Plane stress: the through-thickness normal and shear stresses are zero.',
      'Stresses are at one point; tension positive; θ and θp are counter-clockwise from the x-axis.',
      'The allowable stress, when given, comes from the caller with its source and safety factor.',
    ],
    validity_range: [
      'Linear transformation of a stress state; material behaviour does not enter.',
      'Thick walls, where the radial stress is not small, are outside plane stress.',
      'The result is a screen and approves no design. No pass or fail is given; utilisation is the ratio only.',
    ],
    warnings,
  };
}

const stressCheck = field => ({
  field, unit: 'MPa', low: -1000, high: 1000,
  basis: 'stresses in structural steel and aluminium, up to about 1000 MPa in magnitude',
  hint: 'A stress in pascals must be divided by 1e6 and in ksi multiplied by 6.895.',
});

const unitChecks = [stressCheck('sigma_x_mpa'), stressCheck('sigma_y_mpa'), stressCheck('tau_xy_mpa')];

// Invented inputs: check case 2 of aceengineer-website #649, σx 80, σy 20, τxy 40 MPa, with a 30° turn and a 250 MPa allowable.
const EXAMPLE = {
  sigma_x_mpa: 80,
  sigma_y_mpa: 20,
  tau_xy_mpa: 40,
  element_angle_deg: 30,
  allowable_mpa: 250,
};

module.exports = {
  name: 'plane_stress_state',
  title: "Plane stress state at a point (principal stresses, Mohr's circle)",
  description: "Principal stresses, max shear, von Mises and Tresca of a plane stress state (Mohr's circle). Allowable is your input; no verdict.",
  inputSchema,
  crossCheck: () => null,
  compute,
  unitChecks,
  portedFrom: ['digitalmodel.structural.stress.plane_stress.plane_stress_state'],
  source: 'mcp-server/tools/plane-stress-state.js',
  links: {},
  example: EXAMPLE,
  evidence: {
    checked_against: {
      check_kind: 'hand calculation only',
      comparator: 'The tool example by hand (stress transformation and Mohr\'s circle): sigma 80 and 20 MPa, tau 40 MPa give centre 50, '
        + 'radius sqrt(30^2 + 40^2) = 50, principals 100 and 0 at 0.5 atan2(80, 60) = 26.565 deg and von Mises 100 MPa; turned 30 deg, '
        + '50 + 30 cos 60 + 40 sin 60 = 99.641 MPa and -30 sin 60 + 40 cos 60 = -5.981 MPa. Pure shear and equal biaxial cases '
        + 'by hand too; parity with digitalmodel structural.stress.plane_stress. No published worked example is pinned.',
    },
    known_limits: [
      'Plane stress at one point: through-thickness stresses are taken as zero, so thick walls are outside it.',
      'Utilisation is the ratio to the caller\'s allowable only; no code check or pass or fail is made.',
    ],
  },
  catalog: {
    label: { text: 'plane stress principal stresses', intro: "find principal stresses and Mohr's circle at a point" },
    page: {
      summary: 'Principal stresses and their direction, the largest in-plane and overall shear, von Mises and Tresca equivalent '
        + 'stresses and the stresses on a turned element for a plane stress state at a point, with the utilisation against an '
        + 'allowable stress the caller supplies. Screen, no pass or fail.',
      basis: "plane stress transformation and Mohr's circle (Lord et al., Strength of Materials, Chapter 12), as implemented by digitalmodel",
      example: 'At a point in a steel plate, σx is 80 MPa, σy is 20 MPa and τxy is 40 MPa. What are the principal stresses, '
        + 'their direction, the largest shear and the von Mises stress, and the utilisation against 250 MPa?',
    },
  },
};
