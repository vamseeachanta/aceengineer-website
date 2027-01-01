'use strict';

// Genset sizing screen: site derating, unit count with redundancy and the voltage dip on the largest step.
// Port of digitalmodel.power.generator_sizing.generator_sizing_screen (part of digitalmodel#8065), with the same
// order of arithmetic. No ISO 8528 or ISO 3046-1 derating factors are held: the caller gives the manufacturer's rates.

const { EDITION_NOT_ESTABLISHED } = require('./common');

const REFERENCES = [
  'ISO 8528-1: genset ratings at the ISO 3046-1 standard reference conditions; '
    + 'site derating from the manufacturer (assumed: clause text not checked; factors not held here; edition not checked)',
  'IEEE 3002.7: motor-starting studies, impedance method (assumed: clause text not checked; edition not checked)',
];

const REDUNDANCY = { n: n => n, 'n+1': n => n + 1, 'n+2': n => n + 2, '2n': n => 2 * n };
const MAX_PROFILE = 8784;

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['load_profile_kw', 'step_load_kw', 'motor_starting_kva', 'power_factor', 'altitude_m', 'ambient_temp_c'],
  properties: {
    load_profile_kw: {
      type: 'array', minItems: 1, maxItems: MAX_PROFILE,
      items: { type: 'number', minimum: 0, maximum: 1e7, title: '[kW]' },
      title: '[kW]', description: 'Site load values; the peak is sized [kW]',
    },
    step_load_kw: { type: 'number', minimum: 0, maximum: 1e7, title: '[kW]', description: 'Largest block load step [kW]' },
    motor_starting_kva: { type: 'number', minimum: 0, maximum: 1e7, title: '[kVA]', description: 'Motor starting demand in the step [kVA]' },
    power_factor: { type: 'number', exclusiveMinimum: 0, maximum: 1, title: '[-]', description: 'Load power factor [-]' },
    altitude_m: { type: 'number', minimum: -500, maximum: 11000, title: '[m]', description: 'Site altitude [m]' },
    ambient_temp_c: { type: 'number', minimum: -60, maximum: 60, title: '[C]', description: 'Site ambient temperature [C]' },
    redundancy: { enum: ['n', 'n+1', 'n+2', '2n'], title: 'Default n+1', description: 'Units added to the running count, default n+1' },
    unit_rating_kw: { type: 'number', exclusiveMinimum: 0, title: '[kW]', description: 'Manufacturer unit rating [kW]' },
    unit_rating_kva: { type: 'number', exclusiveMinimum: 0, maximum: 1e7, title: '[kVA]', description: 'Manufacturer unit rating, nameplate [kVA]' },
    altitude_derate_pct_per_100m: { type: 'number', minimum: 0, title: '[%/100 m]', description: 'Manufacturer altitude rate [%/100 m]' },
    derate_above_altitude_m: { type: 'number', minimum: -500, maximum: 11000, title: '[m]', description: 'Altitude above which it applies [m]' },
    temp_derate_pct_per_c: { type: 'number', minimum: 0, title: '[%/C]', description: 'Manufacturer temperature rate [%/C]' },
    derate_above_temp_c: { type: 'number', minimum: -60, maximum: 60, title: '[C]', description: 'Temperature above which it applies [C]' },
    xd_subtransient_pu: { type: 'number', exclusiveMinimum: 0, title: '[pu]', description: "Unit Xd'' on its own kVA base [pu]" },
    kva_factor: { type: 'number', exclusiveMinimum: 0, maximum: 1, title: '[-]', description: 'Maker kVA multiplier at the load power factor [-]' },
    motor_pf: { type: 'number', exclusiveMinimum: 0, maximum: 1, title: '[-]', description: 'Motor starting power factor [-]' },
  },
};

const PAIRS = [
  ['altitude', 'altitude_derate_pct_per_100m', 'derate_above_altitude_m', 'altitude_m', 100.0],
  ['temperature', 'temp_derate_pct_per_c', 'derate_above_temp_c', 'ambient_temp_c', 1.0],
];

// digitalmodel: f = 1 - r / 100 * max(0, site - above) / per.
const factorOf = (rate, above, site, per) => 1.0 - rate / 100.0 * Math.max(0.0, site - above) / per;

