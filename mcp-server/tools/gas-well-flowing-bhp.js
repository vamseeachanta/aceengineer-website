'use strict';

// Flowing bottom-hole pressure of a dry-gas well by the average temperature and z method and by two-step
// Cullender-Smith. Port of digitalmodel.production_engineering.gas_well_bhp.gas_bhp_average_tz and
// gas_bhp_cullender_smith (digitalmodel #7836, #7877), with the same order of arithmetic, the same bisection and exact
// radians (the engine default). US field units, as the engine. Beyond the engine (after-merge read of website #596):
// e^s - 1 as expm1(s), a refusal when z <= 0 at a node the answer uses, and a refusal when a solved pressure does not
// satisfy its own equation. Both numerical faults are still in digitalmodel main at the time of writing.
const { RefusedInput } = require('./common');

const RANKINE = 460;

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
// exp(x) - 1 without cancellation: near horizontal s is about 1e-16 and exp(s) - 1 rounds to 0, dropping friction.
const exm1 = x => {
  const v = Math.expm1(x);
  if (!Number.isFinite(v)) throw new RefusedInput(OVERFLOW);
  return v;
};

// A solved pressure must satisfy its own equation; bisection can otherwise converge on a pole or a jump.
const RESIDUAL_TOL = 1e-9;
const NOT_SOLVED = 'The pressure equation has no root in the bracket that satisfies it';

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

// The correlation can turn negative (just above Tpr 0.92 at moderate Ppr; above Tpr 2.59 at high Ppr, where C < 0).
// Bisection may probe such pressures on its way, but every z the answer is built on must be positive: with z <= 0,
// p/(zT) changes sign and the Cullender-Smith step can converge on a pole instead of a root. The refusal gives no
// direction: at high Tpr a hotter well or a lighter gas makes z more negative, near Tpr 0.92 it makes it less negative.
function zPositive(tR, p, tpc, ppc) {
  const z = zBrillBeggs(tR, p, tpc, ppc);
  if (!(z > 0)) {
    throw new RefusedInput(`Brill-Beggs z is not positive (${z.toFixed(4)}) at Tpr ${(tR / tpc).toFixed(4)}, Ppr `
      + `${(p / ppc).toFixed(4)}; check the input conditions (gas_sg, wht_f, bht_f, whp_psia, md_ft) and use a z `
      + 'correlation valid at this temperature and pressure');
  }
  return z;
}

const moodyFullyRough = e => pw(1 / (1.74 - 2 * Math.log10(2 * e)), 2);

// gas_well_bhp._bisect.
function bisect(fn, lo0, hi0) {
  let lo = lo0;
  let hi = hi0;
  let fLo = fn(lo);
  if (fLo === 0) return lo;
  if ((fLo > 0) === (fn(hi) > 0)) throw new RefusedInput('no root in the pressure bracket [p_upper, 10 p_hf + 5000]');
  for (let i = 0; i < 200; i += 1) {
    const mid = 0.5 * (lo + hi);
    const fMid = fn(mid);
    if ((fMid > 0) === (fLo > 0)) {
      lo = mid;
      fLo = fMid;
    } else {
      hi = mid;
    }
    if (hi - lo <= 1e-12 * hi) break;
  }
  return 0.5 * (lo + hi);
}

const positive = (max, description) => ({ type: 'number', exclusiveMinimum: 0, maximum: max, description });
const fahrenheit = description => ({ type: 'number', minimum: -100, maximum: 500, description });

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['gas_sg', 'tubing_id_in', 'rel_roughness', 'md_ft', 'inclination_deg', 'whp_psia', 'wht_f', 'bht_f', 'rate_mmscfd'],
  properties: {
    gas_sg: positive(2, 'Gas SG, air = 1 [-]'),
    tubing_id_in: positive(12, 'Tubing ID [in]'),
    rel_roughness: { type: 'number', exclusiveMinimum: 0, exclusiveMaximum: 0.5, description: 'e/d [-]' },
    md_ft: positive(40000, 'Measured depth [ft]'),
    inclination_deg: { type: 'number', minimum: 0, exclusiveMaximum: 90, description: 'From vertical [deg]' },
    whp_psia: positive(20000, 'Flowing WHP [psia]'),
    wht_f: fahrenheit('Wellhead T [degF]'),
    bht_f: fahrenheit('Bottom-hole T [degF]'),
    rate_mmscfd: { type: 'number', minimum: 0, maximum: 500, description: 'Gas rate [MMscf/d]' },
  },
};

// gas_well_bhp._z_brill_beggs refuses Tpr <= 0.92; the coldest temperature on the profile is checked before the solve,
// and the refusal names that end (the wellhead when both are equal).
function crossCheck(a) {
  const [, tpc] = standing(a.gas_sg);
  const field = a.bht_f < a.wht_f ? 'bht_f' : 'wht_f';
  const t = (a[field] + RANKINE) / tpc;
  if (t <= 0.92) return `${field}: Brill-Beggs z needs Tpr > 0.92, got ${t.toFixed(4)} (raise the temperature or lower gas_sg)`;
  return null;
}

