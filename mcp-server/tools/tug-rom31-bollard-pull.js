'use strict';

// Bollard pull range of a tug from its brake power and propeller system by ROM 3.1-99 5.4.4, set against the
// toolkit bollard-pull factors. Port of digitalmodel.tug.rom31_bollard_pull.bollard_pull_from_brake_power (#7973,
// part of digitalmodel#7718), with the same order of arithmetic. Values and section numbers of ROM 3.1-99 only.

const { atLeast, atMost } = require('../limits');

const ROM = 'Puertos del Estado ROM 3.1-99 (Spanish edition): 5.4.4, p. 159';
// rom31_bollard_pull.W_PER_CV: metric horsepower, 75 kgf m/s at standard gravity 9.80665 m/s2.
const W_PER_CV = 75.0 * 9.80665;
// rom31_bollard_pull.KPF_TABLE: 5.4.4 K_PF ranges (t per 1000 CV of brake power) by propeller system and band.
const KPF = {
  fixed_pitch: { '500-2000': [10.0, 11.0], '2000-4000': [9.0, 10.0] },
  fixed_pitch_nozzle: { '500-2000': [11.5, 13.0], '2000-4000': [10.5, 12.0] },
  controllable_pitch: { '500-2000': [10.5, 11.5], '2000-4000': [9.5, 10.5] },
  controllable_pitch_nozzle: { '500-2000': [12.5, 13.5], '2000-4000': [11.5, 12.5] },
  schottel: { '500-2000': [9.0, 10.0], '2000-4000': [8.0, 9.0] },
  voith_schneider: { '500-2000': [9.0, 9.5], '2000-4000': [8.5, 9.0] },
};
// rom31_bollard_pull.KPF_ROW_NAMES: the printed row names (Spanish).
const ROW_NAMES = {
  fixed_pitch: 'Hélices de paso fijo',
  fixed_pitch_nozzle: 'Hélices de paso fijo con tobera',
  controllable_pitch: 'Hélices de paso variable',
  controllable_pitch_nozzle: 'Hélices de paso variable con tobera',
  schottel: 'Hélices sistema Schottel',
  voith_schneider: 'Hélices sistema Voith-Schneider',
};
// rom31_bollard_pull.TOOLKIT_PROPULSION and tug.constants.BP_FACTOR_T_PER_KW: the toolkit propulsion type matching
// each ROM row and its factor [t/kW], a typical industry value without a cited source.
const TOOLKIT = {
  fixed_pitch: ['conventional', 0.011],
  fixed_pitch_nozzle: ['conventional_nozzle', 0.0135],
  schottel: ['asd', 0.0145],
  voith_schneider: ['tractor_vsp', 0.012],
};

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['brake_power_kw', 'propeller'],
  properties: {
    brake_power_kw: { type: 'number', exclusiveMinimum: 0, maximum: 20000, title: '[kW]', description: 'Tug brake power [kW]' },
    propeller: { enum: Object.keys(KPF), title: 'ROM 3.1-99 5.4.4 row', description: 'ROM 3.1-99 5.4.4 propeller system row' },
  },
};

// Both inputs are bounded by the schema; a power outside the 500 to 4000 CV table is answered as not established.
function crossCheck() {
  return null;
}

const NOT_ESTABLISHED = {
  band_cv: null, kpf_min: null, kpf_mid: null, kpf_max: null, kpf_t_per_kw_min: null, kpf_t_per_kw_mid: null,
  kpf_t_per_kw_max: null, bollard_pull_t_min: null, bollard_pull_t_mid: null, bollard_pull_t_max: null,
  toolkit_propulsion: null, toolkit_factor_t_per_kw: null, toolkit_bollard_pull_t: null,
  toolkit_ratio_to_rom_mid: null, toolkit_inside_rom_range: null,
};

