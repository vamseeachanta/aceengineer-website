'use strict';

// Flowing bottom-hole pressure of a dry-gas well by the average temperature and z method and by two-step
// Cullender-Smith. Port of digitalmodel.production_engineering.gas_well_bhp.gas_bhp_average_tz and
// gas_bhp_cullender_smith (digitalmodel #7836, #7877), with exact radians and US field units. The adapter confines
// Cullender-Smith to the physical branch and checks the effect of depth refinement on both approximations.
const { RefusedInput } = require('./common');

const RANKINE = 460;
const BISECTION_TOL = 1e-12;
const RESIDUAL_TOL = 1e-9;
const Z_ADVICE = 'Check the input conditions (gas_sg, wht_f, bht_f, whp_psia, md_ft) '
  + 'and use a z correlation valid at this temperature and pressure';

// Python float ** and math.exp raise OverflowError where JavaScript returns Infinity; the engine then refuses the input.
const OVERFLOW = 'The pressure falls outside the numeric range of this method';
const pw = (x, y) => {
  const v = x ** y;
  if (!Number.isFinite(v)) throw new RefusedInput(OVERFLOW);
  return v;
};
const ex = x => {
  const v = Math.exp(x);
  if (!Number.isFinite(v)) throw new RefusedInput(OVERFLOW);
  return v;
};

// gas_well_bhp._standing_pseudo_criticals: [Ppc psia, Tpc degR], Standing (1977).
const standing = sg => [677 + 15 * sg - 37.5 * sg * sg, 168 + 325 * sg - 12.5 * sg * sg];

// gas_well_bhp._z_brill_beggs, with the A term ending in -0.101 that the golden cases require.
function zBrillBeggs(tR, p, tpc, ppc) {
  const t = tR / tpc;
  const pr = p / ppc;
  if (t <= 0.92) throw new RefusedInput(`Brill-Beggs z needs Tpr > 0.92, got ${t.toFixed(4)}`);
  const a = 1.39 * Math.sqrt(t - 0.92) - 0.36 * t - 0.101;
  const b = ((0.62 - 0.23 * t) * pr + (0.066 / (t - 0.86) - 0.037) * pr * pr
    + (0.32 * pw(pr, 6)) / pw(10, 9 * (t - 1)));
  const c = 0.132 - 0.32 * Math.log10(t);
  const d = pw(10, 0.3106 - 0.49 * t + 0.1824 * t * t);
  return a + (1 - a) * ex(-b) + c * pw(pr, d);
}

// A trial can fall outside the positive-z region. Check the mean and wellhead directly.
// The Cullender-Smith product below requires positive integrands at both ends of each step.
function zPositive(tR, p, tpc, ppc) {
  const z = zBrillBeggs(tR, p, tpc, ppc);
  if (!(z > 0)) {
    throw new RefusedInput(`Brill-Beggs z is not positive (${z.toFixed(4)}) at Tpr ${(tR / tpc).toFixed(4)}, `
      + `Ppr ${(p / ppc).toFixed(4)}. ${Z_ADVICE}`);
  }
  return z;
}

const moodyFullyRough = e => pw(1 / (1.74 - 2 * Math.log10(2 * e)), 2);

// gas_well_bhp._bisect takes a pressure residual and positive, ordered pressure bounds in psia.
function bisect(fn, lo0, hi0) {
  let lo = lo0;
  let hi = hi0;
  let fLo = fn(lo);
  if (fLo === 0) return lo;
  if ((fLo > 0) === (fn(hi) > 0)) {
    throw new RefusedInput('No root found in the pressure bracket [p_upper, 10 p_hf + 5000]. '
      + 'Check whp_psia, md_ft, tubing_id_in and rate_mmscfd');
  }
  for (let i = 0; i < 200; i += 1) {
    const mid = 0.5 * (lo + hi);
    const fMid = fn(mid);
    if ((fMid > 0) === (fLo > 0)) {
      lo = mid;
      fLo = fMid;
    } else {
      hi = mid;
    }
    if (hi - lo <= BISECTION_TOL * hi) break;
  }
  return 0.5 * (lo + hi);
}

