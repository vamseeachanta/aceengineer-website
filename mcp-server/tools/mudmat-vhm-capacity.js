'use strict';

// Mudmat bearing and sliding utilisations under V, H and moments about both axes, with su increasing with depth,
// skirt side resistance and caller resistance factors.
// Port of digitalmodel.geotechnical.mudmat_vhm.evaluate_case (#7319), which calls mudmat_vhm._capacity:
// uniform soil through mudmat.mudmat_bearing_capacity (Brinch Hansen 1970), su increasing with depth through
// mudmat_linear_su.undrained_capacity_linear_su (API RP 2GEO form). Same equations, branches and refusals.
// Torsion (undrained only): mudmat_torsion.horizontal_torsion_sliding (Dunne 2016, Sec. 3.1, Eqs. (1)-(5)) on
// B' x L' with su at base level, as mudmat_vhm._evaluate_unfactored calls it.
// The live mudmat_bearing_capacity keeps its one-axis arguments and golden cases; this sibling takes the two-way shape.
const { RefusedInput, EDITION_NOT_ESTABLISHED } = require('./common');
const { atMost, exceeds } = require('../limits');

const DIGITALMODEL_REVISION = '401dbf07ca1da1278faf33780155c673a8ab124d';
// Held at the digitalmodel defaults, not inputs of this tool (tool-list size): K_ru 4 (full contact), roughness 0.67,
// c' 0 and delta = phi. Every result states them.
const SKIRT_REACTION_COEFFICIENT = 4;
const ROUGHNESS = 0.67;
const radians = degrees => (degrees * Math.PI) / 180;

// Drainage follows the strength given: undrained_shear_strength_kpa (clay) or friction_angle_deg (sand), exactly one.
const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['width_b_m', 'length_l_m', 'embedment_depth_m', 'vertical_load_kn'],
  properties: {
    width_b_m: { type: 'number', minimum: 0.1, description: '[m]' },
    length_l_m: { type: 'number', minimum: 0.1, description: '[m]' },
    embedment_depth_m: { type: 'number', description: '[m]' },
    vertical_load_kn: { type: 'number', exclusiveMinimum: 0, description: '[kN]' },
    horizontal_load_kn: { type: 'number', description: '[kN]' },
    moment_knm: { type: 'number', description: '[kNm]' },
    moment_other_axis_knm: { type: 'number', description: '[kNm]' },
    torsion_knm: { type: 'number', description: '[kNm]' },
    submerged_unit_weight_kn_m3: { type: 'number', description: '[kN/m3]' },
    undrained_shear_strength_kpa: { type: 'number', minimum: 0.1, description: '[kPa]' },
    su_gradient_kpa_per_m: { type: 'number', exclusiveMinimum: 0, description: '[kPa/m]' },
    friction_angle_deg: { type: 'number', minimum: 1, maximum: 45, description: '[deg]' },
    skirt_side_resistance: { type: 'boolean' },
    resistance_factors: {
      type: 'object',
      additionalProperties: false,
      required: ['bearing', 'sliding', 'source'],
      properties: {
        bearing: { type: 'number', minimum: 1, description: '[-]' },
        sliding: { type: 'number', minimum: 1, description: '[-]' },
        source: { type: 'string' },
      },
    },
  },
};

const given = (args, keys) => keys.filter(key => args[key] !== undefined);

// The su gradient form takes undrained_shear_strength_kpa as the mudline value (digitalmodel su_mudline_kpa).
const linearForm = args => args.su_gradient_kpa_per_m !== undefined;

// Lower bounds kept out of the listed schema (tool-list size) and checked here.
const AT_LEAST = { embedment_depth_m: 0, horizontal_load_kn: 0, submerged_unit_weight_kn_m3: 1 };

