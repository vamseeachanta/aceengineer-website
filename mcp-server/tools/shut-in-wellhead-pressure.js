'use strict';

// Shut-in wellhead pressure of a static real-gas column, from the bottom-hole pressure, the temperatures, the depth
// and the gas composition. Port of digitalmodel.well.gas_column.pseudo_criticals and pressure_profile (digitalmodel
// #7827: #7881, #7928, #7943), which call production_engineering.gas_pvt.z_hall_yarborough. The order of arithmetic
// follows them. US field units, as the engine.
const { RefusedInput } = require('./common');

const RANKINE_OFFSET = 459.67;
const R_PSIA_FT3 = 10.732;
const AIR_MW = 28.96;
// Step iteration: stop when the pressure changes by at most this fraction of the step's starting pressure.
const STEP_REL_TOL = 1e-12;
const STEP_MAX_ITER = 100;
// Column refinement: the wellhead pressure of n steps must agree with that of 2n steps to this fraction. The step is
// second order, so once n is in the asymptotic range the error of n steps is about 4/3 of that difference (6.7e-7).
// This is a check, not a bound: a coarse column can agree by chance (see known_limits).
const COLUMN_REL_TOL = 5e-7;
const COLUMN_MAX_STEPS = 65536;

// gas_column.CRITICAL_PROPERTIES: Tc degR, Pc psia, M lb/lbmol, as given in digitalmodel issue 7827. Assumed: an older
// GPSA Engineering Data Book physical constants table; the table and its edition have not been seen.
const CRITICAL = {
  N2: [227.29, 493.0, 28.016],
  C1: [343.91, 673.1, 16.042],
  CO2: [547.49, 1073.0, 44.01],
  C2: [550.01, 709.8, 30.068],
  H2S: [672.39, 1306.0, 34.076],
  C3: [665.95, 617.4, 44.094],
  iC4: [734.65, 529.1, 58.12],
  nC4: [765.31, 550.7, 58.12],
  iC5: [828.69, 483.0, 72.146],
  nC5: [845.19, 489.5, 72.146],
  C6: [913.79, 440.0, 86.172],
};
const NAMES = Object.keys(CRITICAL);

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['composition', 'p_bh_psia', 't_bh_f', 't_s_f', 'tvd_ft'],
  properties: {
    composition: {
      type: 'object',
      additionalProperties: false,
      properties: Object.fromEntries(NAMES.map(n => [n, {
        type: 'number', minimum: 0, maximum: 100, description: '[-]',
      }])),
      description: 'Mole fraction or % per component, normalised; C7+ is refused',
    },
    p_bh_psia: { type: 'number', minimum: 14.7, maximum: 30000, description: 'Bottom-hole pressure [psia]' },
    t_bh_f: { type: 'number', minimum: -40, maximum: 600, description: 'Bottom-hole temperature [degF]' },
    t_s_f: { type: 'number', minimum: -40, maximum: 600, description: 'Surface temperature [degF]' },
    tvd_ft: { type: 'number', minimum: 0, maximum: 40000, description: 'True vertical depth of the gas column [ft]' },
    step_ft: { type: 'number', minimum: 10, maximum: 5000, description: 'Integration step, default 100 [ft]' },
  },
};

function crossCheck(a) {
  const total = Object.values(a.composition).reduce((s, v) => s + v, 0);
  if (!(total > 0)) return 'composition: must have a positive total';
  return null;
}

// gas_column.pseudo_criticals: Kay mixing with the Wichert-Aziz correction.
function pseudoCriticals(composition) {
  const entries = Object.entries(composition);
  const total = entries.reduce((s, [, v]) => s + v, 0);
  const y = entries.map(([k, v]) => [k, v / total]);
  const sum = j => y.reduce((s, [k, yi]) => s + yi * CRITICAL[k][j], 0);
  const tpc = sum(0);
  const ppc = sum(1);
  const mw = sum(2);
  const frac = name => (y.find(([k]) => k === name) || [null, 0])[1];
  const a = frac('CO2') + frac('H2S');
  const b = frac('H2S');
  const eps = 120 * (a ** 0.9 - a ** 1.6) + 15 * (b ** 0.5 - b ** 4);
  const tpcC = tpc - eps;
  const ppcC = (ppc * tpcC) / (tpc + b * (1 - b) * eps);
  return { tpc: tpcC, ppc: ppcC, mw, gamma: mw / AIR_MW, eps };
}