const positive = (max, description, title = description) => ({ type: 'number', exclusiveMinimum: 0, maximum: max, title, description });
const fahrenheit = description => ({ type: 'number', minimum: -100, maximum: 500, description });

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['gas_sg', 'tubing_id_in', 'rel_roughness', 'md_ft', 'inclination_deg', 'whp_psia', 'wht_f', 'bht_f', 'rate_mmscfd'],
  properties: {
    gas_sg: positive(2, 'Gas SG, air = 1 [-]', 'Air = 1 [-]'),
    tubing_id_in: positive(12, 'Tubing ID [in]', '[in]'),
    rel_roughness: { type: 'number', exclusiveMinimum: 0, exclusiveMaximum: 0.5, description: 'e/d [-]' },
    md_ft: positive(40000, 'Measured depth [ft]'),
    inclination_deg: { type: 'number', minimum: 0, exclusiveMaximum: 90, description: 'From vertical [deg]' },
    whp_psia: positive(20000, 'Flowing WHP [psia]', 'Flowing [psia]'),
    wht_f: fahrenheit('Wellhead T [degF]'),
    bht_f: fahrenheit('Bottom-hole T [degF]'),
    rate_mmscfd: { type: 'number', minimum: 0, maximum: 500, title: 'Gas [MMscf/d]', description: 'Gas rate [MMscf/d]' },
  },
};

// The server reads plain number text as a number (coerce.js), then validates all nine finite numbers against
// inputSchema before crossCheck and compute.
// The linear temperature profile is coldest at an endpoint. Name the wellhead on a tie.
function crossCheck(a) {
  const [, tpc] = standing(a.gas_sg);
  const field = a.bht_f < a.wht_f ? 'bht_f' : 'wht_f';
  const t = (a[field] + RANKINE) / tpc;
  if (t <= 0.92) return `${field}: Brill-Beggs z needs Tpr > 0.92, got ${t.toFixed(4)} (raise the temperature or lower gas_sg)`;
  return null;
}

// A checked well or a section of it, with a separate positive upstream pressure for Cullender-Smith.
function pressures(a, csHead = a.whp_psia) {
  const sg = a.gas_sg;
  const d = a.tubing_id_in;
  const L = a.md_ft;
  const pHf = a.whp_psia;
  const q = a.rate_mmscfd;
  const cosT = Math.cos((a.inclination_deg * Math.PI) / 180);
  const [ppc, tpc] = standing(sg);
  const f = moodyFullyRough(a.rel_roughness);
  const hi = 10 * pHf + 5000;

  // gas_bhp_average_tz.
  const tAvg = 0.5 * (a.wht_f + a.bht_f) + RANKINE;
  const qM = 1000 * q;
  const terms = (pWf, zOf = zBrillBeggs) => {
    const z = zOf(tAvg, 0.5 * (pHf + pWf), tpc, ppc);
    return [z, (0.0375 * sg * L * cosT) / (tAvg * z)];
  };
  const residual = pWf => {
    const [z, s] = terms(pWf);
    // Near horizontal, exp(s) can round to 1 while expm1(s) / cosT remains finite (digitalmodel #8753).
    return pWf * pWf - (ex(s) * pHf * pHf
      + (6.67e-4 * Math.expm1(s) * f * qM * qM * z * z * tAvg * tAvg) / (pw(d, 5) * cosT));
  };
  const pwfAtz = bisect(residual, pHf, hi);
  const [zAvg, s] = terms(pwfAtz, zPositive);
  if (!(Math.abs(residual(pwfAtz)) <= RESIDUAL_TOL * pwfAtz * pwfAtz)) {
    throw new RefusedInput('The average T-z result misses its pressure equation. Check whp_psia, md_ft and rate_mmscfd');
  }

  // gas_bhp_cullender_smith.
  const friction = (0.6666 * f * q * q) / pw(d, 5);
  const tMf = 0.5 * (a.wht_f + a.bht_f);
  const integrand = (p, tF, zOf = zBrillBeggs) => {
    const T = tF + RANKINE;
    const x = p / (zOf(T, p, tpc, ppc) * T);
    return x / (0.001 * cosT * x * x + friction);
  };
  const rhs = 18.75 * sg * L;
  // Bisect the product, which has no pole at I_lo + I_up = 0. A nonphysical trial
  // narrows the upper bracket. Reject convergence on that boundary instead of a root.
  const step = (pUp, iUp, tF) => {
    const equation = (p, i = integrand(p, tF)) =>
      iUp > 0 && i > 0 ? (p - pUp) * (i + iUp) - rhs : Infinity;
    const p = bisect(equation, pUp, 10 * csHead + 5000);
    const i = integrand(p, tF);
    // The extra allowance uses 1e-12 p times only the I_lo + I_up term of the slope.
    // It excludes (p_lo - p_up) dI_lo/dp, and matters when the pressure increment is small.
    if (!(Math.abs(equation(p, i)) <= RESIDUAL_TOL * rhs + BISECTION_TOL * p * (i + iUp))) {
      throw new RefusedInput(`No positive-z root satisfies the Cullender-Smith pressure step. ${Z_ADVICE}`);
    }
    return [p, i];
  };
  const iHf = integrand(csHead, a.wht_f, zPositive);
  const [pMf, iMf] = step(csHead, iHf, tMf);
  const [pWf, iWf] = step(pMf, iMf, a.bht_f);
  const zWf = zBrillBeggs(a.bht_f + RANKINE, pWf, tpc, ppc);

  const result = {
    pwf_atz_psia: pwfAtz,
    pwf_cs_psia: pWf,
    pmf_cs_psia: pMf,
    ppc_psia: ppc,
    tpc_r: tpc,
    f_moody: f,
    t_avg_r: tAvg,
    z_avg: zAvg,
    s,
    i_hf: iHf,
    i_mf: iMf,
    i_wf: iWf,
    z_wf: zWf,
  };
  if (!Object.values(result).every(Number.isFinite)) throw new RefusedInput(OVERFLOW);
  return result;
}

