'use strict';

// Power of one gas compressor stage, centrifugal (polytropic) and reciprocating (adiabatic), from the same suction
// and discharge conditions. Port of digitalmodel.production_engineering.gas_compressor.centrifugal_stage_power and
// reciprocating_stage_power (digitalmodel #7837), with gas_pvt.pseudo_critical_linear and gas_pvt.z_hall_yarborough,
// in US field units with degR = degF + 460 as in the legacy workbooks. Same order of operations as the engine.
const { RefusedInput } = require('./common');
const { validate } = require('../validate');

const RANKINE = 460;
const SEAL_ALLOWANCE_HP = 50;
const HEAT_WARNING = 'rec_heat_btu_d is not reported because the engine uses only half the temperature rise. '
  + 'Its fixed molar conversion also assumes a base of 14.7 psia and 60 degF.';

// gas_pvt.pseudo_critical_linear: [Tpc degR, Ppc psia].
const pseudoCriticalLinear = sg => [169 + 314 * sg, 708.75 - 57.5 * sg];

// gas_pvt.z_hall_yarborough: Newton on the reduced density Y from Y0 = A Ppr, bisection when a step leaves the bracket.
function zHallYarborough(tR, p, tpc, ppc) {
  const tpr = tR / tpc;
  const ppr = p / ppc;
  const t = 1 / tpr;
  const a = 0.06125 * t * Math.exp(-1.2 * (1 - t) ** 2);
  const b = t * (14.76 - 9.76 * t + 4.58 * t ** 2);
  const c = t * (90.7 - 242.2 * t + 42.4 * t ** 2);
  const d = 2.18 + 2.82 * t;
  const apr = a * ppr;
  const f = y => -apr + (y + y ** 2 + y ** 3 - y ** 4) / (1 - y) ** 3 - b * y ** 2 + c * y ** d;
  const df = y => (1 + 4 * y + 4 * y ** 2 - 4 * y ** 3 + y ** 4) / (1 - y) ** 4 - 2 * b * y + c * d * y ** (d - 1);
  let lo = 0;
  let hi = 1 - 1e-12;
  let y = Math.min(Math.max(apr, 1e-12), 0.5);
  for (let i = 0; i < 100; i += 1) {
    const fy = f(y);
    if (Math.abs(fy) < 1e-12) return apr / y;
    if (fy < 0) lo = y;
    else hi = y;
    const slope = df(y);
    let yNew = slope !== 0 ? y - fy / slope : -1;
    if (!(lo < yNew && yNew < hi)) yNew = 0.5 * (lo + hi);
    y = yNew;
  }
  throw new RefusedInput(`Hall-Yarborough z did not converge in 100 iterations (Tpr = ${tpr.toPrecision(6)}, `
    + `Ppr = ${ppr.toPrecision(6)})`);
}

const positive = (max, description, title = description) => ({ type: 'number', exclusiveMinimum: 0, maximum: max, title, description });
const fahrenheit = description => ({ type: 'number', minimum: -100, maximum: 500, description });

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['rate_mmscfd', 'suction_t_f', 'suction_p_psia', 'discharge_p_psia', 'gas_sg', 'k_ratio', 'reciprocating_efficiency'],
  properties: {
    rate_mmscfd: positive(2000, 'Gas rate at base conditions [MMscf/d]', 'Gas [MMscf/d]'),
    suction_t_f: fahrenheit('Suction temperature [degF]'),
    suction_p_psia: positive(10000, 'Suction pressure [psia]', 'Suction [psia]'),
    discharge_p_psia: positive(20000, 'Discharge pressure [psia]', 'Discharge [psia]'),
    gas_sg: positive(2, 'Gas SG, air = 1 [-]', 'Air = 1 [-]'),
    k_ratio: { type: 'number', exclusiveMinimum: 1, maximum: 2, description: 'cp/cv at suction [-]' },
    reciprocating_efficiency: positive(1, 'Overall efficiency of the reciprocating stage [-]', 'Overall efficiency [-]'),
    base_t_f: { ...fahrenheit('Base temperature, default 60 [degF]'), default: 60 },
    base_p_psia: { ...positive(20, 'Base pressure, default 14.7 [psia]'), default: 14.7 },
  },
};