function crossCheck(args) {
  for (const [field, low] of Object.entries(AT_LEAST)) {
    if (args[field] !== undefined && args[field] < low) return `${field} must be at least ${low}`;
  }
  if (exceeds(args.width_b_m, args.length_l_m)) return 'width_b_m must be at most length_l_m';
  const strengths = given(args, ['undrained_shear_strength_kpa', 'friction_angle_deg']);
  if (strengths.length !== 1) {
    return 'give exactly one of undrained_shear_strength_kpa (undrained clay) or friction_angle_deg (drained sand)';
  }
  if (args.friction_angle_deg !== undefined && args.su_gradient_kpa_per_m !== undefined) {
    return 'su_gradient_kpa_per_m applies only with undrained_shear_strength_kpa';
  }
  if (!linearForm(args) && args.submerged_unit_weight_kn_m3 === undefined) {
    return 'submerged_unit_weight_kn_m3 is required unless su_gradient_kpa_per_m is given';
  }
  if (args.torsion_knm !== undefined && args.friction_angle_deg !== undefined) {
    return "torsion_knm needs condition 'undrained': drained torsion is not established here";
  }
  if (args.skirt_side_resistance === true && !(args.embedment_depth_m > 0)) {
    return 'skirt_side_resistance needs a skirt depth: give embedment_depth_m above 0';
  }
  const source = args.resistance_factors ? args.resistance_factors.source : null;
  if (source !== null && (!source.trim() || source.length > 200)) {
    return 'resistance_factors.source must name the code and clause the factors come from, in at most 200 characters';
  }
  return null;
}

class Overturns extends Error {}

// mudmat.mudmat_bearing_capacity with eccentricity_axis 'B': Brinch Hansen (1970) on the Meyerhof effective area.
function brinchHansen(args, vertical, horizontal, moment, other) {
  const undrained = args.condition === 'undrained';
  const cohesion = undrained ? args.undrained_shear_strength_kpa : 0;
  const phiDeg = undrained ? 0 : args.friction_angle_deg;
  const eB = moment ? Math.abs(moment) / vertical : 0;
  const eL = other ? Math.abs(other) / vertical : 0;
  const bEff = args.width_b_m - 2 * eB;
  const lEff = args.length_l_m - 2 * eL;
  if (bEff <= 0 || lEff <= 0) throw new Overturns(bEff <= 0 ? 'B' : 'L');
  const area = bEff * lEff;
  const [b, l] = [Math.min(bEff, lEff), Math.max(bEff, lEff)];
  const phi = radians(phiDeg);
  const tan = Math.tan(phi);
  let nc; let nq; let ngamma;
  if (phiDeg === 0) [nc, nq, ngamma] = [2 + Math.PI, 1, 0];
  else {
    nq = Math.exp(Math.PI * tan) * Math.tan(Math.PI / 4 + phi / 2) ** 2;
    nc = (nq - 1) / tan;
    ngamma = 1.5 * (nq - 1) * tan;
  }
  const ratio = b / l;
  const shape = phiDeg === 0 ? { sc: 1 + 0.2 * ratio, sq: 1, sgamma: 1 }
    : { sc: 1 + ratio * (nq / nc), sq: 1 + ratio * tan, sgamma: 1 - 0.4 * ratio };
  const dOverB = args.embedment_depth_m / b;
  const k = dOverB <= 1 ? dOverB : Math.atan(dOverB);
  let depth;
  if (phiDeg === 0) depth = { dc: 1 + 0.4 * k, dq: 1, dgamma: 1 };
  else {
    const dq = 1 + 2 * tan * (1 - Math.sin(phi)) ** 2 * k;
    depth = { dc: dq - (1 - dq) / (nc * tan), dq, dgamma: 1 };
  }
  let sliding;
  if (undrained) sliding = cohesion * area;
  else {
    sliding = vertical * Math.tan(radians(phiDeg)) + cohesion * area;
  }
  let inclination;
  if (exceeds(horizontal, Math.max(sliding, 0))) inclination = { ic: 0, iq: 0, igamma: 0 };
  else if (horizontal === 0) inclination = { ic: 1, iq: 1, igamma: 1 };
  else if (phiDeg === 0) inclination = { ic: 0.5 + 0.5 * Math.sqrt(1 - Math.min(horizontal / (area * cohesion), 1)), iq: 1, igamma: 1 };
  else {
    const load = horizontal / (vertical + (area * cohesion) / tan);
    const iq = Math.max(1 - 0.5 * load, 0) ** 5;
    inclination = { ic: Math.max(iq - (1 - iq) / (nc * tan), 0), iq, igamma: Math.max(1 - 0.7 * load, 0) ** 5 };
  }
  const gamma = args.submerged_unit_weight_kn_m3;
  const q = cohesion * nc * shape.sc * depth.dc * inclination.ic
    + gamma * args.embedment_depth_m * nq * shape.sq * depth.dq * inclination.iq
    + 0.5 * gamma * b * ngamma * shape.sgamma * depth.dgamma * inclination.igamma;
  return { vertical: q * area, sliding };
}