// gas_pvt.z_hall_yarborough: bracketed Newton on the reduced density Y, |F| < 1e-12, at most 100 iterations.
function zHallYarborough(tR, p, tpc, ppc) {
  const tpr = tR / tpc;
  const ppr = p / ppc;
  const t = 1 / tpr;
  const a = 0.06125 * t * Math.exp(-1.2 * (1 - t) ** 2);
  const b = t * (14.76 - 9.76 * t + 4.58 * t ** 2);
  const c = t * (90.7 - 242.2 * t + 42.4 * t ** 2);
  const d = 2.18 + 2.82 * t;
  const apr = a * ppr;
  const f = yv => -apr + (yv + yv ** 2 + yv ** 3 - yv ** 4) / (1 - yv) ** 3 - b * yv ** 2 + c * yv ** d;
  const df = yv => (1 + 4 * yv + 4 * yv ** 2 - 4 * yv ** 3 + yv ** 4) / (1 - yv) ** 4 - 2 * b * yv + c * d * yv ** (d - 1);
  let lo = 0;
  let hi = 1 - 1e-12;
  let yv = Math.min(Math.max(apr, 1e-12), 0.5);
  for (let i = 0; i < 100; i += 1) {
    const fy = f(yv);
    if (Math.abs(fy) < 1e-12) return apr / yv;
    if (fy < 0) lo = yv;
    else hi = yv;
    const slope = df(yv);
    let next = slope !== 0 ? yv - fy / slope : -1;
    if (!(lo < next && next < hi)) next = 0.5 * (lo + hi);
    yv = next;
  }
  throw new RefusedInput(`Hall-Yarborough root did not converge in 100 iterations (Tpr=${tpr.toPrecision(6)}, `
    + `Ppr=${ppr.toPrecision(6)})`);
}