// Assumed range of the Hall-Yarborough fit (no published statement of it was confirmed): Tpr 1 to 3, Ppr up to 24.
const RANGE = { tprMin: 1, tprMax: 3, pprMax: 24 };
const RANGE_TEXT = `reduced temperatures of ${RANGE.tprMin} to ${RANGE.tprMax} and reduced pressures up to ${RANGE.pprMax}`;

// Finite numbers within inputSchema (validate runs first). Below Tpr 1 at suction the gas may be a dense liquid.
function crossCheck(a) {
  if (!(a.discharge_p_psia > a.suction_p_psia)) {
    return `discharge_p_psia: must exceed suction_p_psia (${a.suction_p_psia} psia)`;
  }
  const tpr = (a.suction_t_f + RANKINE) / pseudoCriticalLinear(a.gas_sg)[0];
  if (tpr < RANGE.tprMin) {
    return `suction_t_f: the suction reduced temperature is ${tpr.toFixed(4)}, below the assumed Hall-Yarborough `
      + `limit of ${RANGE.tprMin} (raise suction_t_f or lower gas_sg)`;
  }
  return null;
}

// The [Tpr, Ppr] states at which z is evaluated: suction, first-pass discharge and base.
function outOfRange(a, r) {
  const states = [
    ['suction', a.suction_t_f, a.suction_p_psia],
    ['discharge', r.cen_t2_first_f, a.discharge_p_psia],
    ['base', a.base_t_f ?? 60, a.base_p_psia ?? 14.7],
  ];
  return states
    .map(([name, tF, p]) => [name, (tF + RANKINE) / r.tpc_linear_r, p / r.ppc_linear_psia])
    .filter(([, tpr, ppr]) => tpr < RANGE.tprMin || tpr > RANGE.tprMax || ppr > RANGE.pprMax)
    .map(([name, tpr, ppr]) => `${name} (Tpr ${tpr.toFixed(3)}, Ppr ${ppr.toFixed(3)})`);
}

// Finite numbers within inputSchema, with discharge above suction, checked by compute.
function stage(a) {
  const q = a.rate_mmscfd;
  const p1 = a.suction_p_psia;
  const p2 = a.discharge_p_psia;
  const sg = a.gas_sg;
  const k = a.k_ratio;
  const tbF = a.base_t_f ?? 60;
  const pb = a.base_p_psia ?? 14.7;
  const t1 = a.suction_t_f + RANKINE;
  const tb = tbF + RANKINE;
  const r = p2 / p1;
  const [tpc, ppc] = pseudoCriticalLinear(sg);
  const z = (tR, p) => zHallYarborough(tR, p, tpc, ppc);

  // centrifugal_stage_power.
  const q1 = (pb / p1) * (t1 / tb) * q * 1e6 / 1440;
  const epFirst = 0.61 + 0.031 * Math.log10(q1);
  const x = (k - 1) / (k * epFirst);
  const t2First = t1 * r ** x;
  const z1 = z(t1, p1);
  const z2 = z(t2First, p2);
  const zBase = z(tb, pb);
  const q1c = (z1 / zBase) * q1;
  const ep = 0.61 + 0.031 * Math.log10(q1c);
  for (const [name, value] of [['E_p', epFirst], ['E_p corrected', ep]]) {
    if (!(value > 0 && value <= 1)) throw new RefusedInput(`${name} must lie in (0, 1], got ${value}`);
  }
  const xc = (x * epFirst) / ep;
  const lift = (r ** xc - 1) / xc;
  const gasHp = ((q1c * p1) / (229 * ep)) * ((z1 + z2) / (2 * z1)) * lift;
  const head = (1544 / (29 * sg)) * t1 * ((z1 + z2) / 2) * lift;

  // reciprocating_stage_power.
  const ratio = r ** ((z1 * (k - 1)) / k);
  const w = (k / (k - 1)) * 3.027 * (pb / tb) * t1 * (ratio - 1);
  const t2Rec = t1 * ratio - RANKINE;
  const tAvg = 0.5 * (a.suction_t_f + t2Rec);
  const cp = 14 * sg + 0.01 * (tAvg - 100);

  const result = {
    tpc_linear_r: tpc,
    ppc_linear_psia: ppc,
    z1,
    cen_inlet_acfm: q1,
    cen_ep_first: epFirst,
    cen_t2_first_f: t2First - RANKINE,
    cen_z2: z2,
    cen_inlet_corrected_acfm: q1c,
    cen_ep: ep,
    cen_exponent: xc,
    cen_t2_f: t1 * r ** xc - RANKINE,
    cen_gas_hp: gasHp,
    cen_brake_hp: gasHp + SEAL_ALLOWANCE_HP,
    cen_poly_head_ft_lbf_lbm: head,
    rec_hp_per_mmscfd: w,
    rec_brake_hp: (q * w) / a.reciprocating_efficiency,
    rec_t2_f: t2Rec,
    rec_t_avg_f: tAvg,
    rec_cp_btu_lbmol_f: cp,
    // T_avg evaluates linear cp. The engine also uses T_avg instead of T2 in the enthalpy difference.
    rec_heat_btu_d: null,
  };
  if (!Object.values(result).every(v => v === null || Number.isFinite(v))) {
    throw new RefusedInput('The inputs fall outside the numeric range of this method');
  }
  return result;
}

