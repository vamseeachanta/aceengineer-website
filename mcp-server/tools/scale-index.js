'use strict';

// Mineral-scale saturation indices of one produced or mixed water at one temperature and pressure (screening).
// Port of digitalmodel.production_chemistry.scale_si.saturation_indices (aceengineer-website #840), with the same
// order of arithmetic and the engine's default coefficient sets (degF, psia, mg/L, mol/L):
//   molarity            m_i = c_i / MW_i / 1000                                   (BrineComposition.molarity)
//   ionic strength      I   = 0.5 sum(m_i z_i^2)                                  (BrineComposition.ionic_strength)
//   conditional const.  K   = a0 + a_t T + a_t2 T^2 + a_t3 T^3 + a_p P + a_sqrt_i sqrt(I) + a_i I
//   calcite, gas CO2    SI  = log10(m_Ca m_HCO3^2 / fCO2) + K_co2,  fCO2 = y_CO2 P,  pH = log10(m_HCO3 / fCO2) + K_pH
//   calcite, pH         SI  = log10(m_Ca m_HCO3) + pH - K_ph
//   sulfates            SI  = log10(m_M m_SO4) + pK_cond
//   halite              SI  = log10(b_Na b_Cl) + pK_cond, b = m / water mass (kg/L), the density given or from TDS
// The coefficient override (`coefficients=`), si_profile and the mixing functions are left out of this tool.

const { validate } = require('../validate');
const { RefusedInput } = require('./common');

// [field, molecular weight g/mol, charge], in the engine's ION_PROPERTIES order.
const IONS = [
  ['na', 22.990, 1], ['k', 39.098, 1], ['mg', 24.305, 2], ['ca', 40.078, 2], ['sr', 87.620, 2],
  ['ba', 137.327, 2], ['fe', 55.845, 2], ['cl', 35.453, -1], ['so4', 96.060, -2], ['hco3', 61.016, -1],
];
const MW = Object.fromEntries(IONS.map(([n, mw]) => [n, mw]));

// DEFAULT_COEFFICIENTS of the engine: [a0, a_t, a_t2, a_t3, a_p, a_sqrt_i, a_i].
const COEFF = {
  calcite_ph: [2.548, -9.93e-3, 1.256e-5, -2.03e-8, 3.5e-5, 2.55, -1.0],
  calcite_co2: [6.188, 1.28e-2, -6.698e-6, 1.455e-8, -3.5e-5, -3.05, 1.2],
  ph_from_co2: [8.736, 2.87e-3, 5.862e-6, -5.75e-9, 0, -0.51, 0.3],
  gypsum: [4.701, -2.5e-3, 1.2e-5, 0, -4.0e-5, -4.0, 1.7],
  hemihydrate: [2.783, 1.1e-2, 0, 0, -4.0e-5, -4.0, 1.7],
  anhydrite: [3.744, 8.0e-3, 0, 0, -4.0e-5, -4.0, 1.7],
  barite: [10.618, -1.0597e-2, 2.541e-5, 0, -5.0e-5, -4.0, 1.7],
  celestite: [6.399, 3.0e-3, 0, 0, -4.0e-5, -4.0, 1.7],
  halite: [-1.561, -2.0e-4, 0, 0, 0, 0, 0],
};
// Inputs are <ion>_mg_l (na_mg_l ... hco3_mg_l) and tds_mg_l; the engine names them na ... hco3 and tds.
const SULFATES = [['gypsum', 'ca'], ['hemihydrate', 'ca'], ['anhydrite', 'ca'], ['barite', 'ba'], ['celestite', 'sr']];

const LB_FT3_TO_G_ML = 0.45359237 / 0.3048 ** 3 / 1000.0;
const MAX_WATER_KG_PER_L = 1.05;
// Dissolved solids are dried residue: bicarbonate leaves carbonate, 2 HCO3- -> CO3-- + CO2 + H2O, so the residue keeps
// 60.008 / (2 x 61.016) = 0.49174 of the HCO3 mass (CO3 60.008 g/mol from the same atomic weights as HCO3 61.016).
const HCO3_RESIDUE = 60.008 / (2 * MW.hco3);
// A given TDS may fall below that residue by at most 5 % (rounding and analytical error; a tolerance we chose).
const TDS_FLOOR_FRACTION = 0.95;
// Fitted range of the carbonate and barite temperature terms (engine comments, issues #6046 and #6047).
const FIT_LOW_F = 77;
const FIT_HIGH_F = 302;