function compute(a) {
  const result = pressures(a);
  const warnings = ['The published sources of both methods and of the Brill-Beggs -0.101 term are not confirmed (digitalmodel #7836).'];
  // March the two methods independently along the same linear temperature profile.
  const n = 64;
  const segment = { ...a, md_ft: a.md_ft / n };
  let cs = a.whp_psia;
  try {
    for (let j = 1; j <= n; j += 1) {
      segment.bht_f = a.wht_f + (a.bht_f - a.wht_f) * j / n;
      const next = pressures(segment, cs);
      segment.whp_psia = next.pwf_atz_psia;
      cs = next.pwf_cs_psia;
      segment.wht_f = segment.bht_f;
    }
    const atzDiff = 100 * (result.pwf_atz_psia / segment.whp_psia - 1);
    const csDiff = 100 * (result.pwf_cs_psia / cs - 1);
    if (Math.abs(atzDiff) > 1 || Math.abs(csDiff) > 1) {
      warnings.push(`Depth refinement changes pressure by more than 1%. Relative to ${n} equal sections, `
        + `average T-z differs by ${atzDiff.toFixed(2)}% and Cullender-Smith by ${csDiff.toFixed(2)}%. Check with a finer pressure traverse.`);
    }
  } catch (err) {
    if (!(err instanceof RefusedInput)) throw err;
    warnings.push('Depth refinement failed. Check the pressure estimates with a finer pressure traverse.');
  }
  return {
    result,
    method: 'Standing pseudo-criticals Ppc = 677 + 15 sg - 37.5 sg^2, Tpc = 168 + 325 sg - 12.5 sg^2; Brill-Beggs z (A term '
      + 'ending in -0.101); fully rough Moody f = [1/(1.74 - 2 log10(2 e/d))]^2. Average T-z: s = 0.0375 sg L cos(theta)/(T z), '
      + 'p_wf^2 = e^s p_hf^2 + 6.67e-4 (e^s - 1) f q_M^2 z^2 T^2/(d^5 cos(theta)) at the mean temperature and mean pressure, '
      + 'q_M in Mscf/d. The friction term uses expm1(s) for e^s - 1 to retain precision near horizontal. '
      + 'Cullender-Smith: I = (p/(zT))/(0.001 cos(theta) (p/(zT))^2 + 0.6666 f q^2/d^5), two steps with a '
      + 'mid-depth node, (p_lo - p_up)(I_lo + I_up) = 18.75 sg L. Each implicit pressure by bisection on [p_upper, 10 p_hf + 5000]. '
      + `The absolute residual must be at most ${RESIDUAL_TOL} p_wf^2 for average T-z and ${RESIDUAL_TOL} x 18.75 sg L plus `
      + `${BISECTION_TOL} p_lo (I_lo + I_up) for each Cullender-Smith step. The extra term uses the bisection pressure tolerance `
      + 'times the I_lo + I_up term of the slope. At 89.99 deg and zero rate in golden case 1, the second step misses by '
      + '2.14e-8 relative to 18.75 sg L, within the allowance of 6.78e-8. '
      + `Each method is repeated over ${n} equal depth sections to check for pressure differences above 1%.`,
    references: [
      'Cullender and Smith (1956), Trans. AIME 207 (not confirmed)',
      'Katz et al. (1959), Handbook of Natural Gas Engineering, average temperature and z method (not confirmed)',
      'Guo, Lyons and Ghalambor (2007), Petroleum Production Engineering, ch. 4 (not confirmed)',
      'Standing (1977) pseudo-criticals; Brill and Beggs (1974) z-factor (not confirmed)',
    ],
    citations: [{
      code_id: 'digitalmodel', publisher: 'digitalmodel', revision: 'main',
      section: 'production_engineering.gas_well_bhp',
      note: 'Golden cases of digitalmodel #7836 come from the legacy workbooks\' own formulas with synthetic inputs.',
    }],
    assumptions: [
      'Single-phase dry gas; constant tubing diameter; linear temperature from wellhead to bottom; degR = degF + 460.',
      'Exact radians for the inclination; the legacy workbook used theta/57.3, which moves the bottom pressure by about 2e-6 relative at 20 deg.',
      'Fully rough friction factor, independent of the Reynolds number.',
    ],
    validity_range: [
      'The tool requires Tpr above 0.92 and positive Brill-Beggs z at the mean and each Cullender-Smith node. '
        + 'Pressures are bracketed between the upper node and 10 p_hf + 5000 psia.',
      'No liquid loading, no condensate, no non-Darcy or kinetic-energy terms.',
    ],
    warnings,
  };
}

