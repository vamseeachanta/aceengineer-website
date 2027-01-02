'use strict';

// Swab and surge pressure of a tripping pipe and the trip speed limits that keep the bottom-hole pressure inside
// the pore/fracture window. Port of digitalmodel.well.drilling.swab_surge.SwabSurge (evaluate and
// max_safe_trip_speed), with additional input and numeric range checks. Method (Burkhardt 1961 clinging constant, with the
// Bingham-plastic annular friction of digitalmodel well.drilling.hydraulics):
//   closed pipe:  V_e = Vp (Kc + Dod^2 / (Dh^2 - Dod^2))
//   open pipe:    V_e = Vp (Kc + (Dod^2 - Did^2) / (Dh^2 - Dod^2 + Did^2))
//   dp = [PV V_e / (59850 D_eq^2) + YP / (200 D_eq)] TVD        D_eq = Dh - Dod, field units
//   dEMW = dp / (0.052 TVD); surge EMW = MW + dEMW, swab EMW = MW - dEMW
//   limit speed: dp(Vp) = a Vp + b is set equal to the pore (swab) or fracture (surge) margin; 0 when b alone
//   reaches or exceeds that direction's margin.
// Flow-regime check (the engine has had one since digitalmodel c264f79061, #9890, part of #9683; the tool keeps its
// own SI-derived constants, so its critical speed is about 2e-6 above the engine's 59850/200 = 299.25 form): annular Reynolds number
//   Re = rho V_e D / (PV + YP D / (8 V_e)) in consistent units, D = Dh - Dod (hydraulic diameter), critical 2,100
//   (criterion assumed). Each limit above the critical trip speed is capped at it, because the laminar friction
//   under-predicts the pressure in turbulent flow.
// The engine's transient_pressure (Joukowsky acoustic screen) is not ported. PV = 0 is refused here (the engine
// accepts it): the pressure then does not depend on speed, and the engine's 0 speed limits are not physical limits.
const { RefusedInput } = require('./common');

// Friction constants and the psi/ppg/ft factor of the engine.
const K_VISCOUS = 59850.0;
const K_YIELD = 200.0;
const PSI_PER_PPG_FT = 0.052;

// Reynolds number in field units, derived from the SI definitions: rho [ppg] x V [ft/s] x D [in] / mu [cP] times
// 119.826427 x 0.3048 x 0.0254 / 0.001 = 927.687; YP D / (8 V) in cP with YP [lbf/100 ft2], D [in], V [ft/s]:
// 0.478802589 x 0.0254 / (8 x 0.3048) x 1000 = 4.987527.
const KG_M3_PER_PPG = 0.45359237 / 0.003785411784;
const PA_PER_LBF_100FT2 = 4.4482216152605 / 9.290304;
const K_RE = KG_M3_PER_PPG * 0.3048 * 0.0254 / 0.001;
const K_YP_CP = PA_PER_LBF_100FT2 * 0.0254 / (8 * 0.3048) * 1000;
const RE_CRITICAL = 2100;

// Annular Reynolds number at an effective annular velocity vE [ft/min].
function annularReynolds(rho, pv, yp, d, vE) {
  const v = vE / 60;
  return K_RE * rho * v * d / (pv + K_YP_CP * yp * d / v);
}

// Pipe speed [ft/min] at which Re reaches RE_CRITICAL: K_RE rho D v^2 - Rc PV v - Rc K_YP_CP YP D = 0, v in ft/s.
function criticalTripSpeed(rho, pv, yp, d, factor) {
  const a = K_RE * rho * d;
  const b = RE_CRITICAL * pv;
  const c = RE_CRITICAL * K_YP_CP * yp * d;
  const v = (b + Math.sqrt(b * b + 4 * a * c)) / (2 * a);
  return v * 60 / factor;
}

const METHOD_REFERENCE = 'Burkhardt, J.A. (1961), Wellbore Pressure Surges Produced by Pipe Movement, JPT 13(6), '
  + 'SPE-1546-G (mud clinging constant); Bingham-plastic annular friction as digitalmodel well.drilling.hydraulics';