// Accept the same finite JSON numbers and pressure ordering as tools/call, even when called directly.
function compute(a) {
  const invalid = validate(inputSchema, a) || crossCheck(a);
  if (invalid) throw new RefusedInput(invalid);

  const result = stage(a);
  const warnings = [
    'The method sources (Guo, Lyons and Ghalambor 2007, ch. 13; GPSA section 13) and the linear pseudo-critical pair are '
      + 'not confirmed against their editions (digitalmodel #7837).',
    'Screening only: the centrifugal efficiency comes from the inlet-volume correlation and the 50 hp bearing and seal '
      + 'allowance is fixed; neither is a vendor performance curve.',
    HEAT_WARNING,
  ];
  const outside = outOfRange(a, result);
  if (outside.length) {
    warnings.push(`z is evaluated outside the assumed Hall-Yarborough range of ${RANGE_TEXT} at: ${outside.join(', ')}.`);
  }
  if (result.cen_ep_first < 0.61) {
    warnings.push('The inlet volume is below 1 actual ft3/min, so the efficiency correlation is extrapolated below 0.61.');
  }
  return {
    result,
    method: 'Linear pseudo-criticals Tpc = 169 + 314 sg degR, Ppc = 708.75 - 57.5 sg psia; Hall-Yarborough z by Newton on '
      + 'the reduced density. Centrifugal (polytropic): inlet volume q1 = (pb/p1)(T1/Tb) q 1e6/1440 ft3/min, '
      + 'E_p = 0.61 + 0.031 log10(q1), x = (k - 1)/(k E_p), z2 at T1 r^x; q1 corrected by z1/z_base and E_p recomputed, '
      + 'x\' = x E_p/E_p\'; gas hp = q1\' p1/(229 E_p\') (z1 + z2)/(2 z1) (r^x\' - 1)/x\', brake hp = gas hp + 50; '
      + 'polytropic head = 1544/(29 sg) T1 (z1 + z2)/2 (r^x\' - 1)/x\' lbf ft/lbm. Reciprocating (adiabatic): '
      + 'w = k/(k - 1) 3.027 (pb/Tb) T1 (r^(z1 (k - 1)/k) - 1) hp per MMscf/d, brake hp = q w/E_o, '
      + 'T2 = T1 r^(z1 (k - 1)/k), cp = 14 sg + 0.01 (T_avg - 100) Btu/(lbmol degF) with T_avg in degF. Temperatures are in '
      + 'degR = degF + 460 inside the formulas except T_avg in the cp expression, which is in degF; log10 throughout.',
    references: [
      'Guo, Lyons and Ghalambor (2007), Petroleum Production Engineering: A Computer-Assisted Approach, ch. 13 (not confirmed)',
      'GPSA Engineering Data Book, section 13, polytropic relations (not confirmed)',
      'Hall and Yarborough (1973), Oil & Gas Journal, 18 June 1973, z factor (not confirmed)',
    ],
    citations: [{
      code_id: 'digitalmodel', publisher: 'digitalmodel', revision: 'main',
      section: 'production_engineering.gas_compressor',
      note: 'Golden cases of digitalmodel #7837 come from the legacy workbooks\' own formulas with synthetic inputs; the '
        + 'centrifugal corrected fields follow digitalmodel #8842 (z1/z_base).',
    }],
    assumptions: [
      'One stage of a sweet natural gas; the linear pseudo-critical pair has no correction for N2, CO2 or H2S.',
      'The same k at suction is used for the whole stage; no intercooling, no pressure losses in valves or piping.',
      'The centrifugal inlet volume is corrected by z1/z_base, derived from conservation of molar flow (digitalmodel #8842).',
      'The reciprocating discharge exponent is z1 (k - 1)/k, as in the legacy workbook.',
    ],
    validity_range: [
      'Screening level: no surge, choke, speed, rod load or volumetric efficiency check.',
      `Hall-Yarborough z is assumed valid for ${RANGE_TEXT} (assumed: no published statement of this range was `
        + 'confirmed). A suction reduced temperature below 1 is refused; any other state outside it adds a warning.',
    ],
    warnings,
  };
}

