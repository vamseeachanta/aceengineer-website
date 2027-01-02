'use strict';

// Well operating point where inflow (IPR) meets outflow (VLP). Port of digitalmodel.production_engineering:
// ipr_models.LinearIpr, VogelIpr (qmax given), FetkovichIpr,
// vlp_correlations.simplified_homogeneous_pwf and nodal_solver.NodalSolver.solve. The root finder is a line-for-line
// port of SciPy's brentq (scipy/optimize/Zeros/brentq.c), so both engines take the same steps.
// CompositeIpr is not offered: its flowing pressure comes from an inner brentq with xtol 0.1 psi.
const { RefusedInput } = require('./common');
const { validate } = require('../validate');

// vlp_correlations constants.
const G_FT_S2 = 32.174;
const BBL_TO_FT3 = 5.615;
const SCF_PER_MSCF = 1000.0;
const DAY_TO_SECOND = 86400.0;
const Z_GAS = 0.85;
const VISC_CP = 2.0;

// nodal_solver._QUALITY_BOUNDS and _classify_confidence.
const BOUNDS = { Green: 0.05, Amber: 0.15, Red: 0.30 };
function confidenceOf(score) {
  if (score === undefined) return 'Amber';
  if (score >= 80) return 'Green';
  if (score >= 50) return 'Amber';
  return 'Red';
}

// SciPy brentq with xtol 1e-10, rtol 4 eps, maxiter 100, as nodal_solver calls it.
function brentq(f, xa, xb, xtol = 1e-10, rtol = 8.881784197001252e-16, iter = 100) {
  let xpre = xa;
  let xcur = xb;
  let xblk = 0;
  let fblk = 0;
  let spre = 0;
  let scur = 0;
  let fpre = f(xpre);
  let fcur = f(xcur);
  const neg = x => x < 0 || Object.is(x, -0);
  if (fpre === 0) return xpre;
  if (fcur === 0) return xcur;
  if (neg(fpre) === neg(fcur)) throw new RefusedInput('f(a) and f(b) must have different signs');
  for (let i = 0; i < iter; i += 1) {
    if (fpre !== 0 && fcur !== 0 && neg(fpre) !== neg(fcur)) {
      xblk = xpre;
      fblk = fpre;
      spre = xcur - xpre;
      scur = spre;
    }
    if (Math.abs(fblk) < Math.abs(fcur)) {
      xpre = xcur; xcur = xblk; xblk = xpre;
      fpre = fcur; fcur = fblk; fblk = fpre;
    }
    const delta = (xtol + rtol * Math.abs(xcur)) / 2;
    const sbis = (xblk - xcur) / 2;
    if (fcur === 0 || Math.abs(sbis) < delta) return xcur;
    if (Math.abs(spre) > delta && Math.abs(fcur) < Math.abs(fpre)) {
      let stry;
      if (xpre === xblk) {
        stry = -fcur * (xcur - xpre) / (fcur - fpre);
      } else {
        const dpre = (fpre - fcur) / (xpre - xcur);
        const dblk = (fblk - fcur) / (xblk - xcur);
        stry = -fcur * (fblk * dblk - fpre * dpre) / (dblk * dpre * (fblk - fpre));
      }
      if (2 * Math.abs(stry) < Math.min(Math.abs(spre), 3 * Math.abs(sbis) - delta)) {
        spre = scur;
        scur = stry;
      } else {
        spre = sbis;
        scur = sbis;
      }
    } else {
      spre = sbis;
      scur = sbis;
    }
    xpre = xcur;
    fpre = fcur;
    if (Math.abs(scur) > delta) xcur += scur;
    else xcur += (sbis > 0 ? delta : -delta);
    fcur = f(xcur);
  }
  throw new RefusedInput('the operating-point search did not converge in 100 iterations');
}

