'use strict';

// As-laid embedment of a pipeline on clay or sand from the penetration resistance Qv(z).
// Port of digitalmodel.geotechnical.pipe_embedment.static_embedment and touchdown_embedment
// (digitalmodel #7322). Same equations, the same bisection and the same method limits.
const { RefusedInput, EDITION_NOT_ESTABLISHED } = require('./common');
const { validate } = require('../validate');

const DIGITALMODEL_REVISION = '47218ac61c17934bf01ab934391e911e901b3879';
const NOT_ESTABLISHED = 'not established';
const SOIL_FIELDS = {
  undrained: ['su_mudline_kpa', 'su_gradient_kpa_per_m'],
  drained: ['friction_angle_deg'],
};

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['diameter_m', 'submerged_weight_kn_per_m', 'gamma_submerged_kn_per_m3', 'drainage'],
  properties: {
    diameter_m: { type: 'number', minimum: 0.05, maximum: 2, description: 'Outside, with coating [m]' },
    submerged_weight_kn_per_m: { type: 'number', exclusiveMinimum: 0, maximum: 50, description: 'Pipe, as laid [kN/m]' },
    gamma_submerged_kn_per_m3: { type: 'number', exclusiveMinimum: 0, maximum: 15, description: 'Soil [kN/m3]' },
    drainage: { enum: ['undrained', 'drained'], description: 'Clay or sand' },
    su_mudline_kpa: { type: 'number', exclusiveMinimum: 0, maximum: 200, description: 'Undrained only [kPa]' },
    su_gradient_kpa_per_m: { type: 'number', minimum: 0, maximum: 50, description: 'Undrained only [kPa/m]' },
    friction_angle_deg: { type: 'number', minimum: 15, maximum: 50, description: 'Drained only [deg]' },
    bending_stiffness_knm2: { type: 'number', exclusiveMinimum: 0, maximum: 1e7, description: 'Touchdown, EI [kN·m2]' },
    lay_tension_kn: { type: 'number', exclusiveMinimum: 0, maximum: 1e5, description: 'Touchdown, T0 [kN]' },
  },
};

function crossCheck(args) {
  const needed = SOIL_FIELDS[args.drainage];
  const other = SOIL_FIELDS[args.drainage === 'undrained' ? 'drained' : 'undrained'];
  const missing = needed.filter(f => !(f in args));
  if (missing.length) return `${args.drainage} embedment needs ${needed.join(' and ')}; ${missing.join(' and ')} not given`;
  const extra = other.filter(f => f in args);
  if (extra.length) return `${extra.join(' and ')} is not used for ${args.drainage} embedment; remove it or change drainage`;
  if (('bending_stiffness_knm2' in args) !== ('lay_tension_kn' in args)) {
    return 'the touchdown embedment needs both bending_stiffness_knm2 and lay_tension_kn; give both or neither';
  }
  return null;
}

// pipe_embedment.contact_width_m: the chord at the seabed, D once z >= D/2.
function contactWidth(d, z) {
  return z >= d / 2 ? d : 2 * Math.sqrt(d * z - z * z);
}

// pipe_embedment.penetrated_area_m2: circular segment, then D per metre below D/2.
function penetratedArea(d, z) {
  if (z >= d / 2) return (Math.PI * d * d) / 8 + d * (z - d / 2);
  const b = contactWidth(d, z);
  const theta = Math.asin(b / d);
  return (theta * d * d) / 4 - ((b * d) / 4) * Math.cos(theta);
}

// pipe_embedment.undrained_penetration_resistance_kn_per_m, su at the pipe invert.
function undrainedResistance(d, z, su, gamma) {
  const bearing = Math.min(6 * (z / d) ** 0.25, 3.4 * ((10 * z) / d) ** 0.5);
  const buoyancy = (1.5 * gamma * penetratedArea(d, z)) / (d * su);
  return (bearing + buoyancy) * d * su;
}