// mudmat_vhm._linear_su_capacity with mudmat_linear_su.undrained_capacity_linear_su (API RP 2GEO form).
function linearSu(args, vertical, horizontal, moment, other) {
  const depthBase = args.embedment_depth_m;
  const su0 = args.undrained_shear_strength_kpa;
  const kappa = args.su_gradient_kpa_per_m;
  const bEff = args.width_b_m - (2 * Math.abs(moment)) / vertical;
  const lEff = args.length_l_m - (2 * Math.abs(other)) / vertical;
  if (bEff <= 0 || lEff <= 0) throw new Overturns(bEff <= 0 ? 'B' : 'L');
  const suBase = su0 + kappa * depthBase;
  const sliding = bEff * lEff * suBase;
  if (horizontal > sliding) return { vertical: 0, sliding, slides: true };
  const [b, l] = [Math.min(bEff, lEff), Math.max(bEff, lEff)];
  const suAbove = depthBase > 0 ? su0 + 0.5 * kappa * depthBase : 0;
  const r = ROUGHNESS;
  const nc = 5.14;
  const x = (kappa * b) / suBase;
  if (x > 10) {
    throw new RefusedInput(`capacity not established: su_gradient_kpa_per_m x B' / su at base = ${String(Number(x.toPrecision(4)))} `
      + 'is outside the fit range [0, 10] of F; use a smaller su_gradient_kpa_per_m or a uniform su');
  }
  const area = b * l;
  const fSmooth = 1.372 + 0.07 * x - Math.sqrt((-0.128 + 0.07 * x) ** 2 + 0.342 ** 2);
  const fRough = 2.56 + 0.457 * x - Math.sqrt((0.713 + 0.457 * x) ** 2 + 1.38 ** 2);
  const f = fSmooth + r * (fRough - fSmooth);
  const ic = 0.5 - 0.5 * Math.sqrt(1 - horizontal / (area * suBase));
  const sc = (0.18 - 0.155 * Math.sqrt(x) + 0.021 * x) * (1 - 2 * ic) * (b / l);
  const su2 = (f * (nc * suBase + 0.25 * kappa * b)) / nc;
  const dc = 0.3 * (suAbove / su2) * Math.atan(depthBase / b);
  const kc = 1 + sc + dc - ic;
  return { vertical: f * (suBase * nc + 0.25 * kappa * b) * kc * area, sliding, slides: false };
}

// mudmat_vhm._skirt_side_resistance: Delta H of the skirts normal to H, A_h = D x L.
function skirtResistance(args) {
  if (args.skirt_side_resistance !== true) return 0;
  const depth = args.embedment_depth_m;
  const areaH = depth * args.length_l_m;
  if (args.condition === 'undrained') {
    const kru = SKIRT_REACTION_COEFFICIENT;
    const suAve = linearForm(args) ? args.undrained_shear_strength_kpa + 0.5 * args.su_gradient_kpa_per_m * depth
      : args.undrained_shear_strength_kpa;
    return kru * suAve * areaH;
  }
  const kp = Math.tan(radians(45 + 0.5 * args.friction_angle_deg)) ** 2;
  return 0.5 * (kp - 1 / kp) * args.submerged_unit_weight_kn_m3 * depth * areaH;
}

// mudmat_vhm._capacity: the base carries H - Delta H; Delta H adds to sliding.
function capacity(args, vertical, horizontal, moment, other) {
  const base = linearForm(args) ? linearSu : brinchHansen;
  const skirt = skirtResistance(args);
  if (skirt > 0) {
    const inner = base(args, vertical, Math.max(horizontal - skirt, 0), moment, other);
    return { ...inner, sliding: inner.sliding + skirt, skirt };
  }
  return { ...base(args, vertical, horizontal, moment, other), skirt };
}