function crossCheck(a) {
  if (!(Math.max(...a.load_profile_kw) > 0)) return 'load_profile_kw: must have a positive peak';
  if (a.unit_rating_kw !== undefined && a.unit_rating_kva !== undefined && a.unit_rating_kva < a.unit_rating_kw) {
    return 'unit_rating_kva: must be at least unit_rating_kw (a rated power factor above 1 is not possible)';
  }
  for (const [key, rateField, aboveField, siteField, per] of PAIRS) {
    const rate = a[rateField];
    const above = a[aboveField];
    if ((rate === undefined) !== (above === undefined)) {
      return `${rateField}: give both the ${key} derating rate and its threshold (${aboveField})`;
    }
    if (rate !== undefined && factorOf(rate, above, a[siteField], per) <= 0) {
      return `${rateField}: the ${key} derating leaves no capacity at this site`;
    }
  }
  // Extreme but valid inputs (a power factor or multiplier near 5e-324) would overflow the kVA or the unit count.
  const peak = Math.max(...a.load_profile_kw);
  if (!Number.isFinite(peak / a.power_factor) || !Number.isFinite(a.step_load_kw / a.power_factor + a.motor_starting_kva)) {
    return 'power_factor: too small for these loads (the required kVA is not a finite number)';
  }
  if (PAIRS.every(([, rateField]) => a[rateField] !== undefined) && a.unit_rating_kw !== undefined && a.unit_rating_kva !== undefined) {
    const combined = PAIRS.reduce((f, [, r, above, site, per]) => f * factorOf(a[r], a[above], a[site], per), 1);
    const kva = a.unit_rating_kva * (a.kva_factor ?? 1);
    if (!Number.isFinite(peak / combined / a.unit_rating_kw) || !Number.isFinite(peak / combined / a.power_factor / kva)) {
      return 'load_profile_kw: the unit count for this peak is not a finite number with these ratings, derating and kva_factor';
    }
  }
  return null;
}

// digitalmodel _count: units of rating that carry required; a ratio on a whole number counts as on it
// (math.isclose with rel_tol 1e-9).
function count(required, rating) {
  const ratio = required / rating;
  const nearest = Math.round(ratio);
  if (Math.abs(ratio - nearest) <= 1e-9 * Math.max(Math.abs(ratio), Math.abs(nearest))) return Math.max(1, nearest);
  return Math.max(1, Math.ceil(ratio));
}