// digitalmodel #7836 golden case 1 (synthetic inputs).
const EXAMPLE = {
  gas_sg: 0.65, tubing_id_in: 2.441, rel_roughness: 0.0007, md_ft: 8000, inclination_deg: 0, whp_psia: 1000, wht_f: 120,
  bht_f: 180, rate_mmscfd: 3,
};

module.exports = {
  name: 'gas_well_flowing_bhp',
  listTitle: 'Flowing BHP',
  title: 'Dry-gas well flowing bottom-hole pressure (average T-z, Cullender-Smith)',
  description: 'Dry-gas well flowing BHP psia from WHP and rate: average T-z and Cullender-Smith.',
  inputSchema,
  crossCheck,
  compute,
  portedFrom: [
    'digitalmodel.production_engineering.gas_well_bhp.gas_bhp_average_tz',
    'digitalmodel.production_engineering.gas_well_bhp.gas_bhp_cullender_smith',
  ],
  source: 'mcp-server/tools/gas-well-flowing-bhp.js',
  links: {},
  example: EXAMPLE,
  evidence: {
    checked_against: {
      check_kind: 'independent code',
      comparator: 'digitalmodel production_engineering.gas_well_bhp.gas_bhp_average_tz and gas_bhp_cullender_smith at eb2c8303 (5 parity cases), '
        + 'and the digitalmodel #7836 golden cases, which are the legacy workbook formulas with synthetic inputs. Case 1 (the tool example): '
        + 'Ppc 670.90625 psia, Tpc 373.96875 degR, f 0.018028, z_avg 0.888923, average T-z p_wf 1261.620214 psia, Cullender-Smith p_wf 1261.200936 psia '
        + '(golden fixture gas_well_flowing_bhp.json).',
    },
    known_limits: [
      'No field measurement or textbook example is compared: the check is against the workbook formulas, and the four method references are not confirmed against the sources.',
      'Single-phase dry gas: liquid loading, condensate, non-Darcy and kinetic-energy terms are not modelled; liquid in the tubing raises the real bottom-hole pressure above the result.',
      'Fully rough friction factor, independent of the Reynolds number: where the flow is not fully rough the friction loss, and so the flowing bottom-hole pressure, is understated.',
      'Standing pseudo-criticals from gas gravity with no correction for CO2, H2S or N2; Brill-Beggs z needs a reduced temperature above 0.92.',
      'Constant tubing diameter and a linear temperature from wellhead to bottom.',
    ],
  },
  catalog: {
    label: { text: 'gas well flowing bottom-hole pressure', intro: 'get the flowing bottom-hole pressure of a dry-gas well' },
    page: {
      summary: 'Flowing bottom-hole pressure of a dry-gas well from the wellhead pressure and gas rate, by the average '
        + 'temperature and z method and by two-step Cullender-Smith, with the intermediates of each.',
      basis: 'Cullender and Smith (1956) and the average T-z method, as implemented by digitalmodel',
      example: 'A dry-gas well flows 3 MMscf/d up 8000 ft of 2.441 in tubing at 1000 psia wellhead pressure. What is the '
        + 'flowing bottom-hole pressure?',
    },
  },
};