// digitalmodel #7837 golden case 1 (synthetic inputs).
const EXAMPLE = {
  rate_mmscfd: 24, suction_t_f: 80, suction_p_psia: 150, discharge_p_psia: 450, gas_sg: 0.66, k_ratio: 1.28,
  reciprocating_efficiency: 0.82,
};

module.exports = {
  name: 'compressor_stage_power',
  listTitle: 'Compressor stage power',
  title: 'Gas compressor stage power, centrifugal and reciprocating',
  description: 'Gas compressor stage hp: centrifugal (polytropic, Hall-Yarborough z) and reciprocating (adiabatic).',
  inputSchema,
  crossCheck,
  compute,
  portedFrom: [
    'digitalmodel.production_engineering.gas_compressor.centrifugal_stage_power',
    'digitalmodel.production_engineering.gas_compressor.reciprocating_stage_power',
    'digitalmodel.production_engineering.gas_pvt.pseudo_critical_linear',
  ],
  source: 'mcp-server/tools/compressor-stage-power.js',
  links: {},
  evidence: {
    checked_against: {
      check_kind: 'hand calculation only',
      comparator: 'The three golden cases of digitalmodel #7837 (the legacy workbooks\' own formulas on synthetic inputs), as revised '
        + 'by digitalmodel #8842 (centrifugal inlet volume corrected by z1/z_base), all compared stage fields within 1e-6 '
        + 'relative or 5e-7 absolute. Tool example worked by hand: z1 (k - 1)/k = 0.973603 x 0.28/1.28 = 0.212975656, '
        + '3^0.212975656 = 1.263616, w = (1.28/0.28) 3.027 (14.7/520) 540 (0.263616) = 55.686 hp per MMscf/d, reciprocating brake '
        + 'power 24 x 55.686/0.82 = 1629.8 hp. The six digitalmodel parity cases exclude the withheld heat. '
        + 'No published worked example and no vendor performance curve is pinned.',
    },
    known_limits: [
      'The method sources (Guo, Lyons and Ghalambor 2007, ch. 13; GPSA section 13) and the linear pseudo-critical pair are not confirmed against their editions.',
      'The centrifugal efficiency is a correlation of inlet volume and the 50 hp bearing and seal allowance is fixed; a vendor curve governs a real machine.',
      'One stage of sweet gas at a constant k: no N2, CO2 or H2S correction, no intercooling, no surge, choke, rod load or volumetric efficiency check.',
      HEAT_WARNING,
      `Refuses a suction reduced temperature below ${RANGE.tprMin}; warns when z is evaluated outside the assumed range of ${RANGE_TEXT}.`,
    ],
  },
  example: EXAMPLE,
  catalog: {
    label: { text: 'gas compressor stage power', intro: 'get the power of a centrifugal or reciprocating gas compressor stage' },
    page: {
      summary: 'Brake horsepower, discharge temperature and head of one gas compressor stage from the rate and the suction '
        + 'and discharge conditions, for a centrifugal (polytropic) and a reciprocating (adiabatic) machine side by side.',
      basis: 'Guo, Lyons and Ghalambor (2007) ch. 13 and the GPSA polytropic relations are assumed sources. '
        + 'The digitalmodel method is not confirmed against either edition.',
      example: 'A stage compresses 24 MMscf/d of 0.66 gravity gas from 150 psia and 80 degF to 450 psia, with k = 1.28. '
        + 'What brake horsepower does a centrifugal stage need, and a reciprocating stage of overall efficiency 0.82?',
    },
  },
};