const HONESTY = 'the coefficients are the engine defaults: the carbonate and barite temperature terms are fitted '
  + 'to the USGS PHREEQC databases over 77-302 degF; the other terms are constructed to be physically consistent '
  + 'and are not the values printed by Oddo and Tomson (1994); calibrate them against trusted data before any '
  + 'quantitative use';

const mgl = { type: 'number', minimum: 0, maximum: 400000, description: '[mg/L]' };

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['temperature_f', 'pressure_psia'],
  properties: {
    temperature_f: { type: 'number', minimum: 32, maximum: 400, description: '[degF]' },
    pressure_psia: { type: 'number', exclusiveMinimum: 0, maximum: 30000, description: '[psia]' },
    ...Object.fromEntries(IONS.map(([n]) => [`${n}_mg_l`, mgl])),
    tds_mg_l: mgl,
    ph: { type: 'number', minimum: 0, maximum: 14, description: '[-] measured; used when no gas CO2 is given' },
    co2_mole_fraction_gas: { type: 'number', minimum: 0, maximum: 1, description: '[-]' },
    density_g_ml: { type: 'number', exclusiveMinimum: 0, maximum: 2, description: '[g/mL] else from TDS' },
  },
};

const ion = (a, n) => (a[`${n}_mg_l`] === undefined ? 0 : a[`${n}_mg_l`]);

// Python sum(): start at 0 and add left to right.
function tdsOf(a) {
  if (a.tds_mg_l !== undefined) return a.tds_mg_l;
  let total = 0;
  for (const [n] of IONS) total += ion(a, n);
  return total;
}

// Residue of the listed ions alone; a real water's TDS is at least this, as other solutes only add to it.
function ionResidue(a) {
  let total = 0;
  for (const [n] of IONS) total += n === 'hco3' ? HCO3_RESIDUE * ion(a, n) : ion(a, n);
  return total;
}

function crossCheck(a) {
  if (a.tds_mg_l !== undefined) {
    const floor = TDS_FLOOR_FRACTION * ionResidue(a);
    if (a.tds_mg_l < floor) {
      return `tds_mg_l: ${a.tds_mg_l} mg/L is below the ${Number(floor.toPrecision(7))} mg/L floor, 0.95 of the dried `
        + 'residue of the listed ions (Na ... SO4 plus 0.49174 HCO3); give the measured TDS or leave it out';
    }
  }
  if (a.density_g_ml !== undefined) {
    const water = a.density_g_ml - tdsOf(a) / 1.0e6;
    if (!(water > 0 && water <= MAX_WATER_KG_PER_L)) {
      return `density_g_ml: the water mass density - TDS/1e6 = ${water.toPrecision(6)} kg/L must be in (0, 1.05]`;
    }
  }
  const co2 = a.co2_mole_fraction_gas;
  if (!(co2 !== undefined && co2 > 0) && a.ph === undefined) {
    return 'ph: calcite needs either co2_mole_fraction_gas above 0 (gas-CO2 route) or ph (measured-pH route)';
  }
  return null;
}

function value(c, t, p, i) {
  return c[0] + c[1] * t + c[2] * t ** 2 + c[3] * t ** 3 + c[4] * p + c[5] * Math.sqrt(i) + c[6] * i;
}

const log10OrNull = x => (x > 0 ? Math.log10(x) : null);
const plus = (x, y) => (x === null ? null : x + y);

// McCain brine density at standard conditions (BrineComposition.solution_density_g_ml).
function densityOf(a, tds) {
  if (a.density_g_ml !== undefined) return a.density_g_ml;
  let rho = 1.0;
  for (let k = 0; k < 200; k += 1) {
    const s = tds / (1.0e4 * rho);
    const next = (62.368 + 0.438603 * s + 1.60074e-3 * s ** 2) * LB_FT3_TO_G_ML;
    if (!Number.isFinite(next) || next <= 0) break;
    if (Math.abs(next - rho) < 1e-12) return next;
    rho = next;
  }
  throw new RefusedInput(`tds: the brine density estimate did not converge for TDS ${tds} mg/L; give density_g_ml`);
}