function compute(a) {
  const peak = Math.max(...a.load_profile_kw);
  const step = a.step_load_kw;
  const motor = a.motor_starting_kva;
  const pf = a.power_factor;
  const scheme = a.redundancy ?? 'n+1';
  const rating = a.unit_rating_kw ?? null;
  const ratingKva = a.unit_rating_kva ?? null;
  const xd = a.xd_subtransient_pu ?? null;
  const kvaFactor = a.kva_factor ?? null;
  const motorPf = a.motor_pf ?? null;

  const warnings = [];
  const factors = { altitude: null, temperature: null };
  for (const [key, rateField, aboveField, siteField, per] of PAIRS) {
    if (a[rateField] === undefined) {
      warnings.push(`${key} derating not established: give the manufacturer's rate and threshold`);
      continue;
    }
    factors[key] = factorOf(a[rateField], a[aboveField], a[siteField], per);
  }
  const combined = factors.altitude !== null && factors.temperature !== null ? factors.altitude * factors.temperature : null;

  const ratedKw = combined === null ? null : peak / combined;
  const ratedKva = ratedKw === null ? null : ratedKw / pf;
  let running = null;
  let total = null;
  // Both limits hold: the running units carry the rated kW on their kW rating and the rated kVA on their kVA
  // capacity at the load power factor. Below the unit's rated power factor (kW / kVA) the maker's kVA multiplier
  // (STAMFORD AGN 113: 0.95 at 0.7 lagging) lowers that capacity; without it the count is withheld.
  const belowRated = rating !== null && ratingKva !== null && pf < (rating / ratingKva) * (1 - 1e-9);
  if (rating === null || ratingKva === null) {
    warnings.push('unit count not established: give unit_rating_kw and unit_rating_kva from the unit data');
  } else if (belowRated && kvaFactor === null) {
    warnings.push(`unit count not established: the load power factor ${pf} is below the unit's rated power factor `
      + `${rating / ratingKva}; give kva_factor, the maker's kVA multiplier at the load power factor`);
  } else if (ratedKw !== null) {
    running = Math.max(count(ratedKw, rating), count(ratedKva, ratingKva * (kvaFactor ?? 1)));
    total = REDUNDANCY[scheme](running);
  }

  const stepKva = motor + step / pf;
  let dip = null;
  if (xd === null) {
    warnings.push('voltage dip not established: give xd_subtransient_pu from the unit data');
  } else if (motor > 0 && motorPf === null) {
    warnings.push('voltage dip not established: give motor_pf for the motor starting kVA');
  } else if (running !== null) {
    // Constant-impedance load behind jXd'' on the nameplate base B = N x unit kVA, at 1 pu EMF: the step and motor
    // admittances add, Y = g - jb with g = (P + Pm) / B and b = (Q + Qm) / B (lagging), and |V| = 1 / |1 + jXd'' Y|.
    const mpf = motorPf ?? 0;
    const base = running * ratingKva;
    const g = (step + motor * mpf) / base;
    const b = (step * Math.sqrt(1 - pf * pf) / pf + motor * Math.sqrt(1 - mpf * mpf)) / base;
    dip = 100.0 * (1.0 - 1.0 / Math.hypot(1.0 + xd * b, xd * g));
  }
  warnings.push('voltage dip is the initial dip on the nameplate kVA of the N running units; excitation recovery and '
    + 'engine speed effects are not modelled, so the maximum transient dip is not verified; the engine transient '
    + 'frequency dip is not checked here');

  return {
    result: {
      peak_load_kw: peak,
      required_site_kw: peak,
      required_site_kva: peak / pf,
      derating_factor_altitude: factors.altitude,
      derating_factor_temperature: factors.temperature,
      derating_factor_combined: combined,
      required_rated_kw: ratedKw,
      required_rated_kva: ratedKva,
      units_running: running,
      units_total: total,
      redundancy: scheme,
      step_kva: stepKva,
      voltage_dip_pct: dip,
    },
    method: 'Site derating: each manufacturer rate gives f = 1 - rate / 100 x max(0, site - threshold) / step (100 m for '
      + 'altitude, 1 C for temperature), and the combined factor is their product. Required rated kW = peak load / combined '
      + 'factor and required rated kVA = required rated kW / load power factor; running units N = the larger of '
      + 'ceil(required rated kW / unit kW rating) and ceil(required rated kVA / (unit nameplate kVA x k)), a ratio on a '
      + 'whole number counting as on it, where k is the maker kVA multiplier at the load power factor (taken as 1 at or '
      + 'above the rated power factor, unit kW / unit kVA, when not given; below it the count needs k); the total adds '
      + 'the redundancy (n, n+1, n+2 or 2n). Step kVA = motor starting kVA + step kW / power factor, an arithmetic sum. '
      + 'Initial voltage dip by complex impedance: the step (P = step kW, Q = P tan(acos PF), lagging) and the motor '
      + 'start (motor kVA at motor_pf) are constant admittances g - jb on the base B = N x unit nameplate kVA, '
      + "behind jXd'' at 1 pu EMF, so |V| = 1 / sqrt((1 + Xd'' b)^2 + (Xd'' g)^2) and dip = 100 (1 - |V|).",
    references: [...REFERENCES],
    assumptions: [
      'Site derating is linear in altitude and temperature above the thresholds the manufacturer gives.',
      'The combined derating factor applies to the kW and the kVA rating alike.',
      'The block load is a constant impedance at its stated power factor, lagging, behind the subtransient reactance of the N running units at 1 pu EMF.',
      'The maker kVA multiplier k applies to the nameplate kVA for the count only; the reactance stays on the nameplate base.',
    ],
    validity_range: [
      'Screening of genset count and step voltage dip; not a manufacturer sizing or a motor-starting study.',
      'Voltage regulator action and the engine transient frequency dip are not modelled.',
      'Below the rated power factor without the maker kVA multiplier the count and the dip are not established; with motor starting kVA but no motor starting power factor the dip is not established.',
      'ISO 8528-1 site derating factors are not held: without the manufacturer rates the rated kW, unit count and dip are not established.',
      'Without both the unit kW rating and its nameplate kVA the unit count and the dip are not established.',
    ],
    warnings,
  };
}