// ipr_models: each model returns { flowRate(pwf), flowingPressure(q), rateBasis, qmax }.
function iprOf(a) {
  const pr = a.pr_psi;
  if (a.ipr_model === 'linear') {
    const pi = a.pi_bopd_psi;
    return {
      rateBasis: 'liquid',
      flowRate: pwf => Math.max(0, pi * Math.max(0, pr - pwf)),
      flowingPressure: q => pr - q / pi,
    };
  }
  if (a.ipr_model === 'vogel') {
    const qmax = a.qmax_bopd;
    const rateBasis = 'liquid';
    return {
      rateBasis,
      qmax,
      flowRate: pwf => {
        const ratio = Math.max(0, Math.min(1, pwf / pr));
        return Math.max(0, qmax * (1.0 - 0.2 * ratio - 0.8 * ratio ** 2));
      },
      flowingPressure: q => {
        const c = q / qmax - 1.0;
        const disc = 0.2 ** 2 - 4 * 0.8 * c;
        if (disc < 0) return 0;
        const x = (-0.2 + Math.sqrt(disc)) / (2 * 0.8);
        return Math.max(0, Math.min(pr, x * pr));
      },
    };
  }
  // fetkovich
  const C = a.c_coeff;
  const n = a.n_exponent;
  return {
    rateBasis: 'liquid',
    flowRate: pwf => C * Math.max(0, pr ** 2 - pwf ** 2) ** n,
    flowingPressure: q => {
      if (q <= 0) return pr;
      const dp2 = (q / C) ** (1.0 / n);
      return Math.sqrt(Math.max(0, pr ** 2 - dp2));
    },
  };
}

// vlp_correlations._friction_factor (Churchill 1977).
function friction(re, rr) {
  if (re < 2100) return 64.0 / re;
  const A = (-2.457 * Math.log((7.0 / re) ** 0.9 + 0.27 * rr)) ** 16;
  const B = (37530.0 / re) ** 16;
  return 8.0 * ((8.0 / re) ** 12 + (A + B) ** (-1.5)) ** (1.0 / 12.0);
}

// vlp_correlations.simplified_homogeneous_pwf for gross liquid rate qL.
function vlpPwf(a, qL) {
  const wc = a.watercut;
  const oilDensity = (141.5 / (131.5 + a.oil_api)) * 62.4;
  const waterDensity = 62.4;
  const tR = a.temp_f + 459.67;
  const rhoLiq = oilDensity * (1.0 - wc) + waterDensity * wc;
  const pwfEst = a.whp_psi + rhoLiq * a.depth_ft / 144.0;
  const pAvg = (a.whp_psi + pwfEst) / 2.0;
  const qO = qL * (1.0 - wc);
  const qGMscfd = qO * a.gor_scf_bbl / 1000.0;
  // _in_situ_mixture_density at the average pressure.
  const qLFt3 = qL * BBL_TO_FT3;
  const qGScf = qGMscfd * SCF_PER_MSCF;
  const qGFt3 = qGScf * (14.7 / pAvg) * (tR / 519.67) * Z_GAS;
  const total = qLFt3 + qGFt3;
  const lambda = total > 0 ? qLFt3 / total : 1.0;
  const rhoGas = pAvg * (a.gas_gravity * 28.97) / (Z_GAS * 10.73 * tR);
  const hl = lambda > 0 ? Math.min(1.0, Math.max(lambda, lambda ** 0.85)) : 1.0;
  const rhoMix = rhoLiq * hl + rhoGas * (1.0 - hl);
  // Velocity, friction and the two pressure terms.
  const dFt = a.tubing_id_in / 12.0;
  const area = Math.PI * dFt ** 2 / 4.0;
  const qLFt3s = qL * BBL_TO_FT3 / DAY_TO_SECOND;
  const qGFt3s = qGMscfd * SCF_PER_MSCF * (14.7 / pAvg) * ((a.temp_f + 459.67) / 519.67) * 0.85 / DAY_TO_SECOND;
  const vm = (qLFt3s + qGFt3s) / area;
  let f = 0.0;
  if (vm !== 0) {
    const re = rhoMix * vm * dFt / (VISC_CP * 6.72e-4);
    f = friction(re, a.roughness_in / a.tubing_id_in);
  }
  const dpH = rhoMix * a.depth_ft / 144.0;
  const dpF = f * rhoMix * vm ** 2 * a.depth_ft / (2.0 * G_FT_S2 * dFt * 144.0);
  return { pwf: Math.max(a.whp_psi, a.whp_psi + dpH + dpF), rhoMix, holdup: hl, vm, f };
}