const FRICTION_LENGTH = 'The model uses TVD for friction length. In a deviated well, with other model assumptions '
  + 'held constant, this gives a lower pressure change for moving pipe than using the longer measured depth.';

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['pipe_od_in', 'pipe_id_in', 'hole_diameter_in', 'mud_density_ppg', 'tvd_ft', 'plastic_viscosity_cp',
    'yield_point_lbf_100ft2', 'trip_speed_ft_min', 'pore_pressure_emw_ppg', 'fracture_emw_ppg'],
  properties: {
    pipe_od_in: { type: 'number', exclusiveMinimum: 0, maximum: 40, description: '[in]' },
    pipe_id_in: { type: 'number', exclusiveMinimum: 0, maximum: 40, description: '[in]' },
    hole_diameter_in: { type: 'number', exclusiveMinimum: 0, maximum: 40, description: '[in]' },
    mud_density_ppg: { type: 'number', exclusiveMinimum: 0, maximum: 30, description: '[ppg]' },
    tvd_ft: { type: 'number', exclusiveMinimum: 0, maximum: 40000, description: '[ft]' },
    plastic_viscosity_cp: { type: 'number', exclusiveMinimum: 0, maximum: 200, description: '[cP]' },
    yield_point_lbf_100ft2: { type: 'number', minimum: 0, maximum: 200, description: '[lbf/100 ft2]' },
    trip_speed_ft_min: { type: 'number', minimum: 0, maximum: 1000, description: '[ft/min]' },
    pore_pressure_emw_ppg: { type: 'number', exclusiveMinimum: 0, maximum: 30, description: '[ppg]' },
    fracture_emw_ppg: { type: 'number', exclusiveMinimum: 0, maximum: 30, description: '[ppg]' },
    clinging_constant: { type: 'number', minimum: 0, maximum: 1, default: 0.45, description: '[-]' },
    pipe_end: { type: 'string', enum: ['closed', 'open'], default: 'closed' },
  },
};

// The engine's refusals that the schema cannot express.
function crossCheck(a) {
  if (!(a.hole_diameter_in > a.pipe_od_in)) return 'hole_diameter_in must exceed pipe_od_in';
  if (!(a.pipe_id_in < a.pipe_od_in)) return 'pipe_id_in must be less than pipe_od_in';
  if (!(a.fracture_emw_ppg > a.pore_pressure_emw_ppg)) return 'fracture_emw_ppg must exceed pore_pressure_emw_ppg';
  return null;
}

function displacementFactor(a, end) {
  const dh2 = a.hole_diameter_in ** 2;
  const dod2 = a.pipe_od_in ** 2;
  const did2 = a.pipe_id_in ** 2;
  if (end === 'closed') return dod2 / (dh2 - dod2);
  return (dod2 - did2) / (dh2 - dod2 + did2);
}