function compute(a) {
  const pKw = a.brake_power_kw;
  const cv = pKw * 1000.0 / W_PER_CV;
  const gaps = [];
  let band = null;
  if (atLeast(cv, 500) && atMost(cv, 2000)) {
    band = '500-2000';
    if (atLeast(cv, 2000)) {
      gaps.push(`2000 CV is the edge of both bands: the 500-2000 CV row is used; the 2000-4000 CV row gives K_PF `
        + `${KPF[a.propeller]['2000-4000'][0]} to ${KPF[a.propeller]['2000-4000'][1]}.`);
    }
  } else if (atLeast(cv, 2000) && atMost(cv, 4000)) {
    band = '2000-4000';
  }
  const base = { brake_power_kw: pKw, brake_power_cv: cv, propeller: a.propeller, rom_row: ROW_NAMES[a.propeller] };
  // Keep enough digits to distinguish an out-of-range power from the nearest endpoint.
  const nearLimit = band === null && [500, 4000].includes(Math.round(cv));
  const displayCv = digits => nearLimit ? Number(cv.toPrecision(10)) : cv.toFixed(digits);
  let result;
  if (band === null) {
    result = { ...base, ...NOT_ESTABLISHED, status: 'not established' };
    gaps.push(`Brake power ${displayCv(0)} CV is outside 500 to 4000 CV, the range of the 5.4.4 K_PF table: `
      + 'the bollard pull is not established.');
  } else {
    const [lo, hi] = KPF[a.propeller][band];
    const mid = 0.5 * (lo + hi);
    const perKw = 1.0 / W_PER_CV;
    const bp = { min: lo * cv / 1000.0, mid: mid * cv / 1000.0, max: hi * cv / 1000.0 };
    const match = TOOLKIT[a.propeller];
    const t = match ? match[1] * pKw : null;
    result = {
      ...base,
      band_cv: band,
      kpf_min: lo, kpf_mid: mid, kpf_max: hi,
      kpf_t_per_kw_min: lo * perKw, kpf_t_per_kw_mid: mid * perKw, kpf_t_per_kw_max: hi * perKw,
      bollard_pull_t_min: bp.min, bollard_pull_t_mid: bp.mid, bollard_pull_t_max: bp.max,
      toolkit_propulsion: match ? match[0] : null,
      toolkit_factor_t_per_kw: match ? match[1] : null,
      toolkit_bollard_pull_t: t,
      toolkit_ratio_to_rom_mid: match ? t / bp.mid : null,
      // A fixed property of the row (both pulls scale with the power), not a verdict on the case.
      toolkit_inside_rom_range: match ? atLeast(t, bp.min) && atMost(t, bp.max) : null,
      status: 'cited',
    };
    if (!match) {
      gaps.push(`${a.propeller}: no toolkit propulsion type matches this ROM row (controllable pitch), so no spread `
        + 'is given.');
    }
    gaps.push('Pull at speed (figure 5.5 curves) and push or pull in directions other than ahead are not tabulated in '
      + '5.4.4: not established.');
  }
  return {
    result,
    method: 'ROM 3.1-99 5.4.4: T_PF = K_PF W_R / 1000, T_PF the bollard pull in t and W_R the brake power in CV '
      + '(1 CV = 75 kgf m/s = 735.49875 W). K_PF is printed as a range by propeller system for 500-2000 CV and '
      + '2000-4000 CV; the pull is given at the range ends and the mid value. The toolkit factor (t/kW) of the '
      + 'matching propulsion type is set against the ROM row as a ratio to the mid value.',
    references: [
      `${ROM} (bollard pull from brake power, K_PF by propeller system)`,
      'ROM 3.1-99 is free from Puertos del Estado (puertos.es); values and section numbers only',
    ],
    citations: [{
      code_id: 'ROM 3.1-99', publisher: 'Puertos del Estado', revision: '1999 (Spanish edition)', section: '5.4.4',
      note: 'Values and section numbers only, as ported by digitalmodel tug.rom31_bollard_pull (#7973).',
    }],
    assumptions: [
      `Brake power ${pKw} kW = ${displayCv(1)} CV (metric horsepower).`,
      `Propeller row: ${ROW_NAMES[a.propeller]} (${a.propeller}).`,
      'The toolkit factors are typical industry values without a cited source (digitalmodel tug.constants).',
    ],
    validity_range: [
      'Brake power 500 to 4000 CV (367.749375 to 2941.995 kW), the range of the 5.4.4 table; outside it the pull is not established.',
      'Bollard pull ahead at zero speed only.',
    ],
    warnings: gaps,
  };
}

// A 1500 CV fixed-pitch tug, the digitalmodel test case for this function.
const EXAMPLE = { brake_power_kw: 1103.248125, propeller: 'fixed_pitch' };

module.exports = {
  name: 'tug_rom31_bollard_pull',
  listTitle: 'ROM bollard pull',
  title: 'Tug bollard pull from brake power (ROM 3.1-99)',
  description: 'Bollard pull range of a tug from brake power and propeller system, ROM 3.1-99 5.4.4, with the toolkit spread.',
  inputSchema,
  crossCheck,
  compute,
  portedFrom: ['digitalmodel.tug.rom31_bollard_pull.bollard_pull_from_brake_power'],
  source: 'mcp-server/tools/tug-rom31-bollard-pull.js',
  links: {},
  evidence: {
    checked_against: {
      check_kind: 'hand calculation only',
      comparator: 'The ROM 3.1-99 5.4.4 (p. 159) form and printed K_PF rows of the golden review basis (T_PF = K_PF W_R / 1000, '
        + 'W_R in CV, 1 CV = 735.49875 W), worked again in this batch for the tool example: 1103.248125 kW = 1500 CV, fixed pitch, '
        + '500-2000 CV row K_PF 10 to 11 gives 15.000 to 16.500 t (mid 15.750 t); the toolkit 0.011 t/kW gives 12.136 t, 0.771 of '
        + 'the ROM mid value; Schottel 3000 CV gives mid 25.500 t, toolkit 0.0145 t/kW ratio 1.255, the tool values. The '
        + 'comparator is the printed coefficient table, not a worked example; no measured bollard-pull test is pinned.',
    },
    known_limits: [
      'Bollard pull from a band of printed coefficients: the pull of a given tug can lie outside the 5.4.4 range (the toolkit factors already fall 23 % below and 25 % above the ROM mid value in the two check cases).',
      'Brake power 500 to 4000 CV only; outside the table the pull is not established.',
      'Zero speed, ahead only: pull at speed (Figure 5.05) and push or pull in other directions are not covered.',
      'Hull condition, propeller fouling, water depth and wave effects on the pull are not modelled.',
    ],
  },
  example: EXAMPLE,
  catalog: {
    label: { text: 'tug bollard pull from brake power by ROM 3.1', intro: 'get the ROM 3.1 bollard pull of a tug from its brake power' },
    page: {
      summary: 'Bollard pull range of a harbour tug from its brake power and propeller system by ROM 3.1-99 5.4.4, '
        + 'set against the toolkit bollard-pull factor of the matching propulsion type.',
      basis: 'ROM 3.1-99 5.4.4, as ported by digitalmodel',
      example: 'A fixed-pitch tug has 1103.248125 kW of brake power. What bollard pull does ROM 3.1 give for it?',
    },
  },
};