function compute(a) {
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
    return pWf * pWf - (ex(s) * pHf * pHf + (6.67e-4 * exm1(s) * f * qM * qM * z * z * tAvg * tAvg) / (pw(d, 5) * cosT));
  };
  const pwfAtz = bisect(residual, pHf, hi);
  const [zAvg, s] = terms(pwfAtz, zPositive);
  if (!(Math.abs(residual(pwfAtz)) <= RESIDUAL_TOL * pwfAtz * pwfAtz)) throw new RefusedInput(NOT_SOLVED);

  // gas_bhp_cullender_smith.
  const friction = (0.6666 * f * q * q) / pw(d, 5);
  const tMf = 0.5 * (a.wht_f + a.bht_f);
  const integrand = (p, tF, zOf = zBrillBeggs) => {
    const T = tF + RANKINE;
    const x = p / (zOf(T, p, tpc, ppc) * T);
    return x / (0.001 * cosT * x * x + friction);
  };
  const rhs = 18.75 * sg * L;
  // Each step must satisfy (p_lo - p_up)(I_lo + I_up) = 18.75 sg L, to RESIDUAL_TOL plus what the bisection's own
  // resolution (5e-13 p_lo) can move it, with a margin of 20; at a pole of the step function it misses by the whole
  // right side. The method text states this allowance; a test pins a case where it, not RESIDUAL_TOL, admits the answer.
  const solved = (pLo, pUp, iLo, iUp) => {
    const miss = Math.abs((pLo - pUp) * (iLo + iUp) - rhs);
    if (!(miss <= RESIDUAL_TOL * rhs + 1e-11 * pLo * Math.abs(iLo + iUp))) throw new RefusedInput(NOT_SOLVED);
  };
  const iHf = integrand(pHf, a.wht_f, zPositive);
  const pMf = bisect(p => p - pHf - rhs / (integrand(p, tMf) + iHf), pHf, hi);
  const iMf = integrand(pMf, tMf, zPositive);
  solved(pMf, pHf, iMf, iHf);
  const pWf = bisect(p => p - pMf - rhs / (integrand(p, a.bht_f) + iMf), pMf, hi);
  const iWf = integrand(pWf, a.bht_f, zPositive);
  solved(pWf, pMf, iWf, iMf);
  const zWf = zPositive(a.bht_f + RANKINE, pWf, tpc, ppc);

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
  return {
    result,
    method: 'Standing pseudo-criticals Ppc = 677 + 15 sg - 37.5 sg^2, Tpc = 168 + 325 sg - 12.5 sg^2; Brill-Beggs z (A term '
      + 'ending in -0.101); fully rough Moody f = [1/(1.74 - 2 log10(2 e/d))]^2. Average T-z: s = 0.0375 sg L cos(theta)/(T z), '
      + 'p_wf^2 = e^s p_hf^2 + 6.67e-4 (e^s - 1) f q_M^2 z^2 T^2/(d^5 cos(theta)) at the mean temperature and mean pressure, '
      + 'q_M in Mscf/d. Cullender-Smith: I = (p/(zT))/(0.001 cos(theta) (p/(zT))^2 + 0.6666 f q^2/d^5), two steps with a '
      + 'mid-depth node, p_lo - p_up = 18.75 sg L/(I_lo + I_up). Each implicit pressure by bisection on [p_upper, 10 p_hf + 5000], '
      + 'refused unless it satisfies its equation: the average T-z equation to 1e-9 p_wf^2, each Cullender-Smith step to '
      + '1e-9 x 18.75 sg L plus 1e-11 p_lo |I_lo + I_up|, the bisection\'s pressure resolution (5e-13 p, half its '
      + 'last bracket) times the slope of the step equation, with a margin of 20. Near horizontal at low rate the step '
      + 'is small, I is large and that allowance dominates (golden case 1 at 89.99 deg and zero rate: the second step misses by 2.1e-8 relative, inside '
      + 'an allowance of 6.7e-7). e^s - 1 is evaluated as expm1(s).',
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
      'Brill-Beggs z needs a reduced temperature above 0.92 and a positive z at every node the answer uses; pressures are bracketed between the upper node and 10 p_hf + 5000 psia.',
      'No liquid loading, no condensate, no non-Darcy or kinetic-energy terms.',
    ],
    warnings: ['The published sources of both methods and of the Brill-Beggs -0.101 term are not confirmed (digitalmodel #7836).'],
  };
}

// digitalmodel #7836 golden case 1 (synthetic inputs).
const EXAMPLE = {
  gas_sg: 0.65, tubing_id_in: 2.441, rel_roughness: 0.0007, md_ft: 8000, inclination_deg: 0, whp_psia: 1000, wht_f: 120,
  bht_f: 180, rate_mmscfd: 3,
};

module.exports = {
  name: 'gas_well_flowing_bhp',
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