function compute(a) {
  const kc = a.clinging_constant ?? 0.45;
  const end = a.pipe_end ?? 'closed';
  const tvd = a.tvd_ft;
  const mw = a.mud_density_ppg;
  const pv = a.plastic_viscosity_cp;
  const yp = a.yield_point_lbf_100ft2;
  const disp = displacementFactor(a, end);
  const factor = kc + disp;
  const dEq = a.hole_diameter_in - a.pipe_od_in;

  // SwabSurge.evaluate
  const vp = Math.abs(a.trip_speed_ft_min);
  const vE = vp * factor;
  const pressure = vE === 0.0 ? 0.0 : (pv * vE / (K_VISCOUS * dEq ** 2) + yp / (K_YIELD * dEq)) * tvd;
  const demw = pressure / (PSI_PER_PPG_FT * tvd);
  const surgeEmw = mw + demw;
  const swabEmw = mw - demw;

  // SwabSurge.max_safe_trip_speed
  const slope = pv * factor / (K_VISCOUS * dEq ** 2) * tvd;
  // Even with positive viscosity, the pressure slope can underflow to zero.
  if (slope <= 0 || !Number.isFinite(slope)) {
    throw new RefusedInput('For this plastic_viscosity_cp, tvd_ft and pipe geometry, the pressure slope '
      + 'is outside the numeric range of this screen');
  }
  const offset = yp / (K_YIELD * dEq) * tvd;
  const speedFor = target => (target <= offset ? 0.0 : (target - offset) / slope);
  const swabMargin = mw - a.pore_pressure_emw_ppg;
  const surgeMargin = a.fracture_emw_ppg - mw;
  const swabLaminar = speedFor(Math.max(0.0, swabMargin) * PSI_PER_PPG_FT * tvd);
  const surgeLaminar = speedFor(Math.max(0.0, surgeMargin) * PSI_PER_PPG_FT * tvd);
  const vCrit = criticalTripSpeed(mw, pv, yp, dEq, factor);
  const swabLimit = Math.min(swabLaminar, vCrit);
  const surgeLimit = Math.min(surgeLaminar, vCrit);
  const governing = Math.max(0.0, Math.min(swabLimit, surgeLimit));

  for (const v of [pressure, surgeEmw, swabEmw, swabLaminar, surgeLaminar, vCrit]) {
    if (!Number.isFinite(v)) throw new RefusedInput('The swab and surge pressures fall outside the numeric range of this screen');
  }

  const warnings = [];
  if (swabMargin <= 0) {
    warnings.push(`The mud weight ${mw} ppg is not above the pore pressure ${a.pore_pressure_emw_ppg} ppg EMW: `
      + 'the well is underbalanced at rest and there is no swab margin, so the swab-limited speed is 0.');
  }
  if (surgeMargin <= 0) {
    warnings.push(`The mud weight ${mw} ppg is not below the fracture pressure ${a.fracture_emw_ppg} ppg EMW: `
      + 'the well is above the fracture pressure at rest and there is no surge margin, so the surge-limited speed is 0.');
  }
  const regime = `${vCrit.toFixed(1)} ft/min, where the annular Reynolds number reaches ${RE_CRITICAL} (criterion assumed)`;
  for (const [name, laminar] of [['pulling-out (swab)', swabLaminar], ['running-in (surge)', surgeLaminar]]) {
    if (laminar > vCrit) {
      warnings.push(`The laminar ${name} limit ${laminar.toFixed(1)} ft/min lies in turbulent flow, so it is capped at `
        + `the laminar critical trip speed ${regime}. Above that speed the laminar friction under-predicts the pressure.`);
    }
  }
  if (vp > vCrit) {
    const re = annularReynolds(mw, pv, yp, dEq, vE);
    warnings.push(`At ${vp} ft/min the annular Reynolds number is about ${Math.round(re)}, above ${RE_CRITICAL} `
      + '(criterion assumed): the flow is taken as turbulent and the laminar swab and surge pressures are '
      + 'under-predicted. The EMW values and the kick and loss checks at this speed are not conservative.');
  }
  const swabAtYield = swabMargin > 0 && swabLimit === 0;
  const surgeAtYield = surgeMargin > 0 && surgeLimit === 0;
  const yieldPressure = `The yield-point pressure alone (${offset.toFixed(1)} psi) uses up`;
  if (swabAtYield && surgeAtYield) {
    warnings.push(`${yieldPressure} both margins. Neither direction permits movement within the pressure window.`);
  } else if (swabAtYield) {
    warnings.push(`${yieldPressure} the swab margin. The speed limit for pulling out is 0 ft/min.`);
  } else if (surgeAtYield) {
    warnings.push(`${yieldPressure} the surge margin. The speed limit for running in is 0 ft/min.`);
  }
  if (vp > 0 && swabEmw < a.pore_pressure_emw_ppg) {
    warnings.push(`Pulling out at ${vp} ft/min, the swab EMW ${swabEmw.toFixed(3)} ppg is below the pore pressure `
      + `${a.pore_pressure_emw_ppg} ppg: influx (kick) risk.`);
  }
  if (vp > 0 && surgeEmw > a.fracture_emw_ppg) {
    warnings.push(`Running in at ${vp} ft/min, the surge EMW ${surgeEmw.toFixed(3)} ppg is above the fracture pressure `
      + `${a.fracture_emw_ppg} ppg: loss risk.`);
  }

  return {
    result: {
      effective_velocity_ft_min: vE,
      pressure_psi: pressure,
      surge_emw_ppg: surgeEmw,
      swab_emw_ppg: swabEmw,
      swab_limited_ft_min: swabLimit,
      surge_limited_ft_min: surgeLimit,
      governing_ft_min: governing,
      laminar_critical_trip_speed_ft_min: vCrit,
    },
    method: 'Effective annular mud velocity V_e = Vp (Kc + displacement term) with Burkhardt\'s clinging constant Kc; '
      + 'Bingham-plastic annular friction dp = [PV V_e / (59850 D_eq^2) + YP / (200 D_eq)] TVD with D_eq = Dh - Dod; '
      + 'EMW change dp / (0.052 TVD). The limit speeds solve dp(Vp) = margin x 0.052 x TVD for the pore (swab) and '
      + 'fracture (surge) margins and are capped at the laminar critical trip speed, where the annular Reynolds '
      + 'number rho V_e D / (PV + YP D / (8 V_e)), D = Dh - Dod, reaches 2,100 (criterion assumed); the governing '
      + 'speed is the smaller.',
    references: [
      METHOD_REFERENCE,
      'digitalmodel well.drilling.swab_surge.SwabSurge, evaluate and max_safe_trip_speed',
    ],
    assumptions: [
      'One pipe-in-hole section over the whole TVD: the same pipe, hole and mud from surface to bottom.',
      'Steady laminar Bingham-plastic flow in the annulus; the yield-point term acts at any non-zero speed.',
      'Laminar flow up to an annular Reynolds number of 2,100, with the Bingham apparent viscosity PV + YP D / (8 V_e) '
        + 'and the hydraulic diameter D = Dh - Dod (criterion assumed, not taken from a standard).',
      FRICTION_LENGTH,
      `Clinging constant ${kc} (Burkhardt Kc; 0.45 is the engine's default when none is given); pipe end ${end}.`,
    ],
    validity_range: [
      'Screening level: no pipe acceleration or deceleration pressure, no transient (acoustic) surge, no gel '
        + 'breaking, no mud compressibility or temperature effect.',
      'Laminar annular flow only: no turbulent friction is computed. Above the laminar critical trip speed the result '
        + 'under-predicts the pressure, so the speed limits are capped at that speed and a trip speed above it is warned.',
      'The limit speeds are the speeds at which the steady swab or surge pressure just uses the pore or fracture '
        + 'margin; no safety margin or trip-margin rule is applied.',
    ],
    warnings,
  };
}