function compute(a) {
  const { composition, p_bh_psia: pBh, t_bh_f: tBh, t_s_f: tS, tvd_ft: tvd } = a;
  const step = a.step_ft ?? 100;
  const pc = pseudoCriticals(composition);
  if (!(pc.tpc > 0 && pc.ppc > 0)) throw new RefusedInput('composition: the corrected pseudo-criticals are not positive');
  const range = { tprMin: Infinity, tprMax: -Infinity, pprMax: -Infinity };
  // gas_column.z_factor, with its range warning (assumed screening limits) collected over the column.
  const zf = (p, tF) => {
    const tpr = (tF + RANKINE_OFFSET) / pc.tpc;
    const ppr = p / pc.ppc;
    range.tprMin = Math.min(range.tprMin, tpr);
    range.tprMax = Math.max(range.tprMax, tpr);
    range.pprMax = Math.max(range.pprMax, ppr);
    return zHallYarborough(tF + RANKINE_OFFSET, p, pc.tpc, pc.ppc);
  };
  const gradient = (p, tF, z) => (p * pc.mw) / (z * R_PSIA_FT3 * (tF + RANKINE_OFFSET)) / 144;
  // gas_column.pressure_profile: bottom up, linear temperature, average-T average-Z step. Three departures from the
  // pinned engine (digitalmodel a21ee9dc): the step iteration stops when the
  // change is under STEP_REL_TOL of the pressure and keeps the new value, where the engine stops at an absolute
  // 0.1 psi and keeps the old one, an error that grows with the number of steps (101 psi low at 10 ft steps in
  // the example); a positive depth takes at least one step, where round(TVD/step) = 0 skipped the column; and
  // the step is refined until a half-step column agrees (below), where the engine keeps the requested step.
  const zBottom = zf(pBh, tBh);
  const gBottom = gradient(pBh, tBh, zBottom);
  // One column of n equal steps.
  const column = n => {
    let z1 = zBottom;
    let p1 = pBh;
    let t1 = tBh;
    const dz = tvd / n;
    for (let i = 1; i <= n; i += 1) {
      const t2 = tBh + ((tS - tBh) * i) / n;
      const tAvg = 0.5 * (t1 + t2) + RANKINE_OFFSET;
      let p2 = 0.8 * p1;
      let z2;
      let converged = false;
      for (let k = 0; k < STEP_MAX_ITER; k += 1) {
        z2 = zf(p2, t2);
        const pNew = p1 * Math.exp((-0.01875 * pc.gamma * dz) / (tAvg * 0.5 * (z1 + z2)));
        const change = Math.abs(pNew - p2);
        p2 = pNew;
        if (change <= STEP_REL_TOL * p1) {
          converged = true;
          break;
        }
      }
      if (!converged) {
        throw new RefusedInput(`The column step at ${(i * dz).toFixed(1)} ft from the bottom did not converge in `
          + `${STEP_MAX_ITER} iterations`);
      }
      p1 = p2;
      t1 = t2;
      z1 = zf(p2, t2);
    }
    return { p: p1, t: t1, z: z1 };
  };
  // Step refinement (review round 3, point 1): the column of n steps is kept only when the column of 2n steps gives
  // a wellhead pressure within COLUMN_REL_TOL of it; otherwise the step is halved. A coarse requested step therefore
  // cannot return an unconverged pressure: it is refined, with a warning, or refused past COLUMN_MAX_STEPS.
  const requested = tvd > 0 ? Math.max(1, Math.round(tvd / step)) : 0;
  let n = requested;
  let top = n > 0 ? column(n) : { p: pBh, t: tBh, z: zBottom };
  while (n > 0) {
    if (2 * n > COLUMN_MAX_STEPS) {
      throw new RefusedInput(`The column did not converge: ${n} and ${2 * n} steps would be needed to check it, above the `
        + `limit of ${COLUMN_MAX_STEPS} steps`);
    }
    const fine = column(2 * n);
    if (Math.abs(fine.p - top.p) <= COLUMN_REL_TOL * fine.p) break;
    n *= 2;
    top = fine;
  }
  const p1 = top.p;
  const t1 = top.t;
  const z1 = top.z;
  const result = {
    wellhead_pressure_psia: p1,
    tpc_corrected_r: pc.tpc,
    ppc_corrected_psia: pc.ppc,
    epsilon_r: pc.eps,
    mw: pc.mw,
    gamma_g: pc.gamma,
    z_bottom: zBottom,
    gradient_bottom_psi_ft: gBottom,
    z_top: z1,
    gradient_top_psi_ft: gradient(p1, t1, z1),
    column_steps: n,
  };
  if (!Object.values(result).every(Number.isFinite)) {
    throw new RefusedInput('The pressure falls outside the numeric range of this method');
  }
  const warnings = [];
  if (n > requested) {
    warnings.push(`The requested step of ${step} ft did not converge; the column was refined to ${n} steps of `
      + `${(tvd / n).toPrecision(4)} ft, where a half-step column agrees within 5e-7 of the wellhead pressure.`);
  }
  if (range.tprMin < 1.2 || range.tprMax > 3 || range.pprMax > 30) {
    warnings.push(`Hall-Yarborough outside the assumed screening limits 1.2 <= Tpr <= 3, Ppr <= 30: Tpr ${range.tprMin.toFixed(3)} `
      + `to ${range.tprMax.toFixed(3)}, Ppr up to ${range.pprMax.toFixed(2)} in this column.`);
  }
  return {
    result,
    method: 'Kay mixing Tpc = sum(y Tc), Ppc = sum(y Pc), M = sum(y M), gamma_g = M/28.96, with the Wichert-Aziz correction '
      + 'eps = 120 (A^0.9 - A^1.6) + 15 (B^0.5 - B^4), A = y_CO2 + y_H2S, B = y_H2S, T\'pc = Tpc - eps, '
      + 'P\'pc = Ppc T\'pc / (Tpc + B (1 - B) eps). Hall-Yarborough Z = a Ppr / Y. Gradient rho/144 with '
      + 'rho = p M / (Z 10.732 T_R). Static column bottom up in n = max(1, round(TVD/step)) steps (0 at zero depth), '
      + 'temperature linear: p2 = p1 exp(-0.01875 gamma_g dz / (T_avg Z_avg)), iterated from 0.8 p1 until the change is '
      + 'at most 1e-12 p1, keeping the last value; refused if 100 iterations do not get there. n is doubled until the '
      + 'wellhead pressure of 2n steps agrees with that of n within 5e-7 (warned when n grows; refused past 65536 steps).',
    references: [
      'Hall and Yarborough, Oil & Gas Journal, 18 June 1973 (not confirmed against the publication)',
      'Wichert and Aziz, Hydrocarbon Processing, May 1972 (not confirmed against the publication)',
      'Kay, Ind. Eng. Chem. 28 (1936) (not confirmed against the publication)',
      'Critical properties: assumed from an older GPSA Engineering Data Book physical constants table (table and edition not seen; values as in digitalmodel)',
      'Port of a legacy workbook method (digitalmodel issue 7827); golden cases from its macro functions with synthetic inputs',
    ],
    citations: [{
      code_id: 'digitalmodel', publisher: 'digitalmodel', revision: 'main',
      section: 'well.gas_column.pressure_profile',
      note: 'Average-temperature, average-Z static column; screening estimate. The references have not been checked against the publications.',
    }],
    assumptions: [
      'Dry static gas column from the bottom hole to the wellhead: no liquid, no flow, no condensate drop-out.',
      'Temperature linear with depth from t_bh_f to t_s_f.',
      'Composition values are normalised to 1, so mole fractions and mole percent give the same answer.',
      'degF to degR by 459.67 throughout; the source workbook used 459.69 in the density, 0.02 / 709.67 = 2.82e-5 relative at 250 degF.',
    ],
    validity_range: [
      'Assumed screening limits 1.2 <= Tpr <= 3 and Ppr <= 30 (the thresholds of the engine, not established as the Hall-Yarborough fit limits); a warning is given outside.',
      'Components N2, CO2, H2S and C1 to C6 only; C7+ is out of scope.',
      'Screening estimate for burst and containment loads; not a well-test interpretation.',
    ],
    warnings,
  };
}