// mudmat_torsion: integral of sqrt(x^2 + y^2) over [0, u] x [0, |v|], signed by v.
function polarIntegral(u, v) {
  const w = Math.abs(v);
  if (w === 0) return 0;
  const d = Math.hypot(u, w);
  const value = (2 * u * w * d + u ** 3 * Math.asinh(w / u) + w ** 3 * Math.asinh(u / w)) / 6;
  return v < 0 ? -value : value;
}

// mudmat_torsion._q: integral of sqrt(x^2 + c^2) over x in [0, a].
function lineIntegral(a, c0) {
  const c = Math.abs(c0);
  return c > 0 ? 0.5 * (a * Math.hypot(a, c) + c * c * Math.asinh(a / c)) : 0.5 * a * a;
}

// mudmat_torsion._resultants: H_c / su and T_c / su for rotation about (0, y0).
function resultants(a, b, y0) {
  const low = -b - y0;
  const high = b - y0;
  const horizontal = 2 * (lineIntegral(a, low) - lineIntegral(a, high));
  const polar = 2 * (polarIntegral(a, high) - polarIntegral(a, low));
  return [horizontal, polar - y0 * horizontal];
}

// mudmat_torsion.horizontal_torsion_sliding: utilisation of (H, T) on its radial path.
function torsionSlidingUtilisation(width, length, su, horizontal, torsion0) {
  const torsion = Math.abs(torsion0);
  const a = 0.5 * width;
  const b = 0.5 * length;
  const hMax = su * width * length;
  if (torsion === 0) return horizontal / hMax;
  const tMax = su * resultants(a, b, 0)[1];
  if (horizontal === 0) return torsion / tMax;
  const ratio = torsion / horizontal;
  const scale = Math.hypot(a, b);
  let low = 0;
  let high = 1;
  for (let i = 0; i < 200; i += 1) {
    const middle = 0.5 * (low + high);
    const [hc, tc] = resultants(a, b, (scale * middle) / (1 - middle));
    if (tc > ratio * hc) low = middle;
    else high = middle;
    if (high - low <= 1e-16) break;
  }
  const y0 = (scale * low) / (1 - low);
  return horizontal / (su * resultants(a, b, y0)[0]);
}

// math.isclose(x, 1.0, rel_tol=1e-9).
const closeToOne = x => Math.abs(x - 1) <= 1e-9 * Math.max(Math.abs(x), 1);

const finiteOrNull = v => (Number.isFinite(v) ? v : null);