// pipe_embedment.drained_penetration_resistance_kn_per_m, Vesic N_gamma.
function drainedResistance(d, z, gamma, phiDeg) {
  const phi = (phiDeg * Math.PI) / 180;
  const nq = Math.exp(Math.PI * Math.tan(phi)) * Math.tan(Math.PI / 4 + phi / 2) ** 2;
  const nGamma = 2 * (nq + 1) * Math.tan(phi);
  const b = contactWidth(d, z);
  const wedge = Math.PI / 4 + phi / 2;
  const z0 = z < (d / 2) * (1 - Math.cos(wedge)) ? 0 : z - d / 2 + (d / 2 / Math.sin(wedge) - b / 2) * Math.tan(wedge);
  if (b === 0) return 0;
  const dq = 1 + 1.2 * (z0 / b) * Math.tan(phi) * (1 - Math.sin(phi)) ** 2;
  return 0.5 * gamma * nGamma * b * b + z0 * gamma * nq * dq * b;
}

function resistance(args) {
  const d = args.diameter_m;
  const g = args.gamma_submerged_kn_per_m3;
  if (args.drainage === 'undrained') {
    return { qv: z => undrainedResistance(d, z, args.su_mudline_kpa + args.su_gradient_kpa_per_m * z, g), zMax: d / 2 };
  }
  return { qv: z => drainedResistance(d, z, g, args.friction_angle_deg), zMax: d };
}

// Bisection as in digitalmodel: 200 halvings at most, stopping at a bracket of 1e-12 D.
function bisect(lo, hi, below, d) {
  for (let i = 0; i < 200; i += 1) {
    const mid = 0.5 * (lo + hi);
    if (below(mid)) lo = mid;
    else hi = mid;
    if (hi - lo <= 1e-12 * d) break;
  }
  return 0.5 * (lo + hi);
}

const g4 = v => String(Number(v.toPrecision(4)));

// pipe_embedment.static_embedment.
function staticEmbedment(args) {
  const d = args.diameter_m;
  const w = args.submerged_weight_kn_per_m;
  const { qv, zMax } = resistance(args);
  const qMax = qv(zMax);
  if (qMax < w) {
    throw new RefusedInput(`embedment ${NOT_ESTABLISHED}: submerged_weight_kn_per_m ${w} kN/m exceeds the resistance ${g4(qMax)} kN/m `
      + `at the method limit z = ${zMax} m (D/2 undrained, D drained)`);
  }
  const z = bisect(0, zMax, mid => qv(mid) < w, d);
  return { z, q: qv(z) };
}

// pipe_embedment.minimum_lay_tension_kn: lowest T0 for the lay-factor form, (3 sqrt(EI) W)^(2/3).
const minimumLayTension = (ei, w) => (3 * Math.sqrt(ei) * w) ** (2 / 3);

// pipe_embedment._lay_factor_form: 0.6 + 0.4 (EI k / T0^2)^0.25, before the k_lay >= 1 limit.
const layFactorForm = (ei, k, t0) => 0.6 + 0.4 * ((ei * k) / (t0 * t0)) ** 0.25;

// pipe_embedment.touchdown_embedment (digitalmodel #7981): Qv(z) = k_lay(z) W with k = Qv(z)/z, from the static
// penetration up. The secant stiffness Qv/z, and so the form, usually falls with z (it can rise on clay with a high
// strength gradient). The form is refused only when it is below 1 at the static embedment; deeper, the search uses
// max(1, form). Above the static embedment Qv > W, so where the form is below 1 the search goes deeper: the floor
// never sets the result, and the root has k_lay = Qv/W > 1.
// Accepted domain: arguments that pass validate(inputSchema) (checked in compute): finite JSON numbers within the
// schema bounds, EI and T0 both given, staticZ the static embedment in (0, zMax].
function touchdownEmbedment(args, staticZ) {
  const d = args.diameter_m;
  const w = args.submerged_weight_kn_per_m;
  const ei = args.bending_stiffness_knm2;
  const t0 = args.lay_tension_kn;
  const { qv, zMax } = resistance(args);
  const tMin = minimumLayTension(ei, w);
  if (t0 <= tMin) throw new RefusedInput(`lay_tension_kn ${t0} kN is not above the minimum ${g4(tMin)} kN for the lay-factor form`);
  const kStatic = layFactorForm(ei, qv(staticZ) / staticZ, t0);
  if (kStatic < 1) {
    throw new RefusedInput(`lay factor ${NOT_ESTABLISHED}: with these lay_tension_kn and bending_stiffness_knm2 the form gives `
      + `${g4(kStatic)} < 1 at the static embedment z = ${String(Number(staticZ.toPrecision(6)))} m`);
  }
  const kLay = z => Math.max(1, layFactorForm(ei, qv(z) / z, t0));
  if (qv(zMax) < kLay(zMax) * w) {
    throw new RefusedInput(`as-laid embedment ${NOT_ESTABLISHED}: k_lay times submerged_weight_kn_per_m exceeds the resistance at the method limit `
      + `z = ${zMax} m; a higher lay_tension_kn lowers k_lay`);
  }
  const z = bisect(staticZ, zMax, mid => qv(mid) < kLay(mid) * w, d);
  const q = qv(z);
  return { z, q, layFactor: q / w, tMin };
}