// digitalmodel issue 7827 golden case 1 (mol %).
const EXAMPLE = {
  composition: { N2: 1, C1: 90, CO2: 2, C2: 4, C3: 2, iC4: 0.5, nC4: 0.5 },
  p_bh_psia: 10000,
  t_bh_f: 250,
  t_s_f: 60,
  tvd_ft: 15000,
};

module.exports = {
  name: 'shut_in_wellhead_pressure',
  title: 'Shut-in wellhead pressure of a real-gas column (Hall-Yarborough)',
  listTitle: 'Shut-in wellhead pressure',
  description: 'Shut-in wellhead pressure of a static gas column, Hall-Yarborough Z.',
  inputSchema,
  crossCheck,
  compute,
  portedFrom: ['digitalmodel.well.gas_column.pseudo_criticals', 'digitalmodel.well.gas_column.pressure_profile'],
  source: 'mcp-server/tools/shut-in-wellhead-pressure.js',
  links: {},
  example: EXAMPLE,
  evidence: {
    checked_against: {
      check_kind: 'independent code',
      comparator: 'The three golden cases of digitalmodel issue 7827, from a re-implementation of the legacy workbook macros with '
        + 'synthetic inputs: Tpc\', Ppc\', gamma_g and the bottom Z agree to 1e-6 relative and the wellhead pressure to 2e-5 '
        + '(case 1: 8049.4867 against 8049.4289 psia; the workbook stops each step at 0.1 psi). A fourth-order Runge-Kutta '
        + 'integration of the same ODE gives 8049.4861 psia (7.3e-8). Parity with digitalmodel well.gas_column (a21ee9dc): '
        + '7 cases, 77 values. The pseudo-criticals and bottom values agree within 1e-9 relative. Wellhead pressure, top Z and '
        + 'top gradient drift by design (digitalmodel#9731). The workbook and the engine share the method, so neither checks '
        + 'it against Hall and Yarborough (1973) or the Standing-Katz chart.',
    },
    known_limits: [
      'Hall and Yarborough, Wichert and Aziz and Kay are not confirmed against the publications; the critical properties are assumed to come from an older GPSA table (not seen).',
      'Dry static column with linear temperature: liquid, condensate drop-out and flow are not covered; C7+ is refused.',
      'The range 1.2 <= Tpr <= 3, Ppr <= 30 is an assumed screening limit, not established as the Hall-Yarborough fit range; outside it a warning is given.',
      'The coefficient 0.01875 is the method coefficient, as in SoCalGas Gas Standard 224.070, section 4.3.1; '
        + '28.96 / (10.732 x 144) = 0.0187394 is 0.057 % lower and gives 1.06 psi (1.3e-4) more at the wellhead in the example.',
      'Average-temperature, average-Z steps, second order: a requested step is halved until a half-step column agrees '
        + 'within 5e-7; a column that never agrees is refused. This is a check, not a bound. Against an RK4 integration '
        + 'at 10 to 5000 ft steps, 135 random columns inside the screening limits with temperature gradients up to '
        + '0.05 degF/ft were within 7e-7 (largest 6.7e-7); a steep 0.36 degF/ft column of 623 ft was 2.6e-6 high at '
        + '250 ft steps, where 2 and 4 steps agree by chance.',
    ],
  },
  catalog: {
    label: { text: 'shut-in wellhead pressure of a gas column', intro: 'estimate the shut-in wellhead pressure of a gas well' },
    page: {
      summary: 'Shut-in wellhead pressure of a static gas column from the bottom-hole pressure, temperatures, depth and gas '
        + 'composition: Kay pseudo-criticals with the Wichert-Aziz sour correction, Hall-Yarborough Z and a stepwise '
        + 'average-temperature, average-Z column. Screening estimate.',
      basis: 'Hall-Yarborough Z and Wichert-Aziz correction, references not confirmed, as implemented by digitalmodel',
      example: 'A 15,000 ft gas well, 90 % methane, has 10,000 psia at the bottom at 250 degF and 60 degF at surface. What is the shut-in wellhead pressure?',
    },
  },
};