function compute(input) {
  const problem = crossCheck(input);
  if (problem) throw new RefusedInput(problem);
  const args = { ...input, condition: input.friction_angle_deg === undefined ? 'undrained' : 'drained' };
  const vertical = args.vertical_load_kn;
  const horizontal = args.horizontal_load_kn || 0;
  const moment = args.moment_knm || 0;
  const other = args.moment_other_axis_knm || 0;
  const linear = linearForm(args);
  const result = {
    bearing_utilisation: null,
    sliding_utilisation: null,
    governing_check: null,
    vertical_capacity_kn: null,
    sliding_capacity_kn: null,
    skirt_resistance_kn: skirtResistance(args),
    eccentricity_ratio_b: Math.abs(moment) / vertical / args.width_b_m,
    eccentricity_ratio_l: Math.abs(other) / vertical / args.length_l_m,
  };
  const warnings = [];
  let bearing;
  let sliding;
  let torsionUtilisation = null;
  try {
    const cap = capacity(args, vertical, horizontal, moment, other);
    bearing = cap.vertical > 0 ? vertical / cap.vertical : Infinity;
    sliding = cap.sliding > 0 ? horizontal / cap.sliding : Infinity;
    Object.assign(result, {
      bearing_utilisation: finiteOrNull(bearing),
      sliding_utilisation: finiteOrNull(sliding),
      governing_check: bearing >= sliding ? 'bearing' : 'sliding',
      vertical_capacity_kn: cap.vertical,
      sliding_capacity_kn: cap.sliding,
    });
    if (args.torsion_knm !== undefined) {
      // mudmat_vhm._su_base: su at base level.
      const suBase = linear ? args.undrained_shear_strength_kpa + args.su_gradient_kpa_per_m * args.embedment_depth_m
        : args.undrained_shear_strength_kpa;
      torsionUtilisation = torsionSlidingUtilisation(args.width_b_m - (2 * Math.abs(moment)) / vertical,
        args.length_l_m - (2 * Math.abs(other)) / vertical, suBase, horizontal, args.torsion_knm);
      result.torsion_sliding_utilisation = torsionUtilisation;
      if (torsionUtilisation > Math.max(bearing, sliding)) result.governing_check = 'sliding with torsion';
    }
    if (!(cap.vertical > 0)) {
      warnings.push('The horizontal load exceeds the base sliding resistance: the base slides, the vertical capacity is zero '
        + 'and the bearing utilisation is null.');
    }
  } catch (error) {
    if (!(error instanceof Overturns)) throw error;
    bearing = Infinity;
    sliding = NaN;
    result.governing_check = `overturning: ${error.message} - 2e <= 0`;
    warnings.push(`The load eccentricity falls outside the base (${error.message} - 2e <= 0): the foundation overturns. `
      + 'No capacity or utilisation is given.');
  }
  if (args.resistance_factors) {
    const { bearing: fb, sliding: fs } = args.resistance_factors;
    // mudmat_vhm.evaluate_case: gamma_b V / V_ult(V, gamma_s H, M) and gamma_s H / H_slide, the convention of the
    // factored envelope of vh_envelope; an overturned case has bearing inf and sliding NaN.
    let factoredBearing = Infinity;
    let factoredSliding = NaN;
    if (Number.isFinite(bearing) || !Number.isNaN(sliding)) {
      const factored = capacity(args, vertical, fs * horizontal, moment, other);
      factoredBearing = factored.vertical > 0 ? (fb * vertical) / factored.vertical : Infinity;
      factoredSliding = factored.sliding > 0 ? (fs * horizontal) / factored.sliding : Infinity;
    }
    const worst = Number.isNaN(factoredSliding) ? factoredBearing : Math.max(factoredBearing, factoredSliding);
    // digitalmodel status_factored; the factored fields exist only when the caller gives factors.
    Object.assign(result, {
      bearing_utilisation_factored: finiteOrNull(factoredBearing),
      sliding_utilisation_factored: finiteOrNull(factoredSliding),
      factored_pass_fail: atMost(worst, 1) && !(torsionUtilisation !== null && torsionUtilisation > 1
        && !closeToOne(torsionUtilisation)) ? 'pass' : 'fail',
      resistance_factor_source: args.resistance_factors.source,
    });
  }
  const numbers = Object.values(result).filter(v => typeof v === 'number');
  if (!numbers.every(Number.isFinite)) throw new RefusedInput('The capacity falls outside the numeric range of this screen');

  return {
    result,
    method: (linear
      ? "su = su_mudline + κ z: Q = F (su_base Nc + κ B'/4) K_c A' with Nc = 5.14, K_c = 1 + s_c + d_c - i_c, F after Davis and Booker "
        + "(1973) interpolated on roughness, i_c = 0.5 - 0.5 √(1 - H / (A' su_base)); sliding A' su_base. "
      : "q = c Nc sc dc ic + p0' Nq sq dq iq + 0.5 γ' B' Nγ sγ dγ iγ (factors as implemented by digitalmodel mudmat_bearing_capacity: sq = 1 + (B'/L') tan φ and sγ = 1 - 0.4 B'/L' are Vesic's 1973 forms, "
        + "Brinch Hansen 1970 writes sq = 1 + (B'/L') sin φ. digitalmodel marks the source of sc as assumed. "
        + "Nc, Nq and Nγ are attributed there to Brinch Hansen 1970, not checked against the bulletin). Sliding resistance is su A' or V tan δ + c' A'. ")
      + "Effective area B' = B - 2|M|/V, L' = L - 2|M_other|/V (Meyerhof). Skirts, if asked for, add ΔH = K_ru su_ave D L "
      + "(undrained) or 0.5 (Kp - 1/Kp) γ' D² L (drained) to sliding, and the base carries H - ΔH. "
      + 'Utilisation is load over ultimate capacity; caller factors multiply it. With torsion (undrained only), the base '
      + "interface H-T sliding utilisation on B' x L' with su at base level (Dunne 2016), unfactored; skirts not counted.",
    references: [...(linear
      ? ['API RP 2GEO (2011) undrained capacity for su increasing with depth, F after Davis and Booker (1973), as implemented by '
        + 'groundhog 0.15.0 and digitalmodel mudmat_linear_su; clause locators not established']
      : ['Brinch Hansen J. (1970), A revised and extended formula for bearing capacity (as implemented by digitalmodel mudmat_bearing_capacity)',
        'DNV-RP-C212, Offshore soil mechanics and geotechnical engineering (as cited by digitalmodel)']),
    ...(args.torsion_knm === undefined ? [] : ['Dunne (2016), Finite element limit analysis of offshore mudmat foundations '
      + 'subject to combined loads, Proc. 25th European Young Geotechnical Engineers Conference, Sibiu, Sec. 3.1, '
      + 'Eqs. (1)-(5): undrained horizontal-torsion interface sliding of a rectangular base'])],
    citations: [{
      code_id: linear ? 'api-rp-2geo' : 'dnv-rp-c212', publisher: linear ? 'API' : 'DNV', revision: linear ? '2011' : null, section: null,
      note: 'Cited by digitalmodel without a clause; the clause locator is not established.',
    }, {
      code_id: 'digitalmodel', publisher: 'digitalmodel', revision: DIGITALMODEL_REVISION, section: 'geotechnical.mudmat_vhm.evaluate_case',
      note: 'The skirt form is API RP 2GEO (2011) as implemented in groundhog 0.15.0; agreement with groundhog is a second implementation, not a validation.',
    }],
    assumptions: [
      args.torsion_knm === undefined ? 'Rigid rectangular base on a level seabed; H acts along B. Torsion is not modelled.'
        : 'Rigid rectangular base on a level seabed; H acts along B. Torsion: fully rough base interface carrying su at '
          + 'base level on B\' x L\'; torsion does not reduce the vertical capacity and skirt side resistance is not counted '
          + 'in the torsion check.',
      `Held at the digitalmodel defaults: skirt reaction coefficient K_ru ${SKIRT_REACTION_COEFFICIENT} (full contact; 2 if the active side `
        + `cannot be relied on), base roughness ${ROUGHNESS} for the su gradient form, effective cohesion 0 and interface friction equal to φ.`,
      linear ? 'Skirted base with su increasing linearly below the mudline: no overburden term; su above base level is averaged for the depth factor.'
        : 'One uniform soil layer.',
      args.resistance_factors ? `Resistance factors from the caller (${args.resistance_factors.source}); none is built in.`
        : 'No load or resistance factor is applied, so no status is given.',
    ],
    validity_range: [
      'Capacities are ultimate. A status is given only with caller resistance factors and approves no design.',
      'su gradient form: κ B\' / su_base within [0, 10]; H within A\' su_base. Under a moment the sliding limit uses the effective area; '
        + 'which area the API RP 2GEO clause takes is not established.',
      'Settlement, cyclic loading, layered soil and published closed-form V-H-M envelopes are outside this screen; so '
        + 'are drained torsion and the reduction of bearing capacity by torsion (not established).',
    ],
    warnings,
  };
}