// Accepted domain: a JSON object that passes validate(inputSchema), the check the server runs first; it is repeated
// here for a direct caller. JSON carries no NaN, infinity, NumPy, datetime, timedelta, complex or masked values; the
// schema refuses booleans, null, text (dates, times and "NaN" included), objects and lists in every field, and
// crossCheck refuses a missing or foreign soil field and a lone EI or T0.
function compute(args) {
  const invalid = validate(inputSchema, args);
  if (invalid) throw new RefusedInput(invalid.replace(/^Input refused\. /, ''));
  const problem = crossCheck(args);
  if (problem) throw new RefusedInput(problem);
  const d = args.diameter_m;
  const touchdown = 'lay_tension_kn' in args;
  const s = staticEmbedment(args);
  const t = touchdown ? touchdownEmbedment(args, s.z) : null;
  const result = {
    static_embedment_m: s.z,
    static_z_over_d: s.z / d,
    static_resistance_kn_per_m: s.q,
    as_laid_embedment_m: t ? t.z : null,
    as_laid_z_over_d: t ? t.z / d : null,
    as_laid_resistance_kn_per_m: t ? t.q : null,
    lay_factor: t ? t.layFactor : null,
    minimum_lay_tension_kn: t ? t.tMin : null,
  };
  const numbers = Object.values(result).filter(v => v !== null);
  if (!numbers.every(Number.isFinite)) throw new RefusedInput('The embedment falls outside the numeric range of this screen');

  const undrained = args.drainage === 'undrained';
  return {
    result,
    method: (undrained
      ? 'Undrained: Qv = [min(6 (z/D)^0.25, 3.4 (10 z/D)^0.5) + 1.5 γ\' Abm / (D su)] D su, su = su_mudline + gradient z at the invert. '
      : 'Drained: Qv = 0.5 γ\' Nγ B² + z0 γ\' Nq dq B, Nq = exp(π tan φ) tan²(45° + φ/2), Vesic Nγ = 2 (Nq + 1) tan φ, '
        + 'dq = 1 + 1.2 (z0/B) tan φ (1 - sin φ)², z0 below the active Rankine wedge. ')
      + 'The static embedment is the z where Qv(z) equals the submerged weight W, by bisection. '
      + (touchdown ? 'As laid: Qv(z) = k_lay W with k_lay = 0.6 + 0.4 (EI k / T0²)^0.25, k = Qv(z)/z, valid for T0 > (3 √EI W)^(2/3).' : ''),
    references: [
      'DNV-RP-F114 (Pipe-soil interaction for submarine pipelines), penetration resistance and touchdown lay factor, '
        + 'equations as implemented in groundhog 0.15.0 pipelinescables.stability.penetration and read by digitalmodel',
    ],
    citations: [{
      code_id: 'dnv-rp-f114', publisher: 'DNV', revision: null, section: null,
      note: 'Cited by digitalmodel without an edition or clause; the clause locator is not established.',
    }, {
      code_id: 'digitalmodel', publisher: 'digitalmodel', revision: DIGITALMODEL_REVISION,
      section: touchdown ? 'geotechnical.pipe_embedment.touchdown_embedment' : 'geotechnical.pipe_embedment.static_embedment',
      note: 'Agreement with groundhog is a second implementation of the same equations, not an independent validation.',
    }],
    assumptions: [
      undrained ? 'Clay strength increases linearly with depth from the mudline value; su is taken at the pipe invert.'
        : 'Uniform sand with one friction angle; the contact width is the chord at the seabed, D once z >= D/2.',
      touchdown ? 'Touchdown load concentration is included through the lay factor; dynamic lay effects (vessel motion, cyclic remoulding) are excluded.'
        : 'Quasi-static: touchdown load concentration and dynamic lay effects are excluded; both increase the as-laid embedment.',
    ],
    validity_range: [
      'Undrained form to z <= D/2 and drained form to z <= D. A weight that needs a deeper embedment is refused as not established.',
      'The lay-factor form applies above the minimum lay tension and for k_lay >= 1 at the static embedment; outside it the result is refused.',
      'The result is a screen and approves no design. No pass or fail is given; the edition and clause of DNV-RP-F114 are not established.',
    ],
    warnings: [],
  };
}