const num = (description, extra = {}) => ({ type: 'number', description, ...extra });
const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['ipr_model', 'pr_psi', 'depth_ft', 'tubing_id_in', 'roughness_in', 'oil_api', 'gas_gravity',
    'temp_f', 'watercut', 'gor_scf_bbl', 'whp_psi'],
  properties: {
    ipr_model: { type: 'string', enum: ['linear', 'vogel', 'fetkovich'] },
    pr_psi: num('Pr [psi]', { exclusiveMinimum: 0 }),
    pi_bopd_psi: num('PI [bbl/d/psi]', { exclusiveMinimum: 0 }),
    qmax_bopd: num('Gross liquid at Pwf = 0 [bbl/d]', { exclusiveMinimum: 0 }),
    c_coeff: num('C [bbl/d/psi^2n]', { exclusiveMinimum: 0 }),
    n_exponent: num('n [-]', { exclusiveMinimum: 0 }),
    depth_ft: num('TVD [ft]', { exclusiveMinimum: 0 }),
    tubing_id_in: num('ID [in]', { exclusiveMinimum: 0 }),
    roughness_in: num('e [in]', { minimum: 0 }),
    oil_api: num('[degAPI]', { exclusiveMinimum: 0 }),
    gas_gravity: num('Gas SG [-]', { exclusiveMinimum: 0 }),
    temp_f: num('T [degF]', { exclusiveMinimum: 0 }),
    watercut: num('WC (Vogel < 1) [-]', { minimum: 0 }),
    gor_scf_bbl: num('GOR [scf/STB]', { minimum: 0 }),
    whp_psi: num('WHP [psia]', { exclusiveMinimum: 0 }),
    test_quality_score: num('Score [-]', { minimum: 0 }),
  },
};

const NEEDS = {
  linear: ['pi_bopd_psi'],
  vogel: ['qmax_bopd'],
  fetkovich: ['c_coeff', 'n_exponent'],
};
const FOREIGN = {
  linear: ['qmax_bopd', 'c_coeff', 'n_exponent'],
  vogel: ['pi_bopd_psi', 'c_coeff', 'n_exponent'],
  fetkovich: ['pi_bopd_psi', 'qmax_bopd'],
};

// Both exports take a JSON object with finite numbers in inputSchema's units and
// only the selected model's parameters. Direct calls bypass the server's validator.
function crossCheck(a) {
  const invalid = validate(inputSchema, a);
  if (invalid) return invalid;
  // Range checks kept out of the schema to save list characters; the wording matches the schema refusals.
  const over = (k, max) => `${k}: must be at most ${max}, received ${Number(a[k].toPrecision(7))}`;
  if (a.depth_ft > 40000) return over('depth_ft', 40000);
  if (a.watercut > 1) return over('watercut', 1);
  if (a.ipr_model === 'vogel' && a.watercut === 1) return 'watercut: must be less than 1 for Vogel because it requires oil production';
  if (a.test_quality_score > 100) return over('test_quality_score', 100);
  const m = a.ipr_model;
  for (const k of FOREIGN[m]) if (a[k] !== undefined) return `${k}: not an input of the ${m} IPR`;
  for (const k of NEEDS[m] || []) if (a[k] === undefined) return `${k}: field required for the ${m} IPR`;
  return null;
}

function solve(a) {
  const ipr = iprOf(a);
  const fraction = ipr.rateBasis === 'oil' ? 1.0 - a.watercut : 1.0;
  const vlp = q => vlpPwf(a, q / fraction).pwf;
  const residual = q => ipr.flowingPressure(q) - vlp(q);
  // NodalSolver._find_bracket.
  const ceiling = 10000.0;
  let qHigh = Math.min(ceiling, ipr.flowRate(0.0) * 1.1);
  const qLow = Math.min(1e-10, qHigh / 2);
  const rLow = residual(qLow);
  const rHigh = residual(qHigh);
  if (rLow * rHigh > 0) {
    const step = Math.max(1, Math.trunc(qHigh / 20));
    let found = false;
    for (let qt = 10; qt < Math.trunc(qHigh); qt += step) {
      if (residual(qt) * rLow < 0) {
        qHigh = qt;
        found = true;
        break;
      }
    }
    if (!found) {
      throw new RefusedInput(`pr_psi or whp_psi: no IPR/VLP intersection for rates ${qLow} to ${qHigh.toFixed(1)} bopd: the well does not flow `
        + 'at this wellhead pressure, or the operating point lies above the 10 000 bopd search ceiling');
    }
  }
  const q = brentq(residual, qLow, qHigh);
  const pwf = vlp(q);
  const confidence = confidenceOf(a.test_quality_score);
  const u = BOUNDS[confidence];
  const at = vlpPwf(a, q / fraction);
  return {
    q_bopd: q,
    pwf_psi: pwf,
    q_low_bopd: q * (1.0 - u),
    q_high_bopd: q * (1.0 + u),
    confidence,
    q_uncertainty_fraction: u,
    q_liquid_bopd: q / fraction,
    aof_bopd: ipr.flowRate(0.0),
    drawdown_psi: a.pr_psi - pwf,
    mixture_density_lb_ft3: at.rhoMix,
    liquid_holdup: at.holdup,
    mixture_velocity_ft_s: at.vm,
    friction_factor: at.f,
  };
}