// A made-up case: 5-in drill pipe (4.276-in ID, closed end) in an 8.5-in hole at 10,000 ft TVD, 12 ppg mud with
// PV 30 cP and YP 15 lbf/100 ft2, tripping at 90 ft/min; pore 11 ppg and fracture 13.5 ppg EMW.
const EXAMPLE = {
  pipe_od_in: 5,
  pipe_id_in: 4.276,
  hole_diameter_in: 8.5,
  mud_density_ppg: 12,
  tvd_ft: 10000,
  plastic_viscosity_cp: 30,
  yield_point_lbf_100ft2: 15,
  trip_speed_ft_min: 90,
  pore_pressure_emw_ppg: 11,
  fracture_emw_ppg: 13.5,
};

module.exports = {
  name: 'swab_surge_screen',
  title: 'Swab and surge pressure while tripping',
  description: 'Swab/surge pressure, EMW, max trip speeds; pore/fracture window.',
  inputSchema,
  crossCheck,
  compute,
  portedFrom: [
    'digitalmodel.well.drilling.swab_surge.SwabSurge.evaluate',
    'digitalmodel.well.drilling.swab_surge.SwabSurge.max_safe_trip_speed',
  ],
  source: 'mcp-server/tools/swab-surge-screen.js',
  links: {},
  example: EXAMPLE,
  evidence: {
    checked_against: {
      check_kind: 'hand calculation only',
      comparator: 'The tool example worked by hand: Kc + 25 / (72.25 - 25) = 0.979101, V_e = 88.119 ft/min, '
        + 'dp = (30 x 88.119 / (59850 x 3.5^2) + 15 / (200 x 3.5)) x 10,000 = 250.343 psi, dEMW 0.481 ppg. The golden '
        + 'cases use digitalmodel well.drilling.swab_surge for velocity, pressure, equivalent mud weights and laminar '
        + 'limits. The speed limits use the lower of each laminar limit and the critical trip speed calculated by hand. '
        + 'No published worked example is pinned.',
    },
    known_limits: [
      'Steady laminar Bingham-plastic friction only: acceleration, transient (acoustic) surge and gel breaking are '
        + 'not included, and they can raise the real peak pressure above this result.',
      FRICTION_LENGTH,
      'Laminar friction only. Turbulent flow raises the pressure above the laminar result, so the speed limits are '
        + 'capped at the laminar critical trip speed (annular Re 2,100, criterion assumed) and a faster trip speed is warned.',
      'Plastic viscosity must be positive. At zero viscosity the friction pressure for moving pipe is independent of speed.',
      'One pipe and hole size over the whole depth: the bottom-hole assembly and casing changes are not modelled.',
      'The clinging constant is an input (0.45 by default); the result depends on it directly.',
    ],
  },
  catalog: {
    label: { text: 'swab and surge pressure', intro: 'find the swab and surge pressure and the trip speed limits' },
    page: {
      summary: 'Swab and surge pressure, and the equivalent mud weight below the pipe, when pipe is pulled out of or '
        + 'run into a hole at a given speed; and the pulling-out and running-in speed limits that keep the '
        + 'bottom-hole pressure between the pore and fracture pressures when the mud weight starts inside that window. '
        + 'Burkhardt clinging constant with laminar Bingham-plastic annular friction, steady flow, screening level; '
        + 'the limits are capped at the speed where the annular flow leaves laminar.',
      basis: 'Burkhardt (1961), SPE-1546-G, as implemented by digitalmodel',
      example: '5-in drill pipe (4.276-in ID, closed end) is tripped at 90 ft/min in an 8.5-in hole at 10,000 ft '
        + 'TVD with 12 ppg mud, PV 30 cP and YP 15 (field units). Pore pressure is 11 ppg and fracture pressure '
        + '13.5 ppg EMW. Give the swab and surge pressures and the trip speed limits.',
    },
  },
};