function compute(a) {
  const invalid = validate(inputSchema, a) || crossCheck(a);
  if (invalid) throw new RefusedInput(invalid);

  const t = a.temperature_f;
  const p = a.pressure_psia;
  const m = n => ion(a, n) / MW[n] / 1000.0;
  let sumI = 0;
  for (const [n, , z] of IONS) sumI += m(n) * z * z;
  const i = 0.5 * sumI;
  const tds = tdsOf(a);
  const density = densityOf(a, tds);
  const water = density - tds / 1.0e6;
  if (!(Number.isFinite(water) && water > 0)) {
    throw new RefusedInput(`tds: water mass ${water} kg/L is not positive; the density estimate is nonphysical for this TDS`);
  }

  const families = [];
  const warnings = [HONESTY];
  let route;
  let estimatedPh = null;
  let fco2 = null;
  const co2 = a.co2_mole_fraction_gas;
  if (co2 !== undefined && co2 > 0) {
    route = 'gas_co2';
    fco2 = co2 * p;
    const k = value(COEFF.calcite_co2, t, p, i);
    const logIap = log10OrNull(m('ca') * m('hco3') ** 2 / fco2);
    families.push({ family: 'calcite', si: plus(logIap, k), log10_iap: logIap, pk_cond: k });
    estimatedPh = plus(log10OrNull(m('hco3') / fco2), value(COEFF.ph_from_co2, t, p, i));
  } else {
    route = 'measured_ph';
    const k = value(COEFF.calcite_ph, t, p, i);
    const logIap = log10OrNull(m('ca') * m('hco3'));
    families.push({ family: 'calcite', si: logIap === null ? null : logIap + a.ph - k, log10_iap: logIap, pk_cond: k });
    warnings.push('calcite uses the measured pH as if it held at the stated temperature and pressure; '
      + 'give co2_mole_fraction_gas for the in-situ pH from CO2 partitioning');
  }
  for (const [family, cation] of SULFATES) {
    const k = value(COEFF[family], t, p, i);
    const logIap = log10OrNull(m(cation) * m('so4'));
    families.push({ family, si: plus(logIap, k), log10_iap: logIap, pk_cond: k });
  }
  const kh = value(COEFF.halite, t, p, i);
  const logIapH = log10OrNull((m('na') / water) * (m('cl') / water));
  families.push({ family: 'halite', si: plus(logIapH, kh), log10_iap: logIapH, pk_cond: kh });

  const absent = families.filter(f => f.si === null).map(f => f.family);
  if (absent.length) warnings.push(`no saturation index for ${absent.join(', ')}: an ion of the pair is absent`);
  if (t < FIT_LOW_F || t > FIT_HIGH_F) {
    warnings.push(`temperature ${t} degF is outside ${FIT_LOW_F}-${FIT_HIGH_F} degF, the fitted range of the carbonate `
      + 'and barite temperature terms');
  }
  warnings.push('mol/L is used as molality for every family but halite; the composition is held fixed '
    + '(no precipitation); fugacity coefficient of CO2 = 1');

  return {
    result: {
      ionic_strength_mol_l: i,
      tds_mg_l: tds,
      solution_density_g_ml: density,
      water_kg_per_l: water,
      calcite_route: route,
      f_co2_psia: fco2,
      estimated_ph: estimatedPh,
      families,
    },
    method: 'Conditional-solubility saturation index SI = log10(IAP / Ksp_cond) for calcite, gypsum, '
      + 'hemihydrate, anhydrite, barite, celestite and halite (digitalmodel production_chemistry.scale_si). '
      + 'For the sulfates and halite the polynomial in T (degF), P (psia) and ionic strength I (mol/L) is '
      + 'pKsp_cond = -log10(Ksp_cond), so SI = log10(IAP) + pKsp_cond (pk_cond in the result). Calcite has two '
      + 'polynomial constants of the same form: when co2_mole_fraction_gas is above 0, SI = log10([Ca][HCO3]^2 / fCO2) '
      + '+ K_co2 with fCO2 = y_CO2 P, and the in-situ pH = log10([HCO3] / fCO2) + K_pH; otherwise the measured pH is '
      + 'required and SI = log10([Ca][HCO3]) + pH - K_ph. Halite uses molality from the solution density (given, or '
      + 'McCain from TDS). SI > 0 is supersaturated (scaling tendency). The form is attributed to Oddo and Tomson (1994) '
      + 'as recorded in digitalmodel (assumed: not compared with the paper\'s equations).',
    references: [
      'Oddo, J.E. and Tomson, M.B. (1994), Why Scale Forms in the Oil Field and Methods To Predict It, '
        + 'SPE Production & Facilities 9(1), SPE-21710-PA: the functional form only (assumed: attribution as recorded in '
        + 'digitalmodel; the paper\'s equations were not compared)',
      'USGS PHREEQC databases wateq4f.dat, phreeqc.dat and llnl.dat (usgs-coupled/phreeqc3 c58ac3f): fit targets '
        + 'of the carbonate and barite temperature terms, as recorded in digitalmodel',
      'McCain (1991), as given by Tomaszewska and Pajak (2012), eq. 3: brine density from TDS',
    ],
    assumptions: [
      'Concentrations in mg/L; bicarbonate alkalinity as mg/L HCO3-; TDS is the sum of the listed ions unless tds_mg_l '
        + 'is given, and a given TDS below 0.95 of the dried residue of the listed ions is refused.',
      'Activity coefficients and water of hydration are absorbed into the conditional constants.',
    ],
    validity_range: [
      'Screening tendency of the freshly given water: no precipitation, re-equilibration, kinetics or inhibitor.',
      'Carbonate and barite temperature terms fitted over 77-302 degF; outside it they are extrapolated.',
    ],
    warnings,
  };
}