const VOGEL_LIMIT = 'Using Vogel with produced water is outside its published scope. This screening extension assumes '
  + 'qmax_bopd and the operating rate are gross liquid (oil plus water) at the supplied water cut. All-water flow is excluded.';

// Same domain as crossCheck, including a positive oil fraction for Vogel.
function compute(a) {
  const problem = crossCheck(a);
  if (problem) throw new RefusedInput(problem);
  const result = solve(a);
  const warnings = [
    'The outflow curve is a simplified homogeneous traverse, not Hagedorn-Brown, Beggs-Brill or any published '
      + 'correlation: one average-pressure step, holdup = lambda^0.85, z = 0.85, viscosity 2 cP, fresh water 62.4 lb/ft3. '
      + 'Use it for screening, not for design.',
    `The rate band (+/- ${100 * result.q_uncertainty_fraction} %) is a fixed band from the test quality class `
      + `(${result.confidence}), not a computed uncertainty.`,
  ];
  if (a.ipr_model === 'linear') {
    warnings.push('A linear PI holds only above the bubble point; check that the flowing pressure stays above it.');
  }
  if (a.ipr_model === 'vogel' && a.watercut > 0) warnings.push(VOGEL_LIMIT);
  return {
    result,
    method: 'Operating point where Pwf from the IPR equals Pwf from the VLP, found by Brent\'s method (SciPy brentq, xtol '
      + '1e-10 bbl/d). AOF is the rate at zero flowing pressure. With H = min(10000, 1.1 * AOF), '
      + 'the initial bracket is [min(1e-10, H/2), H] in bbl/d. '
      + 'If the endpoint residuals have the same sign, scan from 10 bbl/d while below trunc(H) in steps of '
      + 'max(1, trunc(H/20)) bbl/d. IPR: linear q = PI (Pr - Pwf); Vogel q/qmax = 1 - '
      + '0.2 (Pwf/Pr) - 0.8 (Pwf/Pr)^2 with qmax given; Fetkovich q = C (Pr^2 - Pwf^2)^n. VLP: '
      + 'hydrostatic first estimate, mixture density at the average pressure with in-situ gas volume (z = 0.85, '
      + '14.7 psia and 519.67 degR standard), holdup max(lambda, lambda^0.85), Churchill (1977) friction factor at 2 cP, '
      + 'Pwf = WHP + rho_m D/144 + f rho_m v_m^2 D/(2 g d 144). Confidence: Green >= 80 (+/-5 %), Amber 50 to below 80 or no score '
      + '(+/-15 %), Red < 50 (+/-30 %).',
    references: [
      'Vogel, J.V. (1968), Inflow Performance Relationships for Solution-Gas Drive Wells, JPT 20(1), 83-92, Eq. (1), p. 88',
      'Fetkovich, M.J. (1973), The Isochronal Testing of Oil Wells, SPE 4529',
      'Churchill, S.W. (1977), Friction-factor equation spans all fluid-flow regimes, Chem. Eng. 84(24)',
    ],
    citations: [{
      code_id: 'digitalmodel', publisher: 'digitalmodel', revision: '8b28895e6c3d0d9bc34f72f957f5a799946115cd',
      section: 'production_engineering.nodal_solver',
      note: 'The tool generated the golden cases using digitalmodel\'s simplified traverse. Only the gas-free linear example '
        + 'has an independent hand calculation. The Vogel equation checks inflow consistency only.',
    }],
    assumptions: [
      'Vertical tubing of one diameter; depth is true vertical depth; one mean temperature.',
      'Wellhead pressure is absolute; rates are surface rates.',
      a.ipr_model === 'vogel'
        ? 'Supply qmax_bopd as gross liquid (oil plus water) at zero flowing pressure. The tool assumes a constant water cut and reports gross liquid rate.'
        : 'The IPR rate is gross liquid (oil plus water).',
    ],
    validity_range: [
      'Screening only: no flow-pattern map, no slip correlation, no kinetic-energy or inclination term.',
      'Use linear PI above the bubble point. Vogel (1968, pp. 88 and 91) uses oil rate for solution-gas drive '
        + 'at or below the bubble point and excludes simultaneous flow of oil, gas and water.',
    ],
    warnings,
  };
}