// Synthetic site: 1800 kW peak at 0.8 power factor, 1500 m and 40 C, 1000 kW / 1250 kVA units derated 1 %/100 m above 1000 m and
// 0.5 %/C above 25 C, Xd'' 0.15 pu, a 400 kW step with 600 kVA of motor starting at 0.4 power factor (assumed).
const EXAMPLE = {
  load_profile_kw: [900, 1800, 1200],
  step_load_kw: 400,
  motor_starting_kva: 600,
  power_factor: 0.8,
  altitude_m: 1500,
  ambient_temp_c: 40,
  redundancy: 'n+1',
  unit_rating_kw: 1000,
  unit_rating_kva: 1250,
  altitude_derate_pct_per_100m: 1,
  derate_above_altitude_m: 1000,
  temp_derate_pct_per_c: 0.5,
  derate_above_temp_c: 25,
  xd_subtransient_pu: 0.15,
  motor_pf: 0.4,
};

module.exports = {
  name: 'generator_sizing_screen',
  title: 'Genset sizing (derating, unit count, step voltage dip)',
  listTitle: 'Genset sizing',
  listDescription: 'Genset count and voltage dip from maker derating.',
  description: 'Genset count with n+1/n+2/2n redundancy and step voltage dip, from peak load and the maker derating rates.',
  inputSchema,
  crossCheck,
  compute,
  portedFrom: ['digitalmodel.power.generator_sizing.generator_sizing_screen'],
  source: 'mcp-server/tools/generator-sizing-screen.js',
  links: {},
  example: EXAMPLE,
  evidence: {
    checked_against: {
      check_kind: 'hand calculation only',
      comparator: 'The tool example (1800 kW peak at PF 0.8, 1500 m and 40 C, 1000 kW / 1250 kVA units derated 1 %/100 m above 1000 m and '
        + "0.5 %/C above 25 C, Xd'' 0.15 pu, 400 kW step with 600 kVA motor starting at PF 0.4, n+1), worked by hand: "
        + 'altitude 1 - 0.01 x 500 / 100 = 0.95; temperature 1 - 0.005 x 15 = 0.925; combined 0.87875; 1800 / 0.87875 = '
        + '2048.364 kW and 2048.364 / 0.8 = 2560.455 kVA on 3 running units of 1000 kW / 1250 kVA (k = 1 at the rated PF), '
        + '4 with n+1; on B = 3750 kVA the step 400 + j300 and the start 240 + j549.909 give g = 0.170667, b = 0.226642 and '
        + '|V| = 1 / sqrt(1.033996^2 + 0.0256^2), dip 3.3175 %. The golden derating factors and rated kW and kVA are '
        + 'digitalmodel power.generator_sizing.generator_sizing_screen on main; the counts with the maker kVA multiplier '
        + '(STAMFORD AGN 113: 0.95 at 0.7 lagging; 686 / 0.7 = 980 kVA on 950 kVA gives 2 running) and every dip are by an '
        + 'independent complex-number calculation (500 kW at unity PF on 1000 kVA: 100 x (1 - 2 / sqrt(4.0225)) = 0.280069 %), '
        + 'as the engine has neither. No published worked example is pinned.',
    },
    known_limits: [
      'Site derating is linear above the manufacturer\'s thresholds; no ISO 8528-1 or ISO 3046-1 factor is held, so without the rates the rated kW, count and dip are not established.',
      'Voltage dip by complex impedance at the step and motor starting power factors on the nameplate kVA of the running units, before excitation recovery; engine speed effects after it can deepen the dip, so the maximum transient dip is not verified.',
      'Below the rated power factor the count needs the maker kVA multiplier; with motor starting kVA the dip needs the motor starting power factor. The engine transient frequency dip is not checked.',
    ],
  },
  // digitalmodel cites ISO 8528-1 and IEEE 3002.7 by title with the edition not checked.
  editionBasis: EDITION_NOT_ESTABLISHED,
  catalog: {
    label: { text: 'genset sizing and step voltage dip', intro: 'size a genset set for a site load' },
    page: {
      summary: 'Required genset rating after site derating for altitude and temperature, the number of running and '
        + 'installed units for n, n+1, n+2 or 2n redundancy, and the voltage dip on the largest block load step by the '
        + 'impedance method, from the peak load, power factor and the manufacturer data the caller supplies.',
      basis: 'linear manufacturer derating, unit count with redundancy and the impedance method of motor-starting studies, as ported by digitalmodel',
      example: 'A site peaks at 1800 kW at 0.8 power factor, 1500 m and 40 C. The 1000 kW / 1250 kVA units derate 1 % per 100 m above '
        + '1000 m and 0.5 % per C above 25 C, with Xd\'\' 0.15 pu. How many units are needed for n+1, and what is the voltage '
        + 'dip on a 400 kW step with 600 kVA of motor starting at 0.4 power factor?',
    },
  },
};