// A North Sea style formation water, made up for the example: Ba-rich, low sulfate, 2 % CO2 in the gas.
const EXAMPLE = {
  temperature_f: 200,
  pressure_psia: 3000,
  na_mg_l: 30000,
  k_mg_l: 500,
  mg_mg_l: 400,
  ca_mg_l: 3000,
  sr_mg_l: 300,
  ba_mg_l: 200,
  cl_mg_l: 52000,
  so4_mg_l: 50,
  hco3_mg_l: 800,
  co2_mole_fraction_gas: 0.02,
};

module.exports = {
  name: 'scale_index',
  title: 'Mineral scale saturation index',
  description: 'Scale saturation index of a produced water: calcite, sulfates, halite; default coefficients.',
  inputSchema,
  crossCheck,
  compute,
  portedFrom: ['digitalmodel.production_chemistry.scale_si.saturation_indices'],
  source: 'mcp-server/tools/scale-index.js',
  links: {},
  example: EXAMPLE,
  evidence: {
    checked_against: {
      check_kind: 'hand calculation only',
      comparator: 'Hand check of aceengineer-website #840 at 77 degF and 14.7 psia for 10 mg/L Ca, 10 mg/L Ba, '
        + '100 mg/L SO4, 100 mg/L HCO3 and pH 7: I = 0.5 (4 Ca + 4 Ba + 4 SO4 + HCO3) = 0.0035462 mol/L; barite '
        + 'pK = 10.618 - 0.010597 x 77 + 2.541e-5 x 77^2 - 5e-5 x 14.7 - 4 sqrt(I) + 1.7 I = 9.71978, '
        + 'log10(Ba x SO4) = -7.12030, SI = 2.59948 (the per-tool test). This checks the '
        + 'arithmetic with the engine coefficients, not the coefficients. The golden cases were generated from '
        + 'digitalmodel production_chemistry.scale_si, so they are not an independent check. No published worked '
        + 'example is pinned.',
    },
    known_limits: [
      'Default coefficients only: apart from the carbonate and barite temperature terms they are not fitted to data.',
      'mol/L stands for molality except for halite; at high TDS this adds error.',
      'No precipitation, mixing, profile along the well, kinetics or inhibitor effect.',
    ],
  },
  catalog: {
    label: { text: 'scale index', intro: 'screen a produced water for calcite, sulfate and halite scale' },
    page: {
      summary: 'Saturation index of calcite, gypsum, hemihydrate, anhydrite, barite, celestite and halite for one '
        + 'water at one temperature and pressure, in a conditional-solubility form with the engine\'s '
        + 'default coefficients.',
      basis: 'Conditional-solubility form attributed to Oddo and Tomson (1994) (assumed: not compared with the paper\'s '
        + 'equations), as implemented by digitalmodel production_chemistry.scale_si',
      example: 'A formation water at 200 degF and 3000 psia carries 30,000 mg/L sodium, 500 mg/L potassium, 400 mg/L '
        + 'magnesium, 3000 mg/L calcium, 300 mg/L strontium, 200 mg/L barium, 52,000 mg/L chloride, 50 mg/L sulfate and '
        + '800 mg/L bicarbonate, with 2 % CO2 in the gas. Which scales are supersaturated?',
    },
  },
};