const unitChecks = [
  {
    field: 'vertical_load_kn / (width_b_m × length_l_m)', unit: 'kPa', low: 1, high: 1000,
    value: args => args.vertical_load_kn / (args.width_b_m * args.length_l_m),
    basis: '1 kPa is the weight of 13 mm of steel plate, and 1,000 kPa is above what seabed soils carry under a mat',
    hint: 'vertical_load_kn is in kN: a load in N must be divided by 1000, in MN multiplied by 1000 and in tonnes-force multiplied by 9.81.',
  },
];

// Invented inputs: the 6 m x 10 m base and soil of digitalmodel test test_mudmat_resistance_factors_7319.py.
const EXAMPLE = {
  width_b_m: 6, length_l_m: 10, embedment_depth_m: 0, undrained_shear_strength_kpa: 5, su_gradient_kpa_per_m: 1.5,
  vertical_load_kn: 800, horizontal_load_kn: 120, moment_knm: 300, moment_other_axis_knm: 200,
};

module.exports = {
  name: 'mudmat_vhm_capacity',
  title: 'Mudmat V-H-M utilisations: two-way moment, su gradient, skirts',
  description: 'Mudmat V-H-M utilisations; su gradient, skirts, your factors.',
  inputSchema,
  crossCheck,
  compute,
  unitChecks,
  verdicts: [{ field: 'factored_pass_fail', pass: 'pass' }],
  portedFrom: ['digitalmodel.geotechnical.mudmat_vhm.evaluate_case', 'digitalmodel.geotechnical.mudmat_vhm._capacity'],
  source: 'mcp-server/tools/mudmat-vhm-capacity.js',
  links: {},
  // Issue #374: digitalmodel cites DNV-RP-C212 and API RP 2GEO without a checked clause.
  editionBasis: EDITION_NOT_ESTABLISHED,
  evidence: {
    checked_against: {
      check_kind: 'independent code',
      comparator: 'The digitalmodel geotechnical.mudmat_vhm review basis of the golden cases: groundhog 0.15.0 verticalcapacity_undrained_api and '
        + 'slidingcapacity_undrained_api (digitalmodel test_mudmat_groundhog_benchmark_7319.py), a second implementation of the '
        + 'same API RP 2GEO equations, gives 2133.19 kN for the 6 m x 10 m surface base on su = 5 + 1.5 z kPa of the tool example; '
        + 'the tool agrees with digitalmodel on all 100 compared values of the 11 parity cases. Hand checks worked again in this batch: '
        + 'uniform clay 5 m x 5 m, su 20 kPa: 25 x 20 x (2 + pi) x 1.2 = 3084.956 kN, utilisation 1000 / 3084.956 = 0.32415; '
        + 'two-way M 500 and 250 kNm on 1000 kN: B\' 4.0 m, L\' 4.5 m, 18 x 20 x (2 + pi) x (1 + 0.2 x 4 / 4.5) = 2180.04 kN. '
        + 'Agreement with groundhog checks the wiring, not the method against tests or the standard.',
    },
    known_limits: [
      'Ultimate capacities only: settlement, cyclic loading, layered soil and published closed-form V-H-M envelopes are not covered.',
      'Under a moment, sliding is limited to A\' su_base; groundhog\'s API RP 2GEO sliding uses the full base area (288 kN in the digitalmodel skirted 4 m x 8 m moment case, where this screen gives less), so the sliding capacity here is the lower of the two; the governing clause is not established.',
      'Drained, embedded base: sq = 1 + (B\'/L\') tan φ is Vesić\'s form; published comparison tables give Brinch Hansen 1970 as sin φ (digitalmodel #8204, open; the bulletin is not checked), so the overburden term is 4.7 % higher at φ 32 deg, B\'/L\' 2/3. A surface base is not affected.',
      'No unsupported-area reduction: digitalmodel #7897 (open) has not wired unsupported_area_fraction into mudmat_vhm, so a partly unsupported mat is taken at full area and its capacity is higher than with the reduction.',
      'Torsion is not modelled; the skirt reaction coefficient K_ru and base roughness are held at the digitalmodel defaults.',
    ],
  },
  example: EXAMPLE,
  catalog: {
    label: { text: 'mudmat V-H-M capacity', intro: 'check a mudmat under two-way moment, su gradient or skirts' },
    page: {
      summary: 'Unfactored bearing and sliding utilisations of a rectangular mudmat under vertical load, horizontal load and moments '
        + 'about both axes, on uniform clay or sand (Brinch Hansen) or clay with su increasing with depth (API RP 2GEO form), '
        + 'with optional skirt side resistance. With resistance factors and their source from your code edition, the factored '
        + 'utilisations and a status.',
      basis: 'Brinch Hansen (1970) and the API RP 2GEO linear-su form as implemented by digitalmodel',
      example: 'A 6 m by 10 m mudmat at 0 m embedment on clay with 5 kPa at the mudline rising 1.5 kPa/m carries 800 kN vertical, 120 kN '
        + 'horizontal, 300 kNm about one axis and 200 kNm about the other. What are the bearing and sliding utilisations?',
    },
  },
};