// Hand check: single-phase liquid (GOR 0), linear IPR.
const EXAMPLE = {
  ipr_model: 'linear', pr_psi: 4000, pi_bopd_psi: 1, depth_ft: 8000, tubing_id_in: 2.441,
  roughness_in: 0.0006, oil_api: 35, gas_gravity: 0.65, temp_f: 150, watercut: 0, gor_scf_bbl: 0, whp_psi: 200,
};

module.exports = {
  name: 'nodal_analysis',
  listTitle: 'Nodal',
  title: 'Well operating point, IPR meets VLP',
  description: 'Well rate and Pwf, linear/Vogel/Fetkovich IPR vs tubing VLP.',
  inputSchema,
  crossCheck,
  compute,
  portedFrom: [
    'digitalmodel.production_engineering.nodal_solver.NodalSolver.solve',
    'digitalmodel.production_engineering.ipr_models.LinearIpr',
    'digitalmodel.production_engineering.ipr_models.VogelIpr',
    'digitalmodel.production_engineering.ipr_models.FetkovichIpr',
    'digitalmodel.production_engineering.vlp_correlations.simplified_homogeneous_pwf',
  ],
  source: 'mcp-server/tools/nodal-analysis.js',
  links: {},
  example: EXAMPLE,
  evidence: {
    checked_against: {
      check_kind: 'hand calculation only',
      comparator: 'For gas-free 35 degAPI oil, linear PI 1 bbl/d/psi, Pr 4000 psi and 8000 ft of 2.441 in tubing, '
        + 'static bottom-hole pressure is 200 + (141.5/166.5 x 62.4) x 8000/144 = 3146.146 psi. '
        + 'With Churchill friction the tool gives 835.546 bbl/d at Pwf 3164.454 psi. '
        + 'Solving q = 4000 - Pwf with Swamee-Jain friction gives 835.560571 bbl/d, 0.015014 bbl/d higher. '
        + 'The tool generated the golden cases. Separate parity cases compare with digitalmodel NodalSolver.solve. '
        + 'No published worked example is pinned.',
    },
    known_limits: [
      VOGEL_LIMIT,
      'The outflow curve is a simplified traverse, not a published multiphase correlation; at high GOR it can differ '
        + 'from Hagedorn-Brown or Beggs-Brill by more than the rate band.',
      'The composite (linear plus Vogel) IPR, the Vogel test-point calibration and a search ceiling other than 10 000 bbl/d are not offered.',
      'At high rate and GOR a higher wellhead pressure can raise the computed rate (one average-pressure step); '
        + 'digitalmodel gives the same values.',
      'The rate band is a fixed class band, not an uncertainty analysis.',
    ],
  },
  catalog: {
    label: { text: 'nodal analysis', intro: 'find an oil well\'s operating rate and flowing bottom-hole pressure' },
    page: {
      summary: 'Finds the rate and bottom-hole flowing pressure where the inflow curve (linear, Vogel or Fetkovich) meets '
        + 'a simplified homogeneous tubing traverse, with the drawdown, the open-flow rate and a rate band from the test '
        + 'quality.',
      basis: 'Vogel (1968) and Fetkovich (1973) inflow; a simplified homogeneous outflow traverse, as implemented by digitalmodel',
      example: 'Using the AceEngineer nodal analysis tool, what rate does a well with a PI of 1 bbl/d/psi and 4000 psi '
        + 'reservoir pressure make through 8000 ft of 2.441 in tubing at 200 psia wellhead pressure?',
    },
  },
};