const unitChecks = [
  {
    field: 'diameter_m', unit: 'm', low: 0.1, high: 1.6,
    basis: 'pipeline outside diameters of about 4 to 60 inches (0.1 to 1.5 m) with coating',
    hint: 'A diameter in millimetres must be divided by 1000 and in inches multiplied by 0.0254.',
  },
];

// Invented inputs: the soft-clay case of digitalmodel test test_pipe_touchdown_7322.py.
const EXAMPLE = {
  diameter_m: 0.5,
  submerged_weight_kn_per_m: 2,
  gamma_submerged_kn_per_m3: 6,
  drainage: 'undrained',
  su_mudline_kpa: 1,
  su_gradient_kpa_per_m: 1.5,
  bending_stiffness_knm2: 30000,
  lay_tension_kn: 200,
};

module.exports = {
  name: 'pipe_embedment',
  title: 'Pipeline as-laid embedment on clay or sand',
  description: 'Pipeline embedment (m) on clay or sand from DNV-RP-F114 penetration resistance; optional touchdown lay factor. Screen, no verdict.',
  inputSchema,
  crossCheck,
  compute,
  unitChecks,
  portedFrom: ['digitalmodel.geotechnical.pipe_embedment.static_embedment', 'digitalmodel.geotechnical.pipe_embedment.touchdown_embedment'],
  source: 'mcp-server/tools/pipe-embedment.js',
  links: {},
  // Issue #374: digitalmodel cites DNV-RP-F114 without an edition or clause.
  editionBasis: EDITION_NOT_ESTABLISHED,
  example: EXAMPLE,
  evidence: {
    checked_against: {
      check_kind: 'independent code',
      comparator: 'groundhog 0.15.0 (pipelinescables.stability.penetration) with SciPy brentq roots, in the digitalmodel '
        + 'pipe embedment and touchdown tests for issue #7322: soft clay D 0.5 m, W 2 kN/m, su 1 + 1.5 z kPa, '
        + '6 kN/m3, static z = 0.0567327 m; with EI 30,000 kN m2 and T0 200 kN, as-laid z = 0.1223949 m, k_lay = 1.416478; drained sand '
        + 'D 0.5 m, W 15 kN/m, phi 35 deg, z = 0.0334720 m. The minimum lay tension (3 x sqrt(30000) x 2)^(2/3) = 102.599 kN is a hand check. '
        + 'groundhog is a second implementation of the same equations, not a validation against tests.',
    },
    known_limits: [
      'Static and touchdown embedment only: vessel motion and cyclic remoulding during lay increase the embedment above this result.',
      'su is taken at the pipe invert with a linear profile: a stiff crust or layered seabed is not modelled.',
      'Undrained form to z <= D/2 and drained form to z <= D; a deeper embedment is refused, not computed.',
      'The edition and clause of DNV-RP-F114 are not established, and no model or field test is compared.',
    ],
  },
  catalog: {
    label: { text: 'pipe embedment', intro: 'estimate the as-laid embedment of a pipeline' },
    page: {
      summary: 'Static and as-laid embedment of a pipeline on undrained clay (strength rising with depth) or drained sand, '
        + 'where the penetration resistance equals the submerged weight, with the touchdown lay factor when the bending stiffness '
        + 'and lay tension are given. Screen, no pass or fail.',
      basis: 'DNV-RP-F114 penetration resistance forms as implemented by digitalmodel (edition and clause not established)',
      example: 'A 0.5 m pipeline weighing 2 kN/m submerged is laid with 200 kN tension (EI 30,000 kN·m²) on soft clay with 1 kPa '
        + 'at the mudline rising 1.5 kPa/m (6 kN/m³). What are the static and as-laid embedments?',
    },
  },
};
